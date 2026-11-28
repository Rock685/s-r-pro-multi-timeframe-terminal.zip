from __future__ import annotations

import pytest

from backend.bias_entry import compute_bias_score, evaluate_entry_signals
from backend.config_loader import AppConfig
from backend.mock_data import Candle
from backend.sr_engine import (
    OVERLAP_HIDE_OLD,
    OVERLAP_HIDE_YOUNG,
    OVERLAP_MERGE,
    OVERLAP_NONE,
    Level,
    format_val,
    handle_structure,
    reset_donchian_state,
    run_sr_engine,
    step_donchian,
)


def _bar(t: int, o: float, h: float, l: float, c: float, v: float = 1000.0) -> Candle:
    return Candle(time=t, open=o, high=h, low=l, close=c, volume=v)


def test_donchian_alternation_state_machine():
    """Verify module-level donchOs alternates 1 -> -1 -> 1 and emits exact extrema."""
    import backend.sr_engine as sr

    reset_donchian_state()
    assert sr.donchOs == 0
    assert sr.donchVal is None

    # First breakout upward: donchHighest rises from 100 -> 105
    ph, phb, pl, plb = step_donchian(0, 105.0, 99.0, 105.0, 100.0, 98.0, 98.0)
    assert sr.donchOs == 1
    assert sr.donchVal == 105.0
    assert sr.donchValLoc == 0
    assert ph is None and pl is None  # Initial transition has no prior extremum

    # Continue higher in os=1
    ph, phb, pl, plb = step_donchian(1, 112.0, 103.0, 112.0, 105.0, 98.0, 98.0)
    assert sr.donchOs == 1
    assert sr.donchVal == 112.0
    assert sr.donchValLoc == 1

    # Flip to -1 when donchLowest drops below previous
    ph, phb, pl, plb = step_donchian(2, 108.0, 95.0, 112.0, 112.0, 95.0, 98.0)
    assert sr.donchOs == -1
    assert ph == 112.0
    assert phb == 1
    assert pl is None
    assert sr.donchVal == 95.0
    assert sr.donchValLoc == 2

    # Continue lower in os=-1
    step_donchian(3, 101.0, 91.0, 112.0, 112.0, 91.0, 95.0)
    assert sr.donchVal == 91.0
    assert sr.donchValLoc == 3

    # Flip back to +1 when donchHighest rises
    ph, phb, pl, plb = step_donchian(4, 115.0, 96.0, 115.0, 112.0, 91.0, 91.0)
    assert sr.donchOs == 1
    assert pl == 91.0
    assert plb == 3
    assert ph is None
    assert sr.donchVal == 115.0
    assert sr.donchValLoc == 4


def test_overlap_modes():
    """Verify all 4 overlap modes: None, Merge, Hide Oldest, Hide Youngest."""
    # 1. None -> always adds even when overlapping
    arr_none: list[Level] = []
    assert handle_structure(arr_none, 105.0, 100.0, 102.0, 1, 1000, True, OVERLAP_NONE)
    assert handle_structure(arr_none, 106.0, 101.0, 103.0, 2, 2000, True, OVERLAP_NONE)
    assert len(arr_none) == 2

    # 2. Merge Overlapping -> expands existing bounds, does not add new
    arr_merge: list[Level] = []
    assert handle_structure(arr_merge, 105.0, 100.0, 102.0, 1, 1000, True, OVERLAP_MERGE)
    added = handle_structure(arr_merge, 108.0, 98.0, 103.0, 2, 2000, True, OVERLAP_MERGE)
    assert not added
    assert len(arr_merge) == 1
    assert arr_merge[0].top == 108.0
    assert arr_merge[0].btm == 98.0

    # 3. Hide Overlapping (Oldest Precedence) -> rejects new overlapping level
    arr_old: list[Level] = []
    assert handle_structure(arr_old, 105.0, 100.0, 102.0, 1, 1000, True, OVERLAP_HIDE_OLD)
    assert not handle_structure(arr_old, 106.0, 102.0, 104.0, 2, 2000, True, OVERLAP_HIDE_OLD)
    assert len(arr_old) == 1

    # 4. Hide Overlapping (Youngest Precedence) -> marks old hidden and adds new
    arr_young: list[Level] = []
    assert handle_structure(arr_young, 105.0, 100.0, 102.0, 1, 1000, True, OVERLAP_HIDE_YOUNG)
    assert handle_structure(arr_young, 106.0, 102.0, 104.0, 2, 2000, True, OVERLAP_HIDE_YOUNG)
    assert len(arr_young) == 2
    assert arr_young[0].basePrice == 104.0
    assert arr_young[0].isUserHidden is False
    assert arr_young[1].basePrice == 102.0
    assert arr_young[1].isUserHidden is True


