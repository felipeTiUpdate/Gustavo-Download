import sqlite3, json
conn = sqlite3.connect('auvo.db')
conn.row_factory = sqlite3.Row
cur = conn.cursor()
cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
tables=[r[0] for r in cur.fetchall()]
counts={}
for t in tables:
    cur.execute(f'SELECT COUNT(*) as c FROM {t}')
    counts[t]=cur.fetchone()[0]
print(json.dumps(counts, indent=2))
conn.close()
