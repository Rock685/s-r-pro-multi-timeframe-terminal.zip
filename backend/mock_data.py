from __future__ import annotations

import math
import time
from typing import Dict, List, Tuple, TypedDict


class Candle(TypedDict):
    time: int  # Unix timestamp in seconds
    open: float
    high: float
    low: float
    close: float
    volume: float


# (base_price, step_volatility_scale, decimal_precision)
SYMBOL_SPECS: Dict[str, Tuple[float, float, int]] = {
    # Crypto
    "BTC/USDT": (67450.0, 0.0022, 2),
    "ETH/USDT": (3420.0, 0.0026, 2),
    "SOL/USDT": (178.5, 0.0038, 2),
    # Forex Majors
    "EURUSD": (1.05200, 0.00045, 5),
    "GBPUSD": (1.26400, 0.00050, 5),
    "USDJPY": (151.450, 0.00055, 3),
    "USDCHF": (0.88400, 0.00045, 5),
    "AUDUSD": (0.65100, 0.00055, 5),
    "USDCAD": (1.39800, 0.00045, 5),
    "NZDUSD": (0.59200, 0.00060, 5),
    # Commodities (Metals)
    "XAUUSD": (2315.00, 0.0011, 2),
    "XAGUSD": (30.45, 0.0018, 2),
    # Volatility & Indices
    "US30": (43250.00, 0.0011, 2),
    "NAS100": (20450.00, 0.0014, 2),
    "SPX500": (5920.00, 0.0010, 2),
    "GER40": (19280.00, 0.0012, 2),
    "VIX": (16.40, 0.0065, 2),
    # Equities
    "AAPL": (228.40, 0.0014, 2),
    "SPY": (586.20, 0.0010, 2),
    "NVDA": (138.60, 0.0028, 2),
}

# Backwards-compatible alias mapping symbol -> (base_price, vol_scale)
SYMBOL_BASE_PRICES: Dict[str, Tuple[float, float]] = {
    sym: (spec[0], spec[1]) for sym, spec in SYMBOL_SPECS.items()
}


def get_symbol_spec(symbol: str) -> Tuple[float, float, int]:
    """Return (base_price, vol_scale, decimals) for any supported asset class."""
    if symbol in SYMBOL_SPECS:
        return SYMBOL_SPECS[symbol]
    upper = symbol.upper()
    if upper in SYMBOL_SPECS:
        return SYMBOL_SPECS[upper]
    return (100.0, 0.0025, 2)


def _get_base_volume(symbol: str) -> float:
    upper = symbol.upper()
    if "USDT" in upper:
        return 120000.0
    if upper in ("EURUSD", "GBPUSD", "USDJPY", "USDCHF", "AUDUSD", "USDCAD", "NZDUSD"):
        return 45000.0
    if upper in ("XAUUSD", "XAGUSD"):
        return 28000.0
    return 850000.0


def _get_macro_beta(symbol: str) -> float:
    upper = symbol.upper()
    if upper == "VIX":
        return -0.75
    if upper in ("USDJPY", "USDCHF", "USDCAD"):
        return -0.55
    if upper in ("BTC/USDT", "ETH/USDT", "SOL/USDT"):
        return 0.72
    if upper in ("EURUSD", "GBPUSD", "AUDUSD", "NZDUSD", "XAUUSD", "XAGUSD"):
        return 0.58
    return 0.65


TIMEFRAME_SECONDS: Dict[str, int] = {
    "1m": 60,
    "3m": 180,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "40m": 2400,
    "1H": 3600,
    "4H": 14400,
    "320m": 19200,
    "1D": 86400,
}


def parse_timeframe_seconds(tf: str) -> int:
    """Parse timeframe string (e.g. '5m', '40m', '1H', '4H', '320m', '1D') to seconds."""
    if tf in TIMEFRAME_SECONDS:
        return TIMEFRAME_SECONDS[tf]
    tf_clean = tf.strip()
    if tf_clean.endswith("m"):
        return int(tf_clean[:-1]) * 60
    if tf_clean.endswith("H") or tf_clean.endswith("h"):
        return int(tf_clean[:-1]) * 3600
    if tf_clean.endswith("D") or tf_clean.endswith("d"):
        return int(tf_clean[:-1]) * 86400
    return 300


def format_timeframe_label(seconds: int) -> str:
    """Format duration in seconds into a concise chart timeframe label."""
    if seconds % 86400 == 0:
        return f"{seconds // 86400}D"
    if seconds % 3600 == 0:
        return f"{seconds // 3600}H"
    return f"{max(1, seconds // 60)}m"


def _lcg_next(seed: int) -> int:
    """Deterministic linear congruential generator for reproducible mock bars."""
    return (1664525 * seed + 1013904223) & 0xFFFFFFFF


