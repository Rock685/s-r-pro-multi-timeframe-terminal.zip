from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel

from .bias_entry import compute_bias_score, compute_sma
from .config_loader import AppConfig
from .mock_data import Candle, get_symbol_spec
from .sr_engine import run_sr_engine


class BacktestParams(BaseModel):
    sensitivity: float = 10.0
    atrMult: float = 0.5
    minSweeps: int = 0
    biasThreshold: int = 30
    spreadPct: float = 0.02
    startTime: Optional[int] = None
    endTime: Optional[int] = None


def _build_param_config(cfg: AppConfig, params: BacktestParams) -> AppConfig:
    cloned = cfg.model_copy(deep=True)
    cloned.detection.sensitivity = float(params.sensitivity)
    cloned.sizing.atrMult = float(params.atrMult)
    cloned.minimumRequirements.minSweeps = int(params.minSweeps)
    return cloned


def run_backtest(
    mtf_candles: Dict[str, List[Candle]],
    cfg: AppConfig,
    params: BacktestParams,
    initial_equity: float = 10000.0,
    risk_per_trade_pct: float = 1.0,
    start_time: Optional[int] = None,
    end_time: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Bar-by-bar MTF Strategy Backtester:
    - Applies Spread & Commission (spreadPct) on both entry and exit fills.
    - Dynamically sizes each position to risk exactly 1% of current equity at SL.
    - Conservative intra-bar resolution: if high/low touches BOTH TP and SL, exits at SL.
    - Respects optional locked trade window [start_time, end_time] so only entries inside
      that window are evaluated.
    """
    htf_candles = mtf_candles.get("htf", [])
    ltf_candles = mtf_candles.get("ltf", [])
    symbol = cfg.market.symbol
    _, _, decimals = get_symbol_spec(symbol)

    effective_start = start_time if start_time is not None else params.startTime
    effective_end = end_time if end_time is not None else params.endTime
    if (
        effective_start is not None
        and effective_end is not None
        and effective_start > effective_end
    ):
        effective_start, effective_end = effective_end, effective_start

    if len(ltf_candles) < 25 or not htf_candles:
        return {
            "symbol": symbol,
            "totalTrades": 0,
            "wins": 0,
            "losses": 0,
            "breakevens": 0,
            "winRate": 0.0,
            "profitFactor": None,
            "profitFactorLabel": "N/A",
            "averageR": 0.0,
            "expectancy": 0.0,
            "maxDrawdownPct": 0.0,
            "netProfitPct": 0.0,
            "finalEquity": round(initial_equity, 2),
            "trades": [],
            "equityCurve": [],
        }

    sim_cfg = _build_param_config(cfg, params)
    htf_res = run_sr_engine(htf_candles, sim_cfg)
    ltf_res = run_sr_engine(ltf_candles, sim_cfg)

    htf_levels = htf_res["levels"]
    ltf_levels = ltf_res["levels"]
    htf_atr = float(htf_res["currentAtr"])
    htf_last_swing = str(htf_res["lastSwingType"])

    active_sup = [l for l in ltf_levels if not l["isUserHidden"] and l["isSupport"]]
    active_res = [l for l in ltf_levels if not l["isUserHidden"] and not l["isSupport"]]
    volumes = [c["volume"] for c in ltf_candles]

    fee = max(0.0, float(params.spreadPct)) / 100.0
    threshold = max(0, min(100, int(params.biasThreshold)))
    min_sweeps = max(0, int(params.minSweeps))

    equity = float(initial_equity)
    peak_equity = equity
    max_drawdown_pct = 0.0
    equity_curve: List[Dict[str, Any]] = []
    trades: List[Dict[str, Any]] = []
    open_trade: Optional[Dict[str, Any]] = None

    # Pre-index HTF cursor to avoid quadratic slicing per bar
    htf_ptr = 0

    for idx in range(20, len(ltf_candles)):
        bar = ltf_candles[idx]
        bar_time = bar["time"]

        while htf_ptr + 1 < len(htf_candles) and htf_candles[htf_ptr + 1]["time"] <= bar_time:
            htf_ptr += 1

        in_start = effective_start is None or bar_time >= effective_start
        in_end = effective_end is None or bar_time <= effective_end
        in_window = in_start and in_end
        is_window_end = (
            effective_end is not None and bar_time >= effective_end
        ) or idx == len(ltf_candles) - 1

        # 1. Manage any open position first (Conservative SL priority if both TP & SL touched)
        if open_trade is not None:
            is_long = open_trade["type"] == "LONG"
            stop_price = open_trade["stopPrice"]
            tp_price = open_trade["tpPrice"]

            hit_sl = bar["low"] <= stop_price if is_long else bar["high"] >= stop_price
            hit_tp = bar["high"] >= tp_price if is_long else bar["low"] <= tp_price

            exit_raw: Optional[float] = None
            if hit_sl:
                # Conservative edge case: SL wins whenever both SL and TP hit on same candle
                exit_raw = stop_price
            elif hit_tp:
                exit_raw = tp_price
            elif is_window_end:
                exit_raw = bar["close"]

            if exit_raw is not None:
                exit_fill = exit_raw * (1.0 - fee) if is_long else exit_raw * (1.0 + fee)
                entry_fill = open_trade["entryFill"]
                qty = open_trade["qty"]
                risk_amt = open_trade["riskAmount"]

                pnl = (
                    qty * (exit_fill - entry_fill)
                    if is_long
                    else qty * (entry_fill - exit_fill)
                )
                r_mult = pnl / max(risk_amt, 1e-9)
                equity_before = equity
                equity = max(1.0, equity + pnl)
                peak_equity = max(peak_equity, equity)
                dd_pct = ((peak_equity - equity) / peak_equity) * 100.0
                max_drawdown_pct = max(max_drawdown_pct, dd_pct)

                status = "WIN" if r_mult > 0.02 else ("LOSS" if r_mult < -0.02 else "BE")
                trades.append(
                    {
                        "id": f"BT-{symbol}-{len(trades) + 1}-{open_trade['entryTime']}",
                        "entryTime": open_trade["entryTime"],
                        "exitTime": bar_time,
                        "entryPrice": round(open_trade["entryPrice"], decimals),
                        "exitPrice": round(exit_raw, decimals),
                        "stopPrice": round(stop_price, decimals),
                        "tpPrice": round(tp_price, decimals),
                        "type": open_trade["type"],
                        "rMultiple": round(r_mult, 2),
                        "pnl": round(pnl, 2),
                        "pnlPct": round((pnl / max(equity_before, 1e-9)) * 100.0, 2),
                        "status": status,
                    }
                )
                open_trade = None

        # Record equity curve point inside locked testing window
        if in_window:
            cur_dd = ((peak_equity - equity) / peak_equity) * 100.0 if peak_equity > 0 else 0.0
            equity_curve.append(
                {
                    "time": bar_time,
                    "equity": round(equity, 2),
                    "drawdownPct": round(cur_dd, 2),
                }
            )

        # 2. Check for new entry signal ONLY if flat, inside locked window, and >= 1 bar remains
        if open_trade is not None or not in_window or is_window_end:
            continue

        vol_sma20 = compute_sma(volumes[max(0, idx - 19) : idx + 1], 20)
        if bar["volume"] <= vol_sma20:
            continue

        htf_slice = htf_candles[: htf_ptr + 1]
        htf_lvls_slice = [l for l in htf_levels if l["startTime"] <= bar_time]
        ltf_lvls_slice = [l for l in ltf_levels if l["startBar"] < idx]

        bias_info = compute_bias_score(
            htf_candles=htf_slice,
            htf_levels=htf_lvls_slice,
            htf_atr=htf_atr,
            htf_last_swing=htf_last_swing,
            ltf_candles=ltf_candles[: idx + 1],
            ltf_levels=ltf_lvls_slice,
        )
        bias_score = int(bias_info["score"])

        if bias_score >= threshold:
            for l in active_sup:
                if l["startBar"] >= idx:
                    continue
                if l["isMitigated"] and l["mitigationBar"] < idx:
                    continue
                if l["sweeps"] < min_sweeps:
                    continue
                swept = bar["low"] < l["btm"] and min(bar["close"], bar["open"]) > l["btm"]
                if swept and bar["close"] > l["top"]:
                    raw_entry = bar["close"]
                    stop_p = l["btm"]
                    if raw_entry <= stop_p:
                        continue
                    opposing = [
                        r["basePrice"]
                        for r in active_res
                        if r["startBar"] < idx
                        and r["basePrice"] > raw_entry
                        and (not r["isMitigated"] or r["mitigationBar"] > idx)
                    ]
                    tp_p = (
                        min(opposing)
                        if opposing
                        else raw_entry + (raw_entry - stop_p) * 2.0
                    )
                    entry_fill = raw_entry * (1.0 + fee)
                    stop_exit_fill = stop_p * (1.0 - fee)
                    unit_risk = max(entry_fill - stop_exit_fill, 1e-9)
                    risk_amt = equity * (risk_per_trade_pct / 100.0)
                    qty = risk_amt / unit_risk
                    open_trade = {
                        "type": "LONG",
                        "entryTime": bar_time,
                        "entryPrice": raw_entry,
                        "entryFill": entry_fill,
                        "stopPrice": stop_p,
                        "tpPrice": tp_p,
                        "qty": qty,
                        "riskAmount": risk_amt,
                    }
                    break

        elif bias_score <= -threshold:
            for l in active_res:
                if l["startBar"] >= idx:
                    continue
                if l["isMitigated"] and l["mitigationBar"] < idx:
                    continue
                if l["sweeps"] < min_sweeps:
                    continue
                swept = bar["high"] > l["top"] and max(bar["close"], bar["open"]) < l["top"]
                if swept and bar["close"] < l["btm"]:
                    raw_entry = bar["close"]
                    stop_p = l["top"]
                    if stop_p <= raw_entry:
                        continue
                    opposing = [
                        s["basePrice"]
                        for s in active_sup
                        if s["startBar"] < idx
                        and s["basePrice"] < raw_entry
                        and (not s["isMitigated"] or s["mitigationBar"] > idx)
                    ]
                    tp_p = (
                        max(opposing)
                        if opposing
                        else raw_entry - (stop_p - raw_entry) * 2.0
                    )
                    entry_fill = raw_entry * (1.0 - fee)
                    stop_exit_fill = stop_p * (1.0 + fee)
                    unit_risk = max(stop_exit_fill - entry_fill, 1e-9)
                    risk_amt = equity * (risk_per_trade_pct / 100.0)
                    qty = risk_amt / unit_risk
                    open_trade = {
                        "type": "SHORT",
                        "entryTime": bar_time,
                        "entryPrice": raw_entry,
                        "entryFill": entry_fill,
                        "stopPrice": stop_p,
                        "tpPrice": tp_p,
                        "qty": qty,
                        "riskAmount": risk_amt,
                    }
                    break

    total_trades = len(trades)
    wins = sum(1 for t in trades if t["status"] == "WIN")
    losses = sum(1 for t in trades if t["status"] == "LOSS")
    breakevens = total_trades - wins - losses

    win_rate = round((wins / total_trades) * 100.0, 2) if total_trades > 0 else 0.0
    pos_r = sum(t["rMultiple"] for t in trades if t["rMultiple"] > 0)
    neg_r = abs(sum(t["rMultiple"] for t in trades if t["rMultiple"] < 0))

    profit_factor: Optional[float] = None
    if total_trades == 0 or (pos_r == 0 and neg_r == 0):
        pf_label = "N/A"
    elif neg_r == 0:
        pf_label = "∞"
    else:
        profit_factor = round(pos_r / neg_r, 2)
        pf_label = f"{profit_factor:.2f}"

    avg_r = (
        round(sum(t["rMultiple"] for t in trades) / total_trades, 2)
        if total_trades > 0
        else 0.0
    )
    avg_win_r = pos_r / wins if wins > 0 else 0.0
    avg_loss_r = neg_r / losses if losses > 0 else 0.0
    win_p = wins / total_trades if total_trades > 0 else 0.0
    loss_p = losses / total_trades if total_trades > 0 else 0.0
    expectancy = round((win_p * avg_win_r) - (loss_p * avg_loss_r), 2)

    net_profit_pct = round(((equity - initial_equity) / initial_equity) * 100.0, 2)

    return {
        "symbol": symbol,
        "totalTrades": total_trades,
        "wins": wins,
        "losses": losses,
        "breakevens": breakevens,
        "winRate": win_rate,
        "profitFactor": profit_factor,
        "profitFactorLabel": pf_label,
        "averageR": avg_r,
        "expectancy": expectancy,
        "maxDrawdownPct": round(max_drawdown_pct, 2),
        "netProfitPct": net_profit_pct,
        "finalEquity": round(equity, 2),
        "trades": trades,
        "equityCurve": equity_curve,
    }


def auto_optimize(
    mtf_candles: Dict[str, List[Candle]],
    cfg: AppConfig,
    base_params: BacktestParams,
    start_time: Optional[int] = None,
    end_time: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Walk-forward parameter optimization across ATR Mult (0.1..1.0) and Sensitivity (5..20)
    evaluating trades strictly within the optional Locked Range [start_time, end_time],
    returning the parameter set yielding the highest Profit Factor.
    """
    effective_start = start_time if start_time is not None else base_params.startTime
    effective_end = end_time if end_time is not None else base_params.endTime

    atr_grid = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0]
    sens_grid = [5.0, 8.0, 10.0, 12.0, 15.0, 18.0, 20.0]

    best_score = -1.0
    best_params = base_params
    best_result = run_backtest(
        mtf_candles,
        cfg,
        base_params,
        start_time=effective_start,
        end_time=effective_end,
    )
    combinations_tested = 0

    for atr_m in atr_grid:
        for sens in sens_grid:
            combinations_tested += 1
            candidate = BacktestParams(
                sensitivity=sens,
                atrMult=atr_m,
                minSweeps=base_params.minSweeps,
                biasThreshold=base_params.biasThreshold,
                spreadPct=base_params.spreadPct,
                startTime=effective_start,
                endTime=effective_end,
            )
            res = run_backtest(
                mtf_candles,
                cfg,
                candidate,
                start_time=effective_start,
                end_time=effective_end,
            )
            if res["totalTrades"] == 0:
                continue

            pf_val = (
                99.0
                if res["profitFactor"] is None and res["wins"] > 0
                else float(res["profitFactor"] or 0.0)
            )
            robustness = 1.0 if res["totalTrades"] >= 2 else 0.75
            score = pf_val * robustness + (res["netProfitPct"] * 0.001)

            if score > best_score:
                best_score = score
                best_params = candidate
                best_result = res

    best_pf_numeric = (
        99.0
        if best_result["profitFactor"] is None and best_result["wins"] > 0
        else float(best_result["profitFactor"] or 0.0)
    )

    return {
        "bestParams": best_params.model_dump(),
        "bestProfitFactor": round(best_pf_numeric, 2),
        "bestNetProfitPct": best_result["netProfitPct"],
        "bestTotalTrades": best_result["totalTrades"],
        "combinationsTested": combinations_tested,
        "backtest": best_result,
    }
