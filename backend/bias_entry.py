from __future__ import annotations

from typing import Any, Dict, List, Optional

from .mock_data import Candle


def compute_ema(values: List[float], period: int = 50) -> float:
    """Compute standard Exponential Moving Average over closing prices."""
    if not values:
        return 0.0
    k = 2.0 / (period + 1)
    ema = values[0]
    for v in values[1:]:
        ema = v * k + ema * (1.0 - k)
    return ema


def compute_sma(values: List[float], period: int = 20) -> float:
    """Compute Simple Moving Average over trailing `period` elements."""
    if not values:
        return 0.0
    window = values[-period:]
    return sum(window) / len(window)


def compute_bias_score(
    htf_candles: List[Candle],
    htf_levels: List[Dict[str, Any]],
    htf_atr: float,
    htf_last_swing: str,
    ltf_candles: List[Candle],
    ltf_levels: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Deterministic Bias Pane algorithm (-100 to +100):
    1. HTF.close > HTF.EMA(50) => +25 else -25
    2. HTF.lastSwing is HH&HL => +25; LH&LL => -25
    3. LTF.price near HTF support zone (within 0.5*ATR) => +25; near resistance => -25
    4. Recent LTF sweep of support AND close back above => +25; resistance sweep => -25
    """
    if not htf_candles or not ltf_candles:
        return {
            "score": 0,
            "direction": "NEUTRAL",
            "color": "#808080",
            "ema50": 0.0,
            "emaDelta": 0,
            "swingDelta": 0,
            "proximityDelta": 0,
            "sweepDelta": 0,
            "nearestSupport": None,
            "nearestResistance": None,
        }

    htf_closes = [c["close"] for c in htf_candles]
    ema50 = compute_ema(htf_closes, 50)
    htf_close = htf_closes[-1]
    ltf_last = ltf_candles[-1]
    ltf_price = ltf_last["close"]

    bias = 0

    # 1. EMA(50) trend filter
    ema_delta = 25 if htf_close > ema50 else -25
    bias += ema_delta

    # 2. Swing structure
    swing_delta = 0
    if htf_last_swing == "HH_HL":
        swing_delta = 25
    elif htf_last_swing == "LH_LL":
        swing_delta = -25
    bias += swing_delta

    # 3. Proximity to unmitigated HTF zones (within 0.5 * HTF ATR)
    prox_band = htf_atr * 0.5
    active_htf_sup = [
        l for l in htf_levels if not l["isMitigated"] and not l["isUserHidden"] and l["isSupport"]
    ]
    active_htf_res = [
        l for l in htf_levels if not l["isMitigated"] and not l["isUserHidden"] and not l["isSupport"]
    ]

    nearest_sup: Optional[Dict[str, Any]] = None
    nearest_res: Optional[Dict[str, Any]] = None

    if active_htf_sup:
        nearest_sup_lvl = min(
            active_htf_sup,
            key=lambda l: 0.0
            if l["btm"] <= ltf_price <= l["top"]
            else min(abs(ltf_price - l["top"]), abs(ltf_price - l["btm"])),
        )
        sup_dist = (
            0.0
            if nearest_sup_lvl["btm"] <= ltf_price <= nearest_sup_lvl["top"]
            else min(
                abs(ltf_price - nearest_sup_lvl["top"]),
                abs(ltf_price - nearest_sup_lvl["btm"]),
            )
        )
        nearest_sup = {
            "basePrice": nearest_sup_lvl["basePrice"],
            "top": nearest_sup_lvl["top"],
            "btm": nearest_sup_lvl["btm"],
            "distance": round(sup_dist, 4),
            "distanceAtr": round(sup_dist / max(htf_atr, 1e-9), 2),
        }

    if active_htf_res:
        nearest_res_lvl = min(
            active_htf_res,
            key=lambda l: 0.0
            if l["btm"] <= ltf_price <= l["top"]
            else min(abs(ltf_price - l["top"]), abs(ltf_price - l["btm"])),
        )
        res_dist = (
            0.0
            if nearest_res_lvl["btm"] <= ltf_price <= nearest_res_lvl["top"]
            else min(
                abs(ltf_price - nearest_res_lvl["top"]),
                abs(ltf_price - nearest_res_lvl["btm"]),
            )
        )
        nearest_res = {
            "basePrice": nearest_res_lvl["basePrice"],
            "top": nearest_res_lvl["top"],
            "btm": nearest_res_lvl["btm"],
            "distance": round(res_dist, 4),
            "distanceAtr": round(res_dist / max(htf_atr, 1e-9), 2),
        }

    proximity_delta = 0
    if nearest_sup and nearest_sup["distance"] <= prox_band:
        proximity_delta += 25
    if nearest_res and nearest_res["distance"] <= prox_band:
        proximity_delta -= 25
    bias += proximity_delta

    # 4. Recent LTF sweep (last 3 bars) & close back inside/above/below
    recent_bars = ltf_candles[-3:]
    active_ltf_sup = [
        l for l in ltf_levels if not l["isMitigated"] and not l["isUserHidden"] and l["isSupport"]
    ]
    active_ltf_res = [
        l for l in ltf_levels if not l["isMitigated"] and not l["isUserHidden"] and not l["isSupport"]
    ]

    sweep_delta = 0
    sup_swept = any(
        b["low"] < l["btm"] and min(b["close"], b["open"]) > l["btm"] and b["close"] > l["btm"]
        for b in recent_bars
        for l in active_ltf_sup
    )
    res_swept = any(
        b["high"] > l["top"] and max(b["close"], b["open"]) < l["top"] and b["close"] < l["top"]
        for b in recent_bars
        for l in active_ltf_res
    )
    if sup_swept:
        sweep_delta += 25
    if res_swept:
        sweep_delta -= 25
    bias += sweep_delta

    score = max(-100, min(100, bias))
    if score >= 30:
        direction = "BULLISH"
        color = "#089981"
    elif score <= -30:
        direction = "BEARISH"
        color = "#f23645"
    else:
        direction = "NEUTRAL"
        color = "#808080"

    return {
        "score": score,
        "direction": direction,
        "color": color,
        "ema50": round(ema50, 4),
        "emaDelta": ema_delta,
        "swingDelta": swing_delta,
        "proximityDelta": proximity_delta,
        "sweepDelta": sweep_delta,
        "nearestSupport": nearest_sup,
        "nearestResistance": nearest_res,
    }


def evaluate_entry_signals(
    ltf_candles: List[Candle],
    ltf_levels: List[Dict[str, Any]],
    bias_score: int,
    symbol: str,
) -> Dict[str, Any]:
    """
    Evaluate Confirmation/Entry Pane rules across LTF bars & latest candle checklist:
    - LONG:  bias >= +30 AND LTF sweep of support AND LTF close > support.top AND volume > SMA(volume, 20)
    - SHORT: bias <= -30 AND LTF sweep of resistance AND LTF close < resistance.btm AND volume > SMA(volume, 20)
    """
    signals: List[Dict[str, Any]] = []
    if not ltf_candles:
        return {
            "signals": [],
            "checklist": {
                "biasAligned": False,
                "sweepOccurred": False,
                "closeConfirmed": False,
                "volumeOk": False,
                "ready": False,
                "side": "NONE",
            },
        }

    volumes = [c["volume"] for c in ltf_candles]
    active_sup = [
        l for l in ltf_levels if not l["isUserHidden"] and l["isSupport"]
    ]
    active_res = [
        l for l in ltf_levels if not l["isUserHidden"] and not l["isSupport"]
    ]

    # Scan recent 80 bars for entry markers with exact trigger rules
    start_scan = max(20, len(ltf_candles) - 80)
    for idx in range(start_scan, len(ltf_candles)):
        bar = ltf_candles[idx]
        vol_sma20 = compute_sma(volumes[: idx + 1], 20)
        vol_ok = bar["volume"] > vol_sma20

        if not vol_ok:
            continue

        # Check LONG trigger
        if bias_score >= 30:
            for l in active_sup:
                if l["startBar"] >= idx:
                    continue
                if l["isMitigated"] and l["mitigationBar"] < idx:
                    continue
                swept = bar["low"] < l["btm"] and min(bar["close"], bar["open"]) > l["btm"]
                if swept and bar["close"] > l["top"]:
                    entry_p = bar["close"]
                    stop_p = l["btm"]
                    opposing = [
                        r["basePrice"]
                        for r in active_res
                        if r["basePrice"] > entry_p and (not r["isMitigated"] or r["mitigationBar"] > idx)
                    ]
                    tp1 = min(opposing) if opposing else round(entry_p + (entry_p - stop_p) * 2.0, 4)
                    risk = max(abs(entry_p - stop_p), 1e-9)
                    rr = round(abs(tp1 - entry_p) / risk, 2)
                    signals.append(
                        {
                            "id": f"{symbol}-LONG-{bar['time']}",
                            "symbol": symbol,
                            "time": bar["time"],
                            "barIndex": idx,
                            "side": "BUY",
                            "entry": round(entry_p, 4),
                            "stop": round(stop_p, 4),
                            "tp1": round(tp1, 4),
                            "rr": rr,
                            "biasScore": bias_score,
                        }
                    )
                    break

        # Check SHORT trigger
        if bias_score <= -30:
            for l in active_res:
                if l["startBar"] >= idx:
                    continue
                if l["isMitigated"] and l["mitigationBar"] < idx:
                    continue
                swept = bar["high"] > l["top"] and max(bar["close"], bar["open"]) < l["top"]
                if swept and bar["close"] < l["btm"]:
                    entry_p = bar["close"]
                    stop_p = l["top"]
                    opposing = [
                        s["basePrice"]
                        for s in active_sup
                        if s["basePrice"] < entry_p and (not s["isMitigated"] or s["mitigationBar"] > idx)
                    ]
                    tp1 = max(opposing) if opposing else round(entry_p - (stop_p - entry_p) * 2.0, 4)
                    risk = max(abs(stop_p - entry_p), 1e-9)
                    rr = round(abs(entry_p - tp1) / risk, 2)
                    signals.append(
                        {
                            "id": f"{symbol}-SHORT-{bar['time']}",
                            "symbol": symbol,
                            "time": bar["time"],
                            "barIndex": idx,
                            "side": "SELL",
                            "entry": round(entry_p, 4),
                            "stop": round(stop_p, 4),
                            "tp1": round(tp1, 4),
                            "rr": rr,
                            "biasScore": bias_score,
                        }
                    )
                    break

    # Live checklist for current candle
    last = ltf_candles[-1]
    vol_sma = compute_sma(volumes, 20)
    volume_ok = last["volume"] > vol_sma
    bias_aligned = bias_score >= 30 or bias_score <= -30
    side = "LONG" if bias_score >= 30 else ("SHORT" if bias_score <= -30 else "NONE")

    sweep_occurred = False
    close_confirmed = False
    if side == "LONG":
        for l in active_sup:
            if l["isMitigated"]:
                continue
            if last["low"] < l["btm"] and min(last["close"], last["open"]) > l["btm"]:
                sweep_occurred = True
                if last["close"] > l["top"]:
                    close_confirmed = True
                    break
    elif side == "SHORT":
        for l in active_res:
            if l["isMitigated"]:
                continue
            if last["high"] > l["top"] and max(last["close"], last["open"]) < l["top"]:
                sweep_occurred = True
                if last["close"] < l["btm"]:
                    close_confirmed = True
                    break

    ready = bias_aligned and sweep_occurred and close_confirmed and volume_ok

    return {
        "signals": signals,
        "checklist": {
            "biasAligned": bias_aligned,
            "sweepOccurred": sweep_occurred,
            "closeConfirmed": close_confirmed,
            "volumeOk": volume_ok,
            "ready": ready,
            "side": side,
        },
    }