def _seed_from_symbol(symbol: str) -> int:
    h = 2166136261
    for ch in symbol:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def generate_ohlcv_bars(
    symbol: str = "BTC/USDT",
    timeframe_seconds: int = 300,
    count: int = 260,
    end_time: int | None = None,
) -> List[Candle]:
    """
    Generate realistic synthetic OHLCV bars featuring swing regimes,
    mean-reversion around S&R levels, liquidity sweeps, and asset-accurate decimals.
    Runs completely offline with zero external API keys.
    """
    base_price, vol_scale, decimals = get_symbol_spec(symbol)
    tf_scale = math.sqrt(timeframe_seconds / 300.0)
    step_vol = vol_scale * tf_scale

    if end_time is None:
        now = int(time.time())
        end_time = now - (now % timeframe_seconds)

    start_time = end_time - (count - 1) * timeframe_seconds
    seed = _seed_from_symbol(symbol) ^ timeframe_seconds

    candles: List[Candle] = []
    price = base_price
    macro_beta = _get_macro_beta(symbol)

    for i in range(count):
        bar_time = start_time + i * timeframe_seconds
        seed = _lcg_next(seed)
        u1 = (seed % 10000) / 10000.0
        seed = _lcg_next(seed)
        u2 = (seed % 10000) / 10000.0
        seed = _lcg_next(seed)
        u3 = (seed % 10000) / 10000.0

        # Multi-frequency timestamp-aligned macro component for cross-asset correlation
        t_idx = bar_time / max(1, timeframe_seconds)
        macro_wave = (
            math.sin(t_idx / 5.0) * 0.55
            + math.cos(t_idx / 11.0) * 0.45
            + math.sin(t_idx / 2.3) * 0.35
        )
        regime = (
            math.sin(t_idx / 14.0) * 0.35
            + math.cos(t_idx / 33.0) * 0.25
            + macro_wave * 0.85
        ) * macro_beta
        drift = regime * step_vol * price * 1.05
        shock = (u1 - 0.5) * 2.0 * step_vol * price * 0.48

        open_p = price
        close_p = max(price * 0.25, open_p + drift + shock)

        body_hi = max(open_p, close_p)
        body_lo = min(open_p, close_p)

        # Occasional liquidity sweep wick extending beyond local body
        sweep_boost = 2.4 if (i % 19 == 0 or i % 29 == 0) else 1.0
        wick_up = (0.15 + u2 * 0.85) * step_vol * price * sweep_boost
        wick_dn = (0.15 + u3 * 0.85) * step_vol * price * sweep_boost

        high_p = body_hi + wick_up
        low_p = max(body_lo * 0.5, body_lo - wick_dn)

        # Volume correlates with range expansion and sweep candles
        range_ratio = (high_p - low_p) / max(price * step_vol, 1e-9)
        base_vol = _get_base_volume(symbol)
        vol = base_vol * (0.45 + 0.55 * range_ratio) * (1.35 if sweep_boost > 1.0 else 1.0)

        candles.append(
            Candle(
                time=start_time + i * timeframe_seconds,
                open=round(open_p, decimals),
                high=round(high_p, decimals),
                low=round(low_p, decimals),
                close=round(close_p, decimals),
                volume=round(vol, 2),
            )
        )
        price = close_p

    return candles


def resample_candles(ltf_candles: List[Candle], multiplier: int) -> List[Candle]:
    """
    Aggregate LTF candles into higher timeframe bars using exact multiplier buckets.
    Guarantees HTF, Bias, and LTF share aligned timestamps for synchronized crosshair/zoom.
    """
    if multiplier <= 1 or not ltf_candles:
        return list(ltf_candles)

    tf_step = (
        ltf_candles[1]["time"] - ltf_candles[0]["time"]
        if len(ltf_candles) > 1
        else 300
    )
    bucket_sec = tf_step * multiplier
    buckets: Dict[int, List[Candle]] = {}

    for c in ltf_candles:
        b_time = c["time"] - (c["time"] % bucket_sec)
        buckets.setdefault(b_time, []).append(c)

    result: List[Candle] = []
    for b_time in sorted(buckets.keys()):
        group = buckets[b_time]
        result.append(
            Candle(
                time=b_time,
                open=group[0]["open"],
                high=max(g["high"] for g in group),
                low=min(g["low"] for g in group),
                close=group[-1]["close"],
                volume=round(sum(g["volume"] for g in group), 2),
            )
        )
    return result


