from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List


DB_PATH = Path(__file__).resolve().parent / "sr_pro.db"


def get_connection(db_path: Path = DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: Path = DB_PATH) -> None:
    """Initialize SQLite tables for S&R level snapshots and entry trade journal."""
    with get_connection(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS level_snapshots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                symbol TEXT NOT NULL,
                timeframe TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS trade_journal (
                id TEXT PRIMARY KEY,
                symbol TEXT NOT NULL,
                side TEXT NOT NULL,
                entry_price REAL NOT NULL,
                stop_price REAL NOT NULL,
                tp1_price REAL NOT NULL,
                rr REAL NOT NULL,
                bias_score INTEGER NOT NULL,
                bar_time INTEGER NOT NULL,
                notes TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()


def save_levels_snapshot(
    symbol: str, timeframe: str, levels: List[Dict[str, Any]], db_path: Path = DB_PATH
) -> None:
    with get_connection(db_path) as conn:
        conn.execute(
            "INSERT INTO level_snapshots (symbol, timeframe, payload_json) VALUES (?, ?, ?)",
            (symbol, timeframe, json.dumps(levels)),
        )
        conn.commit()


def add_journal_entry(entry: Dict[str, Any], db_path: Path = DB_PATH) -> Dict[str, Any]:
    with get_connection(db_path) as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO trade_journal
            (id, symbol, side, entry_price, stop_price, tp1_price, rr, bias_score, bar_time, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                entry["id"],
                entry["symbol"],
                entry["side"],
                entry["entry"],
                entry["stop"],
                entry["tp1"],
                entry["rr"],
                entry["biasScore"],
                entry["time"],
                entry.get("notes", ""),
            ),
        )
        conn.commit()
    return entry


def list_journal_entries(db_path: Path = DB_PATH) -> List[Dict[str, Any]]:
    with get_connection(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM trade_journal ORDER BY bar_time DESC LIMIT 100"
        ).fetchall()
    return [
        {
            "id": r["id"],
            "symbol": r["symbol"],
            "side": r["side"],
            "entry": r["entry_price"],
            "stop": r["stop_price"],
            "tp1": r["tp1_price"],
            "rr": r["rr"],
            "biasScore": r["bias_score"],
            "time": r["bar_time"],
            "notes": r["notes"],
        }
        for r in rows
    ]
