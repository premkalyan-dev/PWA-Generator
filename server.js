require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const axios = require("axios");
const path = require("path");
const fs = require("fs");
const { Pool } = require("pg");

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/* ================= CONFIG ================= */
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const SIGNED_URL_SECRET = process.env.SIGNED_URL_SECRET || "secure-secret";

/* ================= DATABASE ================= */
const pool = new Pool({
  host: "localhost",
  user: "postgres",
  password: "yourpassword",
  database: "report",
  port: 5432,
});


/* ================= HELPERS ================= */
const hashPatientId = (id) =>
  crypto.createHash("sha256").update(String(id)).digest("hex");

const signPayload = (payload) =>
  crypto.createHmac("sha256", SIGNED_URL_SECRET)
    .update(payload)
    .digest("hex");

function generateSignedLink(pid, rid, minutes = 10) {
  const exp = Date.now() + minutes * 60 * 1000;
  const payload = `${pid}|${rid}|${exp}`;
  const sig = signPayload(payload);

  return `${BASE_URL}/report?pid=${pid}&rid=${rid}&exp=${exp}&sig=${sig}`;
}

/* ================= TOKEN VALIDATION ================= */
function validateSignedRequest(req, res, next) {
  const { pid, rid, exp, sig } = req.query;

  if (!pid || !rid || !exp || !sig)
    return res.status(401).json({ error: "Missing access token" });

if (Date.now() > Number(exp)) {
  return res.status(401).json({
    sessionExpired: true,
    message: "Your session has expired. Please request a new report link."
  });
}


  const expected = signPayload(`${pid}|${rid}|${exp}`);
  if (expected !== sig) {
  return res.status(401).json({
    sessionExpired: true,
    message: "Invalid or expired session. Please request a new link."
  });
}


  req.context = { pid, rid };
  next();
}

/* ================= STATIC FILES ================= */
app.use(express.static(path.join(__dirname, "public")));

/* ================= CREATE LINK ================= */
app.get("/create-link", (req, res) => {
  const patientId = req.query.patientId;

  if (!patientId)
    return res.send("Provide patientId. Example: ?patientId=2");

  const pid = hashPatientId(patientId);
  const link = generateSignedLink(pid, 1, 10);

  res.redirect(link);
});

/* ================= REPORT PAGE ================= */
app.get("/report", validateSignedRequest, (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

/* =====================================================
   🟢 PATIENT SUMMARY (FOR KPI CARDS)
===================================================== */
app.get("/api/summary", validateSignedRequest, async (req, res) => {
  try {
    const { pid } = req.context;

    const patientQuery = await pool.query(
      `SELECT PatientID, Name, Age, Gender
       FROM Patient
       WHERE encode(digest(PatientID::text, 'sha256'), 'hex') = $1`,
      [pid]
    );

    if (!patientQuery.rows.length)
      return res.status(404).json({ error: "Patient not found" });

    const patient = patientQuery.rows[0];

    /* 🔍 Check for abnormal values */
    const abnormalCheck = await pool.query(
  `SELECT 1
FROM TestResult ptr
JOIN TestParameter tp
  ON tp.TestParameterId = ptr.TestParameterId
WHERE ptr.PatientID = $1
AND ptr.ResultValue ~ '^[0-9.]+$'
AND (
  (
    tp.Ref_Min_Range IS NOT NULL
    AND tp.Ref_Min_Range ~ '^[0-9.]+$'
    AND ptr.ResultValue::numeric < tp.Ref_Min_Range::numeric
  )
  OR
  (
    tp.Ref_Max_Range IS NOT NULL
    AND tp.Ref_Max_Range ~ '^[0-9.]+$'
    AND ptr.ResultValue::numeric > tp.Ref_Max_Range::numeric
  )
)
LIMIT 1;`,
  [patient.patientid]
);
    const status = abnormalCheck.rows.length ? "Attention Required" : "Ready";

    res.json({
      patientName: patient.name,
      age: patient.age,
      gender: patient.gender,
      reportId: `RPT-${patient.patientid}`,
      labRef: `DL-${patient.patientid}`,
      status,
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});


/* ================= CHATBOT ================= */
app.post("/chat", validateSignedRequest, async (req, res) => {

  const { question } = req.body;
  const { pid } = req.context;

  if (!question)
    return res.json({ answer: "Please ask a question." });

  try {

    const patientQuery = await pool.query(
      `SELECT PatientID
       FROM Patient
       WHERE encode(digest(PatientID::text, 'sha256'), 'hex') = $1`,
      [pid]
    );

    if (!patientQuery.rows.length)
      return res.json({ answer: "Patient not found." });

    const patientId = patientQuery.rows[0].patientid;

    const aiResponse = await axios.get(
      "http://127.0.0.1:8000/ask-ai",
      {
        params: {
          q: question,
          patient_id: patientId
        }
      }
    );
const aiAnswer = aiResponse.data.answer;

return res.json({
  answer: aiAnswer && aiAnswer.trim().length > 0
    ? aiAnswer
    : "Sorry, I couldn't understand that question related to your report."
});

  } catch (err) {
    console.error("AI ERROR:", err.message);
    res.status(500).json({ answer: "AI Server error." });
  }
});

/* ================= DOWNLOAD REPORT ================= */
app.get("/download-report", validateSignedRequest, (req, res) => {
  const pdfPath = path.join(__dirname, "reports", "sample.pdf");

  if (!fs.existsSync(pdfPath))
    return res.status(404).send("Report not found");

  res.download(pdfPath, "Medical_Report.pdf");
});

/* ================= WHATSAPP WEBHOOK ================= */
app.get("/webhook", (req, res) => {
  const { mode, verify_token, challenge } = req.query;

  if (mode === "subscribe" && verify_token === process.env.VERIFY_TOKEN)
    return res.send(challenge);

  res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  const msg = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!msg || msg.type !== "text") return res.sendStatus(200);

  const text = msg.text.body.toLowerCase();

  if (text.startsWith("report")) {
    const parts = text.split(" ");
    const patientId = parts[1] || 1;

    const pid = hashPatientId(patientId);
    const link = generateSignedLink(pid, 1, 10);

    await axios.post(
      `https://graph.facebook.com/v22.0/${process.env.PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: "whatsapp",
        to: msg.from,
        type: "text",
        text: { body: `Your report link: ${link}` },
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
        },
      }
    );
  }

  res.sendStatus(200);
});

/* ================= START SERVER ================= */
app.listen(PORT, () => {
  console.log(`🚀 DiagnoIQ running at ${BASE_URL}`);
});