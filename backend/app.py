from __future__ import annotations

import asyncio
import json
import math
from typing import Any, Dict, List

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .backtester import BacktestParams, auto_optimize, run_backtest
from .bias_entry import compute_bias_score, evaluate_entry_signals
from .config_loader import AppConfig, load_config
from .data_adapter import get_adapter
from .db import add_journal_entry, init_db, list_journal_entries, save_levels_snapshot
from .mock_data import (
    SYMBOL_SPECS,
    append_live_tick,
    format_timeframe_label,
    parse_timeframe_seconds,
)
from .sr_engine import run_sr_engine

app = FastAPI(title="S&R Pro Multi-Timeframe Backend", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()
GLOBAL_CONFIG: AppConfig = load_config()


class JournalPayload(BaseModel):
    id: str
    symbol: str
    side: str
    entry: float
    stop: float
    tp1: float
    rr: float
    biasScore: int
    time: int
    notes: str = ""


class BacktestRequest(BaseModel):
    config: AppConfig | None = None
    params: BacktestParams = BacktestParams()
    start_time: int | None = None
    end_time: int | None = None
    startTime: int | None = None
    endTime: int | None = None


def build_mtf_payload(
    mtf_candles: Dict[str, Any], cfg: AppConfig
) -> Dict[str, Any]:
    """Run S&R Pro Toolkit engine across HTF, Bias, and LTF + compute Bias & Entry signals."""
    ltf_sec = parse_timeframe_seconds(cfg.market.baseLtfTimeframe)
    bias_sec = ltf_sec * cfg.market.biasMultiplier
    htf_sec = bias_sec * cfg.market.htfMultiplier

    htf_res = run_sr_engine(mtf_candles["htf"], cfg)
    bias_res = run_sr_engine(mtf_candles["bias"], cfg)
    ltf_res = run_sr_engine(mtf_candles["ltf"], cfg)

    bias_score = compute_bias_score(
        htf_candles=mtf_candles["htf"],
        htf_levels=htf_res["levels"],
        htf_atr=htf_res["currentAtr"],
        htf_last_swing=htf_res["lastSwingType"],
        ltf_candles=mtf_candles["ltf"],
        ltf_levels=ltf_res["levels"],
    )

    entry_eval = evaluate_entry_signals(
        ltf_candles=mtf_candles["ltf"],
        ltf_levels=ltf_res["levels"],
        bias_score=bias_score["score"],
        symbol=cfg.market.symbol,
    )

    return {
        "symbol": cfg.market.symbol,
        "timeframes": {
            "htf": format_timeframe_label(htf_sec),
            "bias": format_timeframe_label(bias_sec),
            "ltf": format_timeframe_label(ltf_sec),
        },
        "htf": {
            "candles": mtf_candles["htf"],
            **htf_res,
        },
        "bias": {
            "candles": mtf_candles["bias"],
            **bias_res,
            "biasScore": bias_score,
        },
        "ltf": {
            "candles": mtf_candles["ltf"],
            **ltf_res,
            "signals": entry_eval["signals"],
            "checklist": entry_eval["checklist"],
        },
    }


def _pearson_correlation(xs: List[float], ys: List[float]) -> float:
    n = min(len(xs), len(ys))
    if n < 3:
        return 0.0
    xs_w = xs[-n:]
    ys_w = ys[-n:]
    mx = sum(xs_w) / n
    my = sum(ys_w) / n
    cov = sum((x - mx) * (y - my) for x, y in zip(xs_w, ys_w))
    vx = sum((x - mx) ** 2 for x in xs_w)
    vy = sum((y - my) ** 2 for y in ys_w)
    denom = math.sqrt(vx * vy)
    if denom <= 1e-12:
        return 0.0
    return max(-1.0, min(1.0, cov / denom))


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/api/config")
def get_config() -> Dict[str, Any]:
    return GLOBAL_CONFIG.model_dump()


@app.post("/api/config")
def update_config(new_cfg: AppConfig) -> Dict[str, Any]:
    global GLOBAL_CONFIG
    GLOBAL_CONFIG = new_cfg
    return GLOBAL_CONFIG.model_dump()


@app.post("/api/analysis")
def analyze_market(cfg: AppConfig | None = None) -> Dict[str, Any]:
    active_cfg = cfg or GLOBAL_CONFIG
    adapter = get_adapter(active_cfg.market.dataSource)
    mtf = adapter.fetch_mtf(
        symbol=active_cfg.market.symbol,
        base_ltf_tf=active_cfg.market.baseLtfTimeframe,
        bias_multiplier=active_cfg.market.biasMultiplier,
        htf_multiplier=active_cfg.market.htfMultiplier,
        bars_per_pane=active_cfg.market.barsPerPane,
    )
    payload = build_mtf_payload(mtf, active_cfg)
    save_levels_snapshot(
        active_cfg.market.symbol,
        payload["timeframes"]["htf"],
        payload["htf"]["visibleLevels"],
    )
    return payload


@app.post("/api/backtest")
def run_strategy_backtest(req: BacktestRequest) -> Dict[str, Any]:
    active_cfg = req.config or GLOBAL_CONFIG
    adapter = get_adapter(active_cfg.market.dataSource)
    mtf = adapter.fetch_mtf(
        symbol=active_cfg.market.symbol,
        base_ltf_tf=active_cfg.market.baseLtfTimeframe,
        bias_multiplier=active_cfg.market.biasMultiplier,
        htf_multiplier=active_cfg.market.htfMultiplier,
        bars_per_pane=active_cfg.market.barsPerPane,
    )
    start_t = req.start_time if req.start_time is not None else (
        req.startTime if req.startTime is not None else req.params.startTime
    )
    end_t = req.end_time if req.end_time is not None else (
        req.endTime if req.endTime is not None else req.params.endTime
    )
    return run_backtest(mtf, active_cfg, req.params, start_time=start_t, end_time=end_t)


@app.post("/api/optimize")
def optimize_strategy(req: BacktestRequest) -> Dict[str, Any]:
    active_cfg = req.config or GLOBAL_CONFIG
    adapter = get_adapter(active_cfg.market.dataSource)
    mtf = adapter.fetch_mtf(
        symbol=active_cfg.market.symbol,
        base_ltf_tf=active_cfg.market.baseLtfTimeframe,
        bias_multiplier=active_cfg.market.biasMultiplier,
        htf_multiplier=active_cfg.market.htfMultiplier,
        bars_per_pane=active_cfg.market.barsPerPane,
    )
    start_t = req.start_time if req.start_time is not None else (
        req.startTime if req.startTime is not None else req.params.startTime
    )
    end_t = req.end_time if req.end_time is not None else (
        req.endTime if req.endTime is not None else req.params.endTime
    )
    return auto_optimize(mtf, active_cfg, req.params, start_time=start_t, end_time=end_t)


@app.get("/api/correlation")
def get_correlation_matrix(
    symbol: str = "BTC/USDT",
    timeframe: str = "5m",
    lookback: int = 60,
) -> Dict[str, Any]:
    adapter = get_adapter(GLOBAL_CONFIG.market.dataSource)
    base_mtf = adapter.fetch_mtf(symbol, timeframe, 8, 8, lookback + 5)
    base_bars = base_mtf["ltf"]
    base_rets = [
        (base_bars[i]["close"] - base_bars[i - 1]["close"]) / max(base_bars[i - 1]["close"], 1e-9)
        for i in range(1, len(base_bars))
    ]
    peers = [
        "BTC/USDT",
        "ETH/USDT",
        "SOL/USDT",
        "EURUSD",
        "GBPUSD",
        "USDJPY",
        "XAUUSD",
        "NAS100",
        "SPX500",
        "VIX",
    ]
    results: List[Dict[str, Any]] = []
    for peer in peers:
        if peer not in SYMBOL_SPECS:
            continue
        p_mtf = adapter.fetch_mtf(peer, timeframe, 8, 8, lookback + 5)
        p_bars = p_mtf["ltf"]
        p_rets = [
            (p_bars[i]["close"] - p_bars[i - 1]["close"]) / max(p_bars[i - 1]["close"], 1e-9)
            for i in range(1, len(p_bars))
        ]
        corr = 1.0 if peer == symbol else _pearson_correlation(base_rets[-lookback:], p_rets[-lookback:])
        last_c = p_bars[-1]["close"]
        first_c = p_bars[0]["close"]
        results.append(
            {
                "symbol": peer,
                "correlation": round(corr, 2),
                "lastPrice": last_c,
                "changePct": round(((last_c - first_c) / max(first_c, 1e-9)) * 100.0, 2),
                "sampleSize": min(len(base_rets), len(p_rets), lookback),
            }
        )
    return {"baseSymbol": symbol, "entries": results}


@app.get("/api/journal")
def get_journal() -> Dict[str, Any]:
    return {"entries": list_journal_entries()}


@app.post("/api/journal")
def create_journal_entry(item: JournalPayload) -> Dict[str, Any]:
    saved = add_journal_entry(item.model_dump())
    return {"entry": saved}


@app.websocket("/ws/ohlcv")
async def websocket_ohlcv(websocket: WebSocket) -> None:
    """
    Single WebSocket feed streaming synchronized HTF/Bias/LTF OHLCV bars,
    recomputed S&R zones, Bias score, and Confirmation/Entry signals.
    Accepts JSON config updates from the client at any time.
    """
    await websocket.accept()
    active_cfg = GLOBAL_CONFIG.model_copy(deep=True)
    adapter = get_adapter(active_cfg.market.dataSource)
    mtf = adapter.fetch_mtf(
        symbol=active_cfg.market.symbol,
        base_ltf_tf=active_cfg.market.baseLtfTimeframe,
        bias_multiplier=active_cfg.market.biasMultiplier,
        htf_multiplier=active_cfg.market.htfMultiplier,
        bars_per_pane=active_cfg.market.barsPerPane,
    )
    tick_step = 0

    try:
        # Send immediate initial snapshot
        await websocket.send_text(json.dumps(build_mtf_payload(mtf, active_cfg)))

        while True:
            try:
                raw_msg = await asyncio.wait_for(websocket.receive_text(), timeout=2.0)
                msg = json.loads(raw_msg)
                if msg.get("type") == "config" and isinstance(msg.get("config"), dict):
                    prev_market = active_cfg.market.model_dump()
                    active_cfg = AppConfig(**msg["config"])
                    if active_cfg.market.model_dump() != prev_market:
                        adapter = get_adapter(active_cfg.market.dataSource)
                        mtf = adapter.fetch_mtf(
                            symbol=active_cfg.market.symbol,
                            base_ltf_tf=active_cfg.market.baseLtfTimeframe,
                            bias_multiplier=active_cfg.market.biasMultiplier,
                            htf_multiplier=active_cfg.market.htfMultiplier,
                            bars_per_pane=active_cfg.market.barsPerPane,
                        )
                    await websocket.send_text(
                        json.dumps(build_mtf_payload(mtf, active_cfg))
                    )
            except asyncio.TimeoutError:
                tick_step += 1
                ltf_sec = parse_timeframe_seconds(active_cfg.market.baseLtfTimeframe)
                bias_sec = ltf_sec * active_cfg.market.biasMultiplier
                htf_sec = bias_sec * active_cfg.market.htfMultiplier
                append_live_tick(
                    mtf=mtf,
                    symbol=active_cfg.market.symbol,
                    ltf_seconds=ltf_sec,
                    bias_seconds=bias_sec,
                    htf_seconds=htf_sec,
                    tick_step=tick_step,
                )
                await websocket.send_text(json.dumps(build_mtf_payload(mtf, active_cfg)))
    except WebSocketDisconnect:
        return
