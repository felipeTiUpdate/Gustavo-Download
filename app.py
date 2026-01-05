from flask import Flask, abort, jsonify, render_template, request
import sqlite3
from typing import Dict, List, Tuple

app = Flask(__name__)
DB_PATH = "auvo.db"


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def list_tables(nonempty: bool = False) -> List[str]:
    """
    Retorna tabelas do banco, ignorando internas.
    Se nonempty=True, filtra apenas as que têm registros (exceto whitelisted).
    """
    keep_if_empty = {"pmoc_lancamentos"}  # tabelas que queremos expor mesmo vazias
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        SELECT name FROM sqlite_master
        WHERE type='table'
          AND name NOT LIKE 'sqlite_%'
        ORDER BY name
        """
    )
    tables = [row["name"] for row in cur.fetchall()]
    if not nonempty:
        conn.close()
        return tables

    nonempty_tables = []
    for t in tables:
        if t in keep_if_empty:
            nonempty_tables.append(t)
            continue
        try:
            cur.execute(f"SELECT 1 FROM {t} LIMIT 1")
            if cur.fetchone():
                nonempty_tables.append(t)
        except sqlite3.Error:
            # em caso de erro, melhor não expor
            continue
    conn.close()
    return nonempty_tables


def get_table_schema(table_name: str) -> Tuple[List[str], Dict[str, str]]:
    """Retorna colunas e tipos da tabela."""
    conn = get_db()
    cur = conn.cursor()
    cur.execute(f"PRAGMA table_info({table_name})")
    rows = cur.fetchall()
    conn.close()
    columns = [r["name"] for r in rows]
    types = {r["name"]: (r["type"] or "").upper() for r in rows}
    return columns, types


def classify_columns(types: Dict[str, str]) -> Dict[str, List[str]]:
    numeric = []
    date_like = []
    id_like = []
    for name, type_ in types.items():
        t = type_.lower()
        if any(n in t for n in ("int", "real", "num", "double", "decimal")):
            numeric.append(name)
        if any(d in name.lower() for d in ("date", "data", "time")) or any(
            d in t for d in ("date", "time")
        ):
            date_like.append(name)
        if "id" in name.lower():
            id_like.append(name)
    return {"numeric": numeric, "date": date_like, "id": id_like}


def ensure_pmoc_table():
    """Cria tabela de lançamentos PMOC caso não exista."""
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS pmoc_lancamentos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            referencia TEXT NOT NULL DEFAULT (date('now')),
            mensal_exec REAL DEFAULT 0,
            mensal_peso REAL DEFAULT 0,
            mensal_valor REAL DEFAULT 0,
            trimestral_exec REAL DEFAULT 0,
            trimestral_peso REAL DEFAULT 0,
            trimestral_valor REAL DEFAULT 0,
            corretiva_exec REAL DEFAULT 0,
            corretiva_peso REAL DEFAULT 0,
            corretiva_valor REAL DEFAULT 0,
            observacoes TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        """
    )
    cur.execute(
        "CREATE INDEX IF NOT EXISTS idx_pmoc_referencia ON pmoc_lancamentos(referencia)"
    )
    conn.commit()
    conn.close()


ensure_pmoc_table()


@app.route("/")
def index():
    tables = list_tables(nonempty=True)
    return render_template("dashboard.html", tables=tables)


@app.route("/api/tables")
def get_tables():
    return jsonify(list_tables(nonempty=True))


@app.route("/api/table-metadata")
def get_tables_metadata():
    """Devolve metadados de todas as tabelas para filtros dinâmicos."""
    metadata = {}
    for table in list_tables(nonempty=True):
        cols, types = get_table_schema(table)
        classes = classify_columns(types)
        metadata[table] = {
            "columns": cols,
            "types": types,
            "numeric_columns": classes["numeric"],
            "date_columns": classes["date"],
        }
    return jsonify(metadata)


@app.route("/api/table/<table_name>")
def get_table_data(table_name):
    # Evita SQL injection garantindo que a tabela existe
    allowed_tables = set(list_tables())
    if table_name not in allowed_tables:
        abort(404, description="Tabela não encontrada")

    # Limite seguro e offset simples
    limit = min(int(request.args.get("limit", 500)), 2000)
    offset = max(int(request.args.get("offset", 0)), 0)

    conn = get_db()
    cur = conn.cursor()
    cur.execute(f"SELECT * FROM {table_name} LIMIT ? OFFSET ?", (limit, offset))
    data = [dict(row) for row in cur.fetchall()]
    conn.close()
    return jsonify(data)


@app.route("/api/search")
def search_tables():
    """Busca termo em todas (ou em uma) tabelas em colunas textuais."""
    term = request.args.get("q", "").strip()
    table = request.args.get("table")
    if not term:
        return jsonify({})

    tables = [table] if table else list_tables()
    result: Dict[str, List[Dict]] = {}

    for t in tables:
        cols, types = get_table_schema(t)
        text_cols = [c for c in cols if types.get(c, "").lower().startswith(("text", ""))]
        if not text_cols:
            continue

        like = f"%{term}%"
        where = " OR ".join([f"{c} LIKE ?" for c in text_cols])
        params = [like] * len(text_cols)

        conn = get_db()
        cur = conn.cursor()
        try:
            cur.execute(f"SELECT * FROM {t} WHERE {where} LIMIT 100", params)
            rows = [dict(r) for r in cur.fetchall()]
        except sqlite3.Error:
            rows = []
        finally:
            conn.close()

        if rows:
            result[t] = rows

    return jsonify(result)


