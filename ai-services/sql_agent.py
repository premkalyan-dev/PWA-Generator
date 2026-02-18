import ollama
from prompt import build_prompt
from schema_loader import load_schema

def generate_sql(question):

    schema = load_schema()
    final_prompt = build_prompt(schema)

    response = ollama.chat(
        model='llama3',
        messages=[
            {"role":"system","content":final_prompt},
            {"role":"user","content":question}
        ]
    )

    return response['message']['content']
