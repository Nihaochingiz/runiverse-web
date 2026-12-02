import os
from collections.abc import Iterator
from contextlib import asynccontextmanager
from datetime import date as Date
from decimal import Decimal
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field, StringConstraints

ROOT = Path(__file__).resolve().parent
Kilometers = Annotated[Decimal, Field(gt=0, max_digits=9, decimal_places=3)]
RANKS = [
    ("Starter", 0), ("Runner", 25), ("Pacer", 75),
    ("Athlete", 150), ("Marathoner", 300), ("Legend", 500),
]


class RunInput(BaseModel):
    date: Date
    distance_km: Kilometers
    duration_minutes: Annotated[int, Field(gt=0, le=2147483647)]
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] = ""


class RewardInput(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    cost_km: Kilometers


class SettingsInput(BaseModel):
    game_enabled: bool | None = None
    spend_km: bool | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    with ConnectionPool(
        kwargs={
            "host": os.getenv("DB_HOST", "localhost"),
            "port": os.getenv("DB_PORT", "5432"),
            "dbname": os.getenv("POSTGRES_DB", "runiverse"),
            "user": os.getenv("POSTGRES_USER", "runiverse"),
            "password": os.getenv("POSTGRES_PASSWORD", "runiverse-local"),
            "row_factory": dict_row,
        },
        min_size=1,
        max_size=8,
        open=False,
    ) as pool:
        pool.wait(timeout=20)
        with pool.connection() as conn:
            conn.execute("SELECT pg_advisory_xact_lock(932719)")
            conn.execute((ROOT / "schema.sql").read_text(encoding="utf-8"))
        app.state.pool = pool
        yield


app = FastAPI(title="Runiverse API", lifespan=lifespan)


def read_connection(request: Request) -> Iterator[Connection]:
    with request.app.state.pool.connection() as conn:
        yield conn


def write_connection(request: Request) -> Iterator[Connection]:
    # Serialize journal changes with reward claims for a consistent balance.
    with request.app.state.pool.connection() as conn:
        conn.execute("SELECT id FROM settings WHERE id = 1 FOR UPDATE")
        yield conn


ReadConnection = Annotated[Connection, Depends(read_connection, scope="function")]
WriteConnection = Annotated[Connection, Depends(write_connection, scope="function")]


def get_settings(conn):
    return conn.execute(
        "SELECT game_enabled, spend_km FROM settings WHERE id = 1"
    ).fetchone()


def available_distance(total, redeemed, settings):
    return max(0, total - redeemed) if settings["spend_km"] else total


def snapshot(conn):
    settings = get_settings(conn)
    runs = conn.execute("SELECT * FROM runs ORDER BY date DESC, id DESC").fetchall()
    rewards = conn.execute("SELECT * FROM rewards ORDER BY redeemed, cost_km, id").fetchall()
    total = sum(run["distance_km"] for run in runs)
    minutes = sum(run["duration_minutes"] for run in runs)
    redeemed = sum(reward["cost_km"] for reward in rewards if reward["redeemed"])
    current = next(index for index in reversed(range(len(RANKS))) if total >= RANKS[index][1])
    rank_name, rank_km = RANKS[current]
    next_rank = RANKS[current + 1] if current + 1 < len(RANKS) else None
    return {
        "settings": settings,
        "runs": runs,
        "rewards": rewards,
        "stats": {
            "distance_km": total,
            "duration_minutes": minutes,
            "available_km": available_distance(total, redeemed, settings),
            "rank": {"name": rank_name, "distance_km": rank_km},
            "next_rank": {"name": next_rank[0], "distance_km": next_rank[1]} if next_rank else None,
        },
    }


@app.get("/api/health")
def health(conn: ReadConnection):
    conn.execute("SELECT 1")
    return {"status": "ok"}


@app.get("/api/state")
def state(conn: ReadConnection):
    conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
    return snapshot(conn)


@app.post("/api/runs", status_code=201)
def add_run(run: RunInput, conn: WriteConnection):
    conn.execute(
        "INSERT INTO runs (date, distance_km, duration_minutes, note) "
        "VALUES (%(date)s, %(distance_km)s, %(duration_minutes)s, %(note)s)",
        run.model_dump(),
    )
    return snapshot(conn)


@app.delete("/api/runs/{run_id}")
def delete_run(run_id: int, conn: WriteConnection):
    if not conn.execute("DELETE FROM runs WHERE id = %s", (run_id,)).rowcount:
        raise HTTPException(404, "Пробежка не найдена")
    return snapshot(conn)


@app.post("/api/rewards", status_code=201)
def add_reward(reward: RewardInput, conn: WriteConnection):
    if not get_settings(conn)["game_enabled"]:
        raise HTTPException(409, "Игровой режим выключен")
    conn.execute(
        "INSERT INTO rewards (title, cost_km) VALUES (%(title)s, %(cost_km)s)",
        reward.model_dump(),
    )
    return snapshot(conn)


@app.post("/api/rewards/{reward_id}/claim")
def claim_reward(reward_id: int, conn: WriteConnection):
    data = snapshot(conn)
    if not data["settings"]["game_enabled"]:
        raise HTTPException(409, "Игровой режим выключен")
    reward = next((item for item in data["rewards"] if item["id"] == reward_id), None)
    if reward is None:
        raise HTTPException(404, "Награда не найдена")
    if reward["redeemed"]:
        return data
    if reward["cost_km"] > data["stats"]["available_km"]:
        raise HTTPException(409, "Пока не хватает километров")
    conn.execute("UPDATE rewards SET redeemed = true WHERE id = %s", (reward_id,))
    return snapshot(conn)


@app.delete("/api/rewards/{reward_id}")
def delete_reward(reward_id: int, conn: WriteConnection):
    if not conn.execute("DELETE FROM rewards WHERE id = %s", (reward_id,)).rowcount:
        raise HTTPException(404, "Награда не найдена")
    return snapshot(conn)


@app.patch("/api/settings")
def update_settings(settings: SettingsInput, conn: WriteConnection):
    conn.execute(
        "UPDATE settings SET game_enabled = COALESCE(%(game_enabled)s, game_enabled), "
        "spend_km = COALESCE(%(spend_km)s, spend_km) WHERE id = 1",
        settings.model_dump(),
    )
    return snapshot(conn)


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="frontend")
