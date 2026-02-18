from db import get_connection

def load_schema():

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
    """)

    rows = cursor.fetchall()

    schema = {}

    for table, column in rows:
        if table not in schema:
            schema[table] = []
        schema[table].append(column)

    cursor.close()
    conn.close()

    return schema