def generate_synchronized_mtf_data(
    symbol: str = "BTC/USDT",
    base_ltf_tf: str = "5m",
    bias_multiplier: int = 8,
    htf_multiplier: int = 8,
    bars_per_pane: int = 260,
    end_time: int | None = None,
) -> Dict[str, List[Candle]]:
    """
    Generate synchronized LTF, Bias, and HTF candles where:
    - Bias TF = bias_multiplier * LTF
    - HTF = htf_multiplier * Bias TF
    Produces enough history so HTF also has `bars_per_pane` bars, while returning
    aligned slices for smooth 3-pane rendering and crosshair synchronization.
    """
    _, _, decimals = get_symbol_spec(symbol)
    ltf_sec = parse_timeframe_seconds(base_ltf_tf)
    bias_sec = ltf_sec * max(1, bias_multiplier)
    htf_sec = bias_sec * max(1, htf_multiplier)

    if end_time is None:
        now = int(time.time())
        end_time = now - (now % ltf_sec)

    htf_bars = generate_ohlcv_bars(symbol, htf_sec, bars_per_pane, end_time=end_time - (end_time % htf_sec))
    bias_bars = generate_ohlcv_bars(symbol, bias_sec, bars_per_pane, end_time=end_time - (end_time % bias_sec))
    ltf_bars = generate_ohlcv_bars(symbol, ltf_sec, bars_per_pane, end_time=end_time)

    # Align latest Bias and HTF closing prices smoothly to LTF latest price
    if ltf_bars and bias_bars and htf_bars:
        ltf_last = ltf_bars[-1]["close"]
        bias_scale = ltf_last / max(bias_bars[-1]["close"], 1e-9)
        htf_scale = ltf_last / max(htf_bars[-1]["close"], 1e-9)
        for b in bias_bars:
            b["open"] = round(b["open"] * bias_scale, decimals)
            b["high"] = round(b["high"] * bias_scale, decimals)
            b["low"] = round(b["low"] * bias_scale, decimals)
            b["close"] = round(b["close"] * bias_scale, decimals)
        for h in htf_bars:
            h["open"] = round(h["open"] * htf_scale, decimals)
            h["high"] = round(h["high"] * htf_scale, decimals)
            h["low"] = round(h["low"] * htf_scale, decimals)
            h["close"] = round(h["close"] * htf_scale, decimals)

    return {
        "htf": htf_bars,
        "bias": bias_bars,
        "ltf": ltf_bars,
    }


def append_live_tick(
    mtf: Dict[str, List[Candle]],
    symbol: str,
    ltf_seconds: int,
    bias_seconds: int,
    htf_seconds: int,
    tick_step: int,
) -> Dict[str, List[Candle]]:
    """Advance live simulation by one LTF tick and update Bias/HTF current candles."""
    ltf = mtf["ltf"]
    bias = mtf["bias"]
    htf = mtf["htf"]
    if not ltf:
        return mtf

    last = ltf[-1]
    _, vol_scale, decimals = get_symbol_spec(symbol)
    wave = math.sin(tick_step * 0.7) * 0.45 + math.cos(tick_step * 0.31) * 0.35
    delta = last["close"] * vol_scale * 0.55 * wave
    new_close = round(max(last["close"] * 0.5, last["close"] + delta), decimals)
    new_time = last["time"] + ltf_seconds
    wick = abs(delta) * 0.75 + last["close"] * vol_scale * 0.25

    base_vol = _get_base_volume(symbol)
    tick_vol = round(
        base_vol
        * (
            0.55
            + 0.9 * abs(math.sin(tick_step * 0.85))
            + 0.35 * abs(math.cos(tick_step * 0.43))
        ),
        2,
    )

    new_ltf_bar = Candle(
        time=new_time,
        open=last["close"],
        high=round(max(last["close"], new_close) + wick, decimals),
        low=round(min(last["close"], new_close) - wick, decimals),
        close=new_close,
        volume=tick_vol,
    )
    ltf.append(new_ltf_bar)
    if len(ltf) > 320:
        ltf.pop(0)

    def _update_tf_bar(series: List[Candle], tf_sec: int) -> None:
        bucket_t = new_time - (new_time % tf_sec)
        if series and series[-1]["time"] == bucket_t:
            cur = series[-1]
            cur["high"] = max(cur["high"], new_ltf_bar["high"])
            cur["low"] = min(cur["low"], new_ltf_bar["low"])
            cur["close"] = new_ltf_bar["close"]
            cur["volume"] = round(cur["volume"] + new_ltf_bar["volume"], 2)
        else:
            series.append(
                Candle(
                    time=bucket_t,
                    open=new_ltf_bar["open"],
                    high=new_ltf_bar["high"],
                    low=new_ltf_bar["low"],
                    close=new_ltf_bar["close"],
                    volume=new_ltf_bar["volume"],
                )
            )
            if len(series) > 320:
                series.pop(0)

    _update_tf_bar(bias, bias_seconds)
    _update_tf_bar(htf, htf_seconds)
    return mtf
