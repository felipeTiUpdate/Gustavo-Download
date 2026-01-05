import sqlite3, json

conn = sqlite3.connect('auvo.db')
conn.row_factory = sqlite3.Row
cur = conn.cursor()
cur.execute('PRAGMA table_info(questionnaires)')
cols = [c['name'] for c in cur.fetchall()]
print('columns:', cols)
cur.execute('SELECT * FROM questionnaires LIMIT 3')
rows = [dict(r) for r in cur.fetchall()]
print(json.dumps(rows, ensure_ascii=False, indent=2))
conn.close()
