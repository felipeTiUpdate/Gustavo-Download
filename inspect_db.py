import sqlite3, json

conn = sqlite3.connect("auvo.db")
conn.row_factory = sqlite3.Row
cur = conn.cursor()

cur.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
)
tables = [r[0] for r in cur.fetchall()]
print("tables:", tables)
print("\n--- columns by table ---")
for t in tables:
    cur.execute(f"PRAGMA table_info({t})")
    cols = [c["name"] for c in cur.fetchall()]
    print(f"{t}: {', '.join(cols)}")

cur.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'pmoc%'"
)
pmoc_tables = [r[0] for r in cur.fetchall()]
print("\nPMOC-related tables:", pmoc_tables)

conn.close()