def test_mitigation_support_and_resistance():
    """Verify support mitigates on close < btm and resistance mitigates on close > top."""
    cfg = AppConfig()
    cfg.detection.method = "Pivots"
    cfg.detection.sensitivity = 1.0
    cfg.sizing.atrMult = 0.2
    cfg.sizing.securityMult = 0.0

    # Create a clear pivot low at bar 1 (low=90) and pivot high at bar 4 (high=120)
    candles = [
        _bar(100, 100, 104, 98, 102),
        _bar(200, 102, 103, 90, 99),   # pivot low = 90
        _bar(300, 99, 108, 97, 106),   # confirms pivot low at bar 2
        _bar(400, 106, 114, 105, 112),
        _bar(500, 112, 120, 110, 118), # pivot high = 120
        _bar(600, 118, 119, 111, 113), # confirms pivot high at bar 5
        _bar(700, 113, 114, 82, 84),   # close < support.btm -> mitigates support
        _bar(800, 84, 126, 83, 125),   # close > resistance.top -> mitigates resistance
    ]

    res = run_sr_engine(candles, cfg)
    sup = next(l for l in res["levels"] if l["isSupport"] and l["basePrice"] == 90)
    res_lvl = next(l for l in res["levels"] if not l["isSupport"] and l["basePrice"] == 120)

    assert sup["isMitigated"] is True
    assert sup["mitigationBar"] == 6

    assert res_lvl["isMitigated"] is True
    assert res_lvl["mitigationBar"] == 7


def test_sweep_and_entry_detection_both_directions():
    """Verify entries and sweeps increment for both support and resistance zones."""
    cfg = AppConfig()
    cfg.detection.method = "Pivots"
    cfg.detection.sensitivity = 1.0
    cfg.sizing.atrMult = 0.5
    cfg.sizing.securityMult = 0.0

    candles = [
        _bar(100, 100, 102, 98, 100, 500),
        _bar(200, 100, 101, 90, 98, 500),   # pivot low = 90
        _bar(300, 98, 104, 96, 103, 500),   # confirms pivot low at bar 2
        # Support sweep: low < 90 (btm), min(open, close) > 90
        _bar(400, 95, 97, 88, 96, 1200),
        _bar(500, 96, 115, 95, 114, 500),
        _bar(600, 114, 125, 112, 122, 500), # pivot high = 125
        _bar(700, 122, 123, 115, 116, 500), # confirms pivot high at bar 6
        # Resistance sweep: high > 125 (top), max(open, close) < 125
        _bar(800, 120, 128, 118, 121, 1400),
    ]

    res = run_sr_engine(candles, cfg)
    sup = [l for l in res["levels"] if l["isSupport"]][0]
    res_lvl = [l for l in res["levels"] if not l["isSupport"]][0]

    assert sup["sweeps"] >= 1
    assert sup["entries"] >= 1
    assert res_lvl["sweeps"] >= 1
    assert res_lvl["entries"] >= 1


