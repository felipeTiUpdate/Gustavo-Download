import sqlite3
import os
import sys
import json
from datetime import datetime, timedelta
from typing import List, Dict, Any
from tabulate import tabulate
from colorama import init, Fore, Style

# ==========================================================
# INICIALIZAÇÃO
# ==========================================================

init(autoreset=True)

DB_DEFAULT = "auvo.db"
MAX_RESULTS = 100

TASK_ID_HINTS = ("taskid", "task_id", "idtask")
USER_HINTS = ("user", "usuario", "person", "pessoa")
STATUS_HINTS = ("status", "state", "situacao")
DATE_HINTS = ("date", "time", "created", "updated", "modified")

# ==========================================================
# CLASSE PRINCIPAL
# ==========================================================

class BuscadorTasksAuvo:
    def __init__(self, caminho_db: str):
        self.caminho_db = caminho_db
        self.conn: sqlite3.Connection | None = None
        self.cursor: sqlite3.Cursor | None = None
        self.tabelas_cache: List[str] | None = None
        self.estrutura_cache: Dict[str, Dict[str, Any]] = {}
        self.ultimos_resultados: List[Dict[str, Any]] = []

    # ======================================================
    # CONEXÃO
    # ======================================================

    def conectar(self) -> bool:
        if not os.path.exists(self.caminho_db):
            print(f"{Fore.RED}❌ Banco não encontrado: {self.caminho_db}{Style.RESET_ALL}")
            return False

        self.conn = sqlite3.connect(self.caminho_db)
        self.conn.row_factory = sqlite3.Row
        self.cursor = self.conn.cursor()

        self.cursor.execute("PRAGMA synchronous = OFF")
        self.cursor.execute("PRAGMA journal_mode = MEMORY")
        self.cursor.execute("PRAGMA cache_size = 20000")

        print(f"{Fore.GREEN}✅ Conectado ao banco: {self.caminho_db}{Style.RESET_ALL}")
        return True

    def fechar(self):
        if self.conn:
            self.conn.close()
            print(f"{Fore.GREEN}🔒 Conexão encerrada{Style.RESET_ALL}")

    # ======================================================
    # METADADOS DO BANCO
    # ======================================================

    def obter_tabelas(self) -> List[str]:
        if self.tabelas_cache is None:
            self.cursor.execute(
                "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
            )
            self.tabelas_cache = [r[0] for r in self.cursor.fetchall()]
        return self.tabelas_cache

    def obter_estrutura(self, tabela: str) -> Dict[str, Any] | None:
        if tabela in self.estrutura_cache:
            return self.estrutura_cache[tabela]

        try:
            self.cursor.execute(f"PRAGMA table_info({tabela})")
            cols = self.cursor.fetchall()

            self.cursor.execute(f"SELECT COUNT(*) FROM {tabela}")
            total = self.cursor.fetchone()[0]

            estrutura = {
                "colunas": [c["name"] for c in cols],
                "tipos": {c["name"]: c["type"] for c in cols},
                "total": total
            }

            self.estrutura_cache[tabela] = estrutura
            return estrutura
        except Exception:
            return None

    # ======================================================
    # BUSCA GENÉRICA
    # ======================================================

    def buscar_por_coluna(
        self, tabela: str, coluna: str, valor, limite=MAX_RESULTS
    ) -> List[Dict[str, Any]]:
        sql = f"SELECT * FROM {tabela} WHERE {coluna} = ? LIMIT ?"
        self.cursor.execute(sql, (valor, limite))
        rows = self.cursor.fetchall()
        return [dict(r) for r in rows]

    # ======================================================
    # BUSCAS ESPECÍFICAS
    # ======================================================

    def buscar_taskid(self, task_id: int) -> List[Dict[str, Any]]:
        print(f"\n{Fore.CYAN}🔍 Buscando TaskID {task_id}{Style.RESET_ALL}")
        resultados = []

        for tabela in self.obter_tabelas():
            estrutura = self.obter_estrutura(tabela)
            if not estrutura:
                continue

            for coluna in estrutura["colunas"]:
                if any(h in coluna.lower() for h in TASK_ID_HINTS):
                    try:
                        rows = self.buscar_por_coluna(tabela, coluna, task_id)
                        for r in rows:
                            r["_tabela"] = tabela
                            r["_coluna_taskid"] = coluna
                            resultados.append(r)
                    except Exception:
                        pass

        self._mostrar_resultados(resultados)
        self.ultimos_resultados = resultados
        return resultados

    def buscar_usuario(self, valor: str | int):
        print(f"\n{Fore.CYAN}👤 Buscando usuário: {valor}{Style.RESET_ALL}")
        resultados = []

        for tabela in self.obter_tabelas():
            estrutura = self.obter_estrutura(tabela)
            if not estrutura:
                continue

            for coluna in estrutura["colunas"]:
                if any(h in coluna.lower() for h in USER_HINTS):
                    try:
                        if isinstance(valor, int):
                            sql = f"SELECT * FROM {tabela} WHERE {coluna} = ? LIMIT 50"
                            self.cursor.execute(sql, (valor,))
                        else:
                            sql = f"SELECT * FROM {tabela} WHERE {coluna} LIKE ? LIMIT 50"
                            self.cursor.execute(sql, (f"%{valor}%",))

                        for r in self.cursor.fetchall():
                            d = dict(r)
                            d["_tabela"] = tabela
                            d["_coluna_usuario"] = coluna
                            resultados.append(d)
                    except Exception:
                        pass

        self._mostrar_resultados(resultados)
        self.ultimos_resultados = resultados
        return resultados

    def buscar_status(self, status: str):
        print(f"\n{Fore.CYAN}📊 Buscando status: {status}{Style.RESET_ALL}")
        resultados = []

        for tabela in self.obter_tabelas():
            estrutura = self.obter_estrutura(tabela)
            if not estrutura:
                continue

            for coluna in estrutura["colunas"]:
                if any(h in coluna.lower() for h in STATUS_HINTS):
                    try:
                        sql = f"SELECT * FROM {tabela} WHERE {coluna} LIKE ? LIMIT 50"
                        self.cursor.execute(sql, (f"%{status}%",))
                        for r in self.cursor.fetchall():
                            d = dict(r)
                            d["_tabela"] = tabela
                            d["_coluna_status"] = coluna
                            resultados.append(d)
                    except Exception:
                        pass

        self._mostrar_resultados(resultados)
        self.ultimos_resultados = resultados
        return resultados

    # ======================================================
    # UTILIDADES
    # ======================================================

    def _mostrar_resultados(self, resultados: List[Dict[str, Any]]):
        if not resultados:
            print(f"{Fore.YELLOW}⚠️ Nenhum resultado encontrado{Style.RESET_ALL}")
            return

        headers = resultados[0].keys()
        dados = []

        for r in resultados[:20]:
            dados.append([
                (str(v)[:60] + "...") if isinstance(v, str) and len(v) > 60 else v
                for v in r.values()
            ])

        print(tabulate(dados, headers=headers, tablefmt="grid"))
        print(f"{Fore.CYAN}📊 Total: {len(resultados)} registro(s){Style.RESET_ALL}")

    def exportar(self, formato="json"):
        if not self.ultimos_resultados:
            print(f"{Fore.YELLOW}⚠️ Nada para exportar{Style.RESET_ALL}")
            return

        nome = f"export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.{formato}"

        if formato == "json":
            with open(nome, "w", encoding="utf-8") as f:
                json.dump(self.ultimos_resultados, f, indent=2, ensure_ascii=False, default=str)
        elif formato == "csv":
            import csv
            with open(nome, "w", newline="", encoding="utf-8") as f:
                writer = csv.DictWriter(f, fieldnames=self.ultimos_resultados[0].keys())
                writer.writeheader()
                writer.writerows(self.ultimos_resultados)

        print(f"{Fore.GREEN}💾 Exportado: {nome}{Style.RESET_ALL}")

    # ======================================================
    # MENU
    # ======================================================

    def menu(self):
        while True:
            print(f"""
{Fore.CYAN}{'='*70}
{Fore.YELLOW}{'BUSCADOR AUVO.DB':^70}
{Fore.CYAN}{'='*70}

1 - Buscar por TaskID
2 - Buscar por Usuário
3 - Buscar por Status
4 - Exportar últimos resultados
5 - Estatísticas do banco
0 - Sair
""")

            op = input("👉 Opção: ").strip()

            if op == "1":
                tid = input("TaskID: ").strip()
                if tid.isdigit():
                    self.buscar_taskid(int(tid))
            elif op == "2":
                val = input("ID ou Nome do usuário: ").strip()
                self.buscar_usuario(int(val) if val.isdigit() else val)
            elif op == "3":
                st = input("Status: ").strip()
                self.buscar_status(st)
            elif op == "4":
                fmt = input("Formato (json/csv): ").strip().lower()
                self.exportar(fmt)
            elif op == "5":
                self.mostrar_estatisticas()
            elif op == "0":
                break

    def mostrar_estatisticas(self):
        dados = []
        total = 0
        for t in self.obter_tabelas():
            e = self.obter_estrutura(t)
            if e:
                dados.append([t, len(e["colunas"]), e["total"]])
                total += e["total"]

        print(tabulate(dados, headers=["Tabela", "Colunas", "Registros"], tablefmt="grid"))
        print(f"{Fore.GREEN}📊 Total geral: {total}{Style.RESET_ALL}")

# ==========================================================
# MAIN
# ==========================================================

def main():
    db = DB_DEFAULT
    buscador = BuscadorTasksAuvo(db)

    if buscador.conectar():
        try:
            buscador.menu()
        finally:
            buscador.fechar()

if __name__ == "__main__":
    main()