@app.route("/api/search-user")
def search_user():
    """
    Busca por nome de usuário (texto) em colunas relacionadas a usuário/nome,
    com filtro opcional de intervalo de datas.
    """
    name = request.args.get("name", "").strip()
    start_date = request.args.get("start_date", "").strip()
    end_date = request.args.get("end_date", "").strip()

    if not name:
        abort(400, description="Parâmetro 'name' é obrigatório")

    user_hints = ("user", "usuario", "pessoa", "person", "nome", "name", "respons", "owner")
    results: Dict[str, List[Dict]] = {}

    for table in list_tables():
        cols, types = get_table_schema(table)
        classes = classify_columns(types)
        user_cols = [c for c in cols if any(h in c.lower() for h in user_hints)]
        if not user_cols:
            continue

        date_cols = classes["date"]
        date_col = date_cols[0] if date_cols else None

        where_parts = ["(" + " OR ".join([f"{c} LIKE ?" for c in user_cols]) + ")"]
        params = [f"%{name}%"] * len(user_cols)

        if date_col and (start_date or end_date):
            if start_date and end_date:
                where_parts.append(f"{date_col} BETWEEN ? AND ?")
                params.extend([start_date, end_date])
            elif start_date:
                where_parts.append(f"{date_col} >= ?")
                params.append(start_date)
            elif end_date:
                where_parts.append(f"{date_col} <= ?")
                params.append(end_date)

        where_sql = " AND ".join(where_parts)

        conn = get_db()
        cur = conn.cursor()
        try:
            cur.execute(f"SELECT * FROM {table} WHERE {where_sql} LIMIT 500", params)
            rows = [dict(r) for r in cur.fetchall()]
        except sqlite3.Error:
            rows = []
        finally:
            conn.close()

        if rows:
            results[table] = rows

    return jsonify(results)


@app.route("/api/find-id")
def find_by_id():
    """Busca um ID em colunas com nome contendo 'id' ou tipadas como numéricas."""
    raw_id = request.args.get("id")
    table = request.args.get("table")
    if raw_id is None or raw_id == "":
        abort(400, description="Parâmetro 'id' é obrigatório")

    # tenta converter para int se possível
    try:
        id_value = int(raw_id)
    except ValueError:
        id_value = raw_id

    allowed_tables = set(list_tables())
    if table and table not in allowed_tables:
        abort(404, description="Tabela não encontrada")

    target_tables = [table] if table else allowed_tables
    found: Dict[str, List[Dict]] = {}

    for t in target_tables:
        cols, types = get_table_schema(t)
        classes = classify_columns(types)
        candidate_cols = list(set(classes["id"] + classes["numeric"]))
        if not candidate_cols:
            continue

        where = " OR ".join([f"{c} = ?" for c in candidate_cols])
        params = [id_value] * len(candidate_cols)

        conn = get_db()
        cur = conn.cursor()
        try:
            cur.execute(f"SELECT * FROM {t} WHERE {where} LIMIT 100", params)
            rows = [dict(r) for r in cur.fetchall()]
        except sqlite3.Error:
            rows = []
        finally:
            conn.close()

        if rows:
            found[t] = rows

    return jsonify(found)


def _to_float(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


@app.route("/api/pmoc", methods=["GET", "POST"])
def pmoc_handler():
    """
    GET: retorna últimos 50 lançamentos (latest primeiro).
    POST: cria um lançamento com campos para mensal, trimestral e corretiva.
    """
    ensure_pmoc_table()
    conn = get_db()
    cur = conn.cursor()

    if request.method == "POST":
        data = request.get_json(force=True) or {}
        ref = data.get("referencia") or data.get("data") or None
        mensal = data.get("mensal", {})
        trimestral = data.get("trimestral", {})
        corretiva = data.get("corretiva", {})
        obs = data.get("observacoes") or data.get("obs")

        cur.execute(
            """
            INSERT INTO pmoc_lancamentos (
                referencia,
                mensal_exec, mensal_peso, mensal_valor,
                trimestral_exec, trimestral_peso, trimestral_valor,
                corretiva_exec, corretiva_peso, corretiva_valor,
                observacoes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ref or None,
                _to_float(mensal.get("executado")),
                _to_float(mensal.get("peso")),
                _to_float(mensal.get("valor")),
                _to_float(trimestral.get("executado")),
                _to_float(trimestral.get("peso")),
                _to_float(trimestral.get("valor")),
                _to_float(corretiva.get("executado")),
                _to_float(corretiva.get("peso")),
                _to_float(corretiva.get("valor")),
                obs,
            ),
        )
        conn.commit()

    cur.execute(
        "SELECT * FROM pmoc_lancamentos ORDER BY created_at DESC LIMIT 50"
    )
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    latest = rows[0] if rows else {}
    return jsonify({"latest": latest, "history": rows})


if __name__ == "__main__":
    app.run(debug=True)
