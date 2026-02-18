from fastapi import FastAPI
from db import get_connection
from schema_loader import load_schema
from sql_agent import generate_sql
from rag_pipeline import run_rag



app = FastAPI()

@app.get("/")
def home():
    return {"message": "AI Service Running Successfully 🚀"}


@app.get("/test-db")
def test_db():

    try:
        conn = get_connection()
        cursor = conn.cursor()

        cursor.execute("SELECT 1;")
        result = cursor.fetchone()

        cursor.close()
        conn.close()

        return {
            "status": "DB Connected ✅",
            "result": result
        }

    except Exception as e:
        return {"error": str(e)}


@app.get("/schema")
def get_schema():

    try:
        schema = load_schema()
        return {"schema": schema}

    except Exception as e:
        return {"error": str(e)}


@app.get("/ask-sql")
def ask_sql(q: str):

    try:
        sql = generate_sql(q)
        return {"sql": sql}

    except Exception as e:
        return {"error": str(e)}

@app.get("/ask-ai")
def ask_ai(q: str, patient_id: int):

    try:
        result = run_rag(q, patient_id)
        return result

    except Exception as e:
        return {"error": str(e)}