def test_bias_score_computation():
    """Verify deterministic Bias score (-100..+100) clamps and sums all 4 components."""
    # Bullish HTF: rising closes > EMA50, HH&HL, LTF near HTF support, recent LTF support sweep
    htf_candles = [
        _bar(i * 3600, 100 + i, 102 + i, 99 + i, 101 + i, 1000)
        for i in range(60)
    ]
    htf_levels = [
        {
            "top": 161.0,
            "btm": 158.0,
            "basePrice": 159.0,
            "isSupport": True,
            "isMitigated": False,
            "isUserHidden": False,
        }
    ]
    ltf_candles = [
        _bar(1000, 159.5, 160.5, 159.0, 160.0, 1000),
        _bar(1300, 159.2, 161.5, 156.5, 161.2, 1800), # sweeps < 158.0 and closes above
    ]
    ltf_levels = [
        {
            "top": 160.0,
            "btm": 158.0,
            "basePrice": 159.0,
            "isSupport": True,
            "isMitigated": False,
            "isUserHidden": False,
        }
    ]

    bias = compute_bias_score(
        htf_candles=htf_candles,
        htf_levels=htf_levels,
        htf_atr=4.0,
        htf_last_swing="HH_HL",
        ltf_candles=ltf_candles,
        ltf_levels=ltf_levels,
    )
    assert bias["score"] == 100
    assert bias["direction"] == "BULLISH"
    assert bias["color"] == "#089981"


def test_long_and_short_entry_triggers():
    """Verify LONG and SHORT confirmation triggers require bias, sweep, close beyond zone, and vol > SMA(20)."""
    base_candles = [
        _bar(i * 300, 100.0, 101.0, 99.0, 100.0, 1000.0) for i in range(25)
    ]

    # LONG trigger bar: sweep below btm=98, close > top=102, volume=2500 > SMA20(1000)
    long_candles = list(base_candles) + [
        _bar(25 * 300, 99.5, 103.5, 96.5, 103.0, 2500.0)
    ]
    sup_levels = [
        {
            "top": 102.0,
            "btm": 98.0,
            "basePrice": 100.0,
            "startBar": 5,
            "mitigationBar": 0,
            "isSupport": True,
            "isMitigated": False,
            "isUserHidden": False,
        },
        {
            "top": 112.0,
            "btm": 110.0,
            "basePrice": 111.0,
            "startBar": 5,
            "mitigationBar": 0,
            "isSupport": False,
            "isMitigated": False,
            "isUserHidden": False,
        },
    ]
    long_res = evaluate_entry_signals(long_candles, sup_levels, bias_score=50, symbol="BTC/USDT")
    assert len(long_res["signals"]) == 1
    assert long_res["signals"][0]["side"] == "BUY"
    assert long_res["signals"][0]["stop"] == 98.0
    assert long_res["signals"][0]["tp1"] == 111.0
    assert long_res["checklist"]["ready"] is True

    # SHORT trigger bar: sweep above top=102, close < btm=98, volume=2500 > SMA20(1000)
    short_candles = list(base_candles) + [
        _bar(25 * 300, 100.5, 104.0, 96.8, 97.0, 2500.0)
    ]
    res_levels = [
        {
            "top": 102.0,
            "btm": 98.0,
            "basePrice": 100.0,
            "startBar": 5,
            "mitigationBar": 0,
            "isSupport": False,
            "isMitigated": False,
            "isUserHidden": False,
        },
        {
            "top": 90.0,
            "btm": 88.0,
            "basePrice": 89.0,
            "startBar": 5,
            "mitigationBar": 0,
            "isSupport": True,
            "isMitigated": False,
            "isUserHidden": False,
        },
    ]
    short_res = evaluate_entry_signals(short_candles, res_levels, bias_score=-50, symbol="BTC/USDT")
    assert len(short_res["signals"]) == 1
    assert short_res["signals"][0]["side"] == "SELL"
    assert short_res["signals"][0]["stop"] == 102.0
    assert short_res["signals"][0]["tp1"] == 89.0
    assert short_res["checklist"]["ready"] is True


def test_format_val_edge_cases():
    """Verify formatVolume edge cases: 0, <1K, K, M, B, and non-finite inputs."""
    assert format_val(0.0) == "0"
    assert format_val(42.34) == "42.3"
    assert format_val(999.0) == "999"
    assert format_val(1000.0) == "1K"
    assert format_val(1550.0) == "1.6K"
    assert format_val(1_000_000.0) == "1M"
    assert format_val(2_450_000.0) == "2.5M"
    assert format_val(1_000_000_000.0) == "1B"
    assert format_val(3_240_000_000.0) == "3.2B"
    assert format_val(float("nan")) == "0"
    assert format_val(float("inf")) == "0"
