from db import get_connection

def load_parameters():

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT LOWER(ParameterName)
        FROM testparameter
    """)

    rows = cursor.fetchall()

    params = [r[0] for r in rows]

    cursor.close()
    conn.close()

    return params
