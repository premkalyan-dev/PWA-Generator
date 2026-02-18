import ollama


# 🧠 SQL PROMPT BUILDER
def build_prompt(schema):

    schema_text = ""

    for table in schema:
        schema_text += f"{table}({', '.join(schema[table])})\n"

    prompt = f"""
You are a PostgreSQL medical report expert.

Convert the user question into SQL query.

Important Instructions:

1. Patient personal details like:
   - name
   - age
   - gender
   are in table: patient

2. Lab test values like:
   - Hemoglobin
   - TSH
   - Cholesterol
   - HbA1c
   are stored using:

   testresult (ResultValue)
   JOIN testparameter (ParameterName)

   Join condition:
   testresult.TestParameterId = testparameter.TestParameterId

3. To get test values use JOIN between:
   testresult and testparameter

4. Always generate SELECT query only.

Database Schema:

{schema_text}

Return only SQL query.
"""

    return prompt


# 🧠 INTENT CLASSIFIER (NEW)
def classify_intent(question):

    prompt = f"""
You are a medical report assistant.

Classify this question into ONE category:

personal_info
lab_parameter
summary

Question: {question}

Return only one word.
"""

    response = ollama.chat(
        model='llama3',
        messages=[{"role":"user","content":prompt}]
    )

    return response['message']['content'].strip().lower()
