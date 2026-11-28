from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Literal, Optional, Tuple

from .config_loader import AppConfig
from .mock_data import Candle

# ---------------------------------------------------------------------------
# Constants (exact Pine Script values)
# ---------------------------------------------------------------------------
BULL_COLOR = "#089981"
BEAR_COLOR = "#f23645"
NONE_COLOR = "#00000000"

DATA = "#DBDBDB"
HEADERS = "#808080"
BACKGROUND = "#161616"
BORDERS = "#2E2E2E"

METHOD_PIVOTS = "Pivots"
METHOD_DONCHIAN = "Donchian"
METHOD_CSID = "CSID"
METHOD_ZIGZAG = "ZigZag"

OVERLAP_NONE = "None"
OVERLAP_MERGE = "Merge Overlapping"
OVERLAP_HIDE_OLD = "Hide Overlapping (Oldest Precedence)"
OVERLAP_HIDE_YOUNG = "Hide Overlapping (Youngest Precedence)"


@dataclass
class Level:
    """Exact port of Pine Script `type level`."""

    top: float
    btm: float
    basePrice: float
    startBar: int
    startTime: int
    mitigationBar: int
    mitigationTime: int
    isSupport: bool
    isMitigated: bool
    isUserHidden: bool
    entries: int
    strength: int
    sweeps: int
    tradedVolume: float
    lineId: Any = None
    boxId: Any = None
    extLineId: Any = None
    extBoxId: Any = None
    statsLabel: Any = None


@dataclass
class MarkerEvent:
    time: int
    barIndex: int
    price: float
    kind: Literal["pivot_high", "pivot_low", "sweep_sup", "sweep_res", "break_sup", "break_res"]
    text: str
    color: str
    position: Literal["aboveBar", "belowBar"]


@dataclass
class DashboardStats:
    supActive: int
    supTotal: int
    resActive: int
    resTotal: int
    activeTotal: int
    grandTotal: int
    supMitigatedPct: float
    resMitigatedPct: float
    totalMitigatedPct: float
    supAvgDuration: int
    resAvgDuration: int
    totalAvgDuration: int
    supAvgVolume: str
    resAvgVolume: str
    totalAvgVolume: str
    supSweeps: int
    resSweeps: int
    totalSweeps: int


@dataclass
class DonchianState:
    donchOs: int = 0
    donchVal: Optional[float] = None
    donchValLoc: Optional[int] = None


# Module-level Donchian state (matching Pine `var int donchOs`, `var float donchVal`, `var int donchValLoc`)
donchOs: int = 0
donchVal: Optional[float] = None
donchValLoc: Optional[int] = None


def reset_donchian_state() -> None:
    """Reset module-level Donchian state before processing a new series."""
    global donchOs, donchVal, donchValLoc
    donchOs = 0
    donchVal = None
    donchValLoc = None


def step_donchian(
    bar_index: int,
    high: float,
    low: float,
    donch_highest: Optional[float],
    prev_donch_highest: Optional[float],
    donch_lowest: Optional[float],
    prev_donch_lowest: Optional[float],
    state: Optional[DonchianState] = None,
) -> Tuple[Optional[float], Optional[int], Optional[float], Optional[int]]:
    """
    Execute one bar of the Pine Donchian alternating state machine.
    Uses module-level `donchOs`, `donchVal`, `donchValLoc` when `state` is None.
    Returns (ph, phBar, pl, plBar).
    """
    global donchOs, donchVal, donchValLoc

    cur_os = state.donchOs if state is not None else donchOs
    cur_val = state.donchVal if state is not None else donchVal
    cur_loc = state.donchValLoc if state is not None else donchValLoc

    prev_os = cur_os
    if (
        donch_highest is not None
        and prev_donch_highest is not None
        and donch_highest > prev_donch_highest
    ):
        cur_os = 1
    elif (
        donch_lowest is not None
        and prev_donch_lowest is not None
        and donch_lowest < prev_donch_lowest
    ):
        cur_os = -1

    ph: Optional[float] = None
    ph_bar: Optional[int] = None
    pl: Optional[float] = None
    pl_bar: Optional[int] = None

    if cur_os != prev_os:
        if cur_os == 1:
            if cur_val is not None and cur_loc is not None:
                pl = cur_val
                pl_bar = cur_loc
            cur_val = high
            cur_loc = bar_index
        else:
            if cur_val is not None and cur_loc is not None:
                ph = cur_val
                ph_bar = cur_loc
            cur_val = low
            cur_loc = bar_index
    else:
        if cur_os == 1:
            cmp_val = cur_val if cur_val is not None else -1.0e10
            if high >= cmp_val:
                cur_val = high
                cur_loc = bar_index
        elif cur_os == -1:
            cmp_val = cur_val if cur_val is not None else 1.0e10
            if low <= cmp_val:
                cur_val = low
                cur_loc = bar_index

    if state is not None:
        state.donchOs = cur_os
        state.donchVal = cur_val
        state.donchValLoc = cur_loc
    else:
        donchOs = cur_os
        donchVal = cur_val
        donchValLoc = cur_loc

    return ph, ph_bar, pl, pl_bar


def format_val(val: float) -> str:
    """
    Exact port of Pine Script `format_val(float val)`:
    >= 1e9 -> B, >= 1e6 -> M, >= 1e3 -> K, else #.#.
    """
    if not math.isfinite(val):
        return "0"

    def _fmt_num(num: float) -> str:
        rounded = round(num, 1)
        if abs(rounded) < 1e-9:
            return "0"
        s = f"{rounded:.1f}"
        return s[:-2] if s.endswith(".0") else s

    if val >= 1_000_000_000:
        return f"{_fmt_num(val / 1_000_000_000)}B"
    if val >= 1_000_000:
        return f"{_fmt_num(val / 1_000_000)}M"
    if val >= 1_000:
        return f"{_fmt_num(val / 1_000)}K"
    return _fmt_num(val)


def compute_atr_series(candles: List[Candle], period: int) -> List[float]:
    """
    Compute Pine-compatible ta.atr(period) using Wilder RMA with fallback
    `cumRange / (bar_index + 1)` whenever globalAtr is NaN.
    """
    n = len(candles)
    if n == 0:
        return []

    tr_vals: List[float] = []
    cum_range = 0.0
    fallback_vals: List[float] = []

    for i, c in enumerate(candles):
        hl = abs(c["high"] - c["low"])
        cum_range += hl
        fallback_vals.append(cum_range / (i + 1))
        if i == 0:
            tr_vals.append(hl)
        else:
            prev_c = candles[i - 1]["close"]
            tr = max(
                c["high"] - c["low"],
                abs(c["high"] - prev_c),
                abs(c["low"] - prev_c),
            )
            tr_vals.append(tr)

    atr_out: List[float] = [0.0] * n
    p = max(1, int(period))
    rma: Optional[float] = None
    alpha = 1.0 / p

    for i in range(n):
        if i + 1 < p:
            atr_out[i] = fallback_vals[i]
        elif i + 1 == p:
            rma = sum(tr_vals[:p]) / p
            atr_out[i] = rma
        else:
            assert rma is not None
            rma = alpha * tr_vals[i] + (1.0 - alpha) * rma
            atr_out[i] = rma

    return atr_out


def handle_structure(
    levels_array: List[Level],
    top: float,
    btm: float,
    base: float,
    start: int,
    start_time: int,
    is_sup: bool,
    overlap_mode: str,
) -> bool:
    """
    Faithful port of Pine `handle_structure`.
    Iterates newest -> oldest across unmitigated, same-direction, non-hidden levels.
    Overlap test: max(btm, l.btm) < min(top, l.top).
    """
    should_add = True
    # Iterate newest -> oldest (index 0 is newest because unshift/insert(0) is used)
    for l in levels_array:
        if not l.isMitigated and not l.isUserHidden and l.isSupport == is_sup:
            overlaps = max(btm, l.btm) < min(top, l.top)
            if overlaps:
                if overlap_mode == OVERLAP_HIDE_OLD:
                    should_add = False
                    break
                elif overlap_mode == OVERLAP_HIDE_YOUNG:
                    l.isUserHidden = True
                elif overlap_mode == OVERLAP_MERGE:
                    l.top = max(l.top, top)
                    l.btm = min(l.btm, btm)
                    should_add = False
                    break

    if should_add:
        new_l = Level(
            top=top,
            btm=btm,
            basePrice=base,
            startBar=start,
            startTime=start_time,
            mitigationBar=0,
            mitigationTime=0,
            isSupport=is_sup,
            isMitigated=False,
            isUserHidden=False,
            entries=0,
            strength=0,
            sweeps=0,
            tradedVolume=0.0,
        )
        levels_array.insert(0, new_l)
        return True
    return False


def run_sr_engine(candles: List[Candle], config: AppConfig) -> Dict[str, Any]:
    """
    Run the complete Support & Resistance Pro Toolkit bar-by-bar simulation
    over `candles` using `config`. Returns rendered levels, all tracked levels,
    swing/sweep/break markers, dashboard stats, and latest ATR.
    """
    if not candles:
        return {
            "levels": [],
            "visibleLevels": [],
            "markers": [],
            "dashboard": asdict(
                DashboardStats(0, 0, 0, 0, 0, 0, 0.0, 0.0, 0.0, 0, 0, 0, "0", "0", "0", 0, 0, 0)
            ),
            "currentAtr": 0.0,
            "lastSwingType": "NEUTRAL",
        }

    method = config.detection.method
    sensitivity = config.detection.sensitivity
    sens_int = max(1, int(sensitivity))

    atr_series = compute_atr_series(candles, config.sizing.atrPeriod)
    n = len(candles)

    levels_array: List[Level] = []
    markers: List[MarkerEvent] = []

    # Stats tracking (exact Pine vars)
    total_sup_count = 0
    total_res_count = 0
    sup_mitigated = 0
    res_mitigated = 0
    sup_duration = 0
    res_duration = 0
    sup_sweeps_count = 0
    res_sweeps_count = 0
    sup_cum_volume = 0.0
    res_cum_volume = 0.0

    # Detection state
    reset_donchian_state()
    donch_state = DonchianState()
    prev_donch_highest: Optional[float] = None
    prev_donch_lowest: Optional[float] = None

    bull_count = 0
    bear_count = 0

    zz_high: Optional[float] = None
    zz_low: Optional[float] = None
    zz_high_bar = 0
    zz_low_bar = 0
    zz_dir = 0

    cum_volume = 0.0
    swing_highs: List[float] = []
    swing_lows: List[float] = []

    sup_color = config.visuals.supColor
    res_color = config.visuals.resColor
    display_style = config.sizing.displayStyle

    active_sup_count = 0
    active_res_count = 0
    active_total = 0

    for bar_index in range(n):
        c = candles[bar_index]
        high = c["high"]
        low = c["low"]
        open_p = c["open"]
        close = c["close"]
        volume = c["volume"]
        bar_time = c["time"]
        current_atr = atr_series[bar_index]

        cum_volume += volume
        avg_volume = cum_volume / (bar_index + 1)

        ph: Optional[float] = None
        pl: Optional[float] = None
        ph_bar: Optional[int] = None
        pl_bar: Optional[int] = None

        # Precompute Donchian/CSID highest & lowest over sensInt
        if bar_index >= sens_int - 1:
            win = candles[bar_index - sens_int + 1 : bar_index + 1]
            donch_highest = max(x["high"] for x in win)
            donch_lowest = min(x["low"] for x in win)
            # Offset <= 0 from current bar (matching ta.highestbars / ta.lowestbars)
            max_idx = max(range(len(win)), key=lambda idx: win[idx]["high"])
            min_idx = min(range(len(win)), key=lambda idx: win[idx]["low"])
            csid_hbars = max_idx - (len(win) - 1)
            csid_lbars = min_idx - (len(win) - 1)
        else:
            donch_highest = None
            donch_lowest = None
            win = candles[: bar_index + 1]
            max_idx = max(range(len(win)), key=lambda idx: win[idx]["high"])
            min_idx = min(range(len(win)), key=lambda idx: win[idx]["low"])
            csid_hbars = max_idx - (len(win) - 1)
            csid_lbars = min_idx - (len(win) - 1)

        # Method 1: Pivots
        if method == METHOD_PIVOTS:
            if bar_index >= 2 * sens_int:
                center = bar_index - sens_int
                c_high = candles[center]["high"]
                c_low = candles[center]["low"]
                left_slice = candles[center - sens_int : center]
                right_slice = candles[center + 1 : center + sens_int + 1]
                if all(c_high >= x["high"] for x in left_slice) and all(
                    c_high > x["high"] for x in right_slice
                ):
                    ph = c_high
                    ph_bar = center
                if all(c_low <= x["low"] for x in left_slice) and all(
                    c_low < x["low"] for x in right_slice
                ):
                    pl = c_low
                    pl_bar = center

        # Method 2: Donchian (Alternating)
        elif method == METHOD_DONCHIAN:
            ph, ph_bar, pl, pl_bar = step_donchian(
                bar_index=bar_index,
                high=high,
                low=low,
                donch_highest=donch_highest,
                prev_donch_highest=prev_donch_highest,
                donch_lowest=donch_lowest,
                prev_donch_lowest=prev_donch_lowest,
                state=donch_state,
            )

        # Method 3: CSID
        elif method == METHOD_CSID:
            bull_count = bull_count + 1 if close > open_p else 0
            bear_count = bear_count + 1 if close < open_p else 0
            if bull_count == sens_int and donch_highest is not None:
                ph = donch_highest
                ph_bar = bar_index + csid_hbars
            if bear_count == sens_int and donch_lowest is not None:
                pl = donch_lowest
                pl_bar = bar_index + csid_lbars

        # Method 4: ZigZag
        elif method == METHOD_ZIGZAG:
            dev = (close * sensitivity) / 100.0
            if zz_dir == 0:
                zz_high = high
                zz_low = low
                zz_high_bar = bar_index
                zz_low_bar = bar_index
                zz_dir = 1 if close > open_p else -1
            elif zz_dir == 1:
                assert zz_high is not None
                if high > zz_high:
                    zz_high = high
                    zz_high_bar = bar_index
                elif low < zz_high - dev:
                    ph = zz_high
                    ph_bar = zz_high_bar
                    zz_low = low
                    zz_low_bar = bar_index
                    zz_dir = -1
            else:
                assert zz_low is not None
                if low < zz_low:
                    zz_low = low
                    zz_low_bar = bar_index
                elif high > zz_low + dev:
                    pl = zz_low
                    pl_bar = zz_low_bar
                    zz_high = high
                    zz_high_bar = bar_index
                    zz_dir = 1

        prev_donch_highest = donch_highest
        prev_donch_lowest = donch_lowest

        # Highlight Swings
        if ph is not None and ph_bar is not None:
            swing_highs.append(ph)
            ph_time = candles[ph_bar]["time"]
            markers.append(
                MarkerEvent(
                    time=ph_time,
                    barIndex=ph_bar,
                    price=ph,
                    kind="pivot_high",
                    text="▼",
                    color=res_color,
                    position="aboveBar",
                )
            )
            if handle_structure(
                levels_array=levels_array,
                top=ph + current_atr * config.sizing.securityMult,
                btm=ph - current_atr * config.sizing.atrMult,
                base=ph,
                start=ph_bar,
                start_time=ph_time,
                is_sup=False,
                overlap_mode=config.filtering.overlapMode,
            ):
                total_res_count += 1

        if pl is not None and pl_bar is not None:
            swing_lows.append(pl)
            pl_time = candles[pl_bar]["time"]
            markers.append(
                MarkerEvent(
                    time=pl_time,
                    barIndex=pl_bar,
                    price=pl,
                    kind="pivot_low",
                    text="▲",
                    color=sup_color,
                    position="belowBar",
                )
            )
            if handle_structure(
                levels_array=levels_array,
                top=pl + current_atr * config.sizing.atrMult,
                btm=pl - current_atr * config.sizing.securityMult,
                base=pl,
                start=pl_bar,
                start_time=pl_time,
                is_sup=True,
                overlap_mode=config.filtering.overlapMode,
            ):
                total_sup_count += 1

        # Cap array at 100 levels (exact Pine behavior)
        if len(levels_array) > 100:
            levels_array.pop()

        # Reset per-bar active counts (matching Pine)
        active_sup_count = 0
        active_res_count = 0
        active_total = 0

        for l in levels_array:
            if not l.isMitigated:
                if l.isSupport:
                    if close < l.btm:
                        l.isMitigated = True
                        l.mitigationBar = bar_index
                        l.mitigationTime = bar_time
                        sup_mitigated += 1
                        sup_duration += l.mitigationBar - l.startBar
                        sup_cum_volume += l.tradedVolume
                        if config.visuals.breakHighlight:
                            markers.append(
                                MarkerEvent(
                                    time=bar_time,
                                    barIndex=bar_index,
                                    price=low,
                                    kind="break_sup",
                                    text="✖",
                                    color=sup_color,
                                    position="belowBar",
                                )
                            )
                else:
                    if close > l.top:
                        l.isMitigated = True
                        l.mitigationBar = bar_index
                        l.mitigationTime = bar_time
                        res_mitigated += 1
                        res_duration += l.mitigationBar - l.startBar
                        res_cum_volume += l.tradedVolume
                        if config.visuals.breakHighlight:
                            markers.append(
                                MarkerEvent(
                                    time=bar_time,
                                    barIndex=bar_index,
                                    price=high,
                                    kind="break_res",
                                    text="✖",
                                    color=res_color,
                                    position="aboveBar",
                                )
                            )

                if not l.isMitigated:
                    if high >= l.btm and low <= l.top:
                        l.tradedVolume += volume
                    if l.isSupport:
                        if low <= l.top and close >= l.btm:
                            l.entries += 1
                        if low < l.btm and min(close, open_p) > l.btm:
                            l.sweeps += 1
                            sup_sweeps_count += 1
                            if config.visuals.sweepHighlight:
                                markers.append(
                                    MarkerEvent(
                                        time=bar_time,
                                        barIndex=bar_index,
                                        price=low,
                                        kind="sweep_sup",
                                        text="●",
                                        color=sup_color,
                                        position="belowBar",
                                    )
                                )
                    else:
                        if high >= l.btm and close <= l.top:
                            l.entries += 1
                        if high > l.top and max(close, open_p) < l.top:
                            l.sweeps += 1
                            res_sweeps_count += 1
                            if config.visuals.sweepHighlight:
                                markers.append(
                                    MarkerEvent(
                                        time=bar_time,
                                        barIndex=bar_index,
                                        price=high,
                                        kind="sweep_res",
                                        text="●",
                                        color=res_color,
                                        position="aboveBar",
                                    )
                                )

                    # Strength formula: entries + 2 * sweeps + round(tradedVolume / max(avgVolume, 1e-9))
                    l.strength = int(
                        round(l.entries + 2 * l.sweeps + (l.tradedVolume / max(avg_volume, 1e-9)))
                    )

            cur_d = (
                l.mitigationBar - l.startBar
                if l.isMitigated
                else bar_index - l.startBar
            )
            meets = (
                l.entries >= config.minimumRequirements.minEntries
                and l.strength >= config.minimumRequirements.minStrength
                and l.sweeps >= config.minimumRequirements.minSweeps
                and l.tradedVolume >= config.minimumRequirements.minVolume
                and cur_d >= config.minimumRequirements.minDuration
                and not l.isUserHidden
            )

            show = False
            if meets:
                if not l.isMitigated and active_total < config.filtering.maxLevels:
                    show = True
                    active_total += 1
                    if l.isSupport:
                        active_sup_count += 1
                    else:
                        active_res_count += 1
                elif l.isMitigated and config.filtering.showBrokenSR:
                    show = True

            if show:
                end_t = l.mitigationTime if l.isMitigated else bar_time
                c_col = sup_color if l.isSupport else res_color
                l.lineId = {
                    "startTime": l.startTime,
                    "endTime": end_t,
                    "price": l.basePrice,
                    "color": c_col,
                }
                if display_style == "Zones":
                    l.boxId = {
                        "startTime": l.startTime,
                        "endTime": end_t,
                        "top": l.top,
                        "btm": l.btm,
                        "color": c_col,
                        "opacity": 0.15,
                    }
                else:
                    l.boxId = None

                if not l.isMitigated and config.filtering.extendUnmitigated:
                    end_ext = bar_index + 25
                    l.extLineId = {
                        "startBar": bar_index,
                        "endBar": end_ext,
                        "price": l.basePrice,
                        "color": c_col,
                    }
                    if display_style == "Zones":
                        l.extBoxId = {
                            "startBar": bar_index,
                            "endBar": end_ext,
                            "top": l.top,
                            "btm": l.btm,
                            "color": c_col,
                            "opacity": 0.15,
                        }
                    else:
                        l.extBoxId = None
                    l.statsLabel = (
                        f"E:{l.entries} | S:{l.strength} | SW:{l.sweeps} "
                        f"| V:{format_val(l.tradedVolume)} | D:{cur_d}"
                    )
                else:
                    l.extLineId = None
                    l.extBoxId = None
                    l.statsLabel = None
            else:
                l.lineId = None
                l.boxId = None
                l.extLineId = None
                l.extBoxId = None
                l.statsLabel = None

    last_swing_type = "NEUTRAL"
    if len(swing_highs) >= 2 and len(swing_lows) >= 2:
        hh = swing_highs[-1] > swing_highs[-2]
        hl = swing_lows[-1] > swing_lows[-2]
        lh = swing_highs[-1] < swing_highs[-2]
        ll = swing_lows[-1] < swing_lows[-2]
        if hh and hl:
            last_swing_type = "HH_HL"
        elif lh and ll:
            last_swing_type = "LH_LL"

    visible_levels = [asdict(l) for l in levels_array if l.lineId is not None]
    all_levels = [asdict(l) for l in levels_array]

    grand_total = total_sup_count + total_res_count
    total_mitigated = sup_mitigated + res_mitigated

    dashboard = DashboardStats(
        supActive=active_sup_count,
        supTotal=total_sup_count,
        resActive=active_res_count,
        resTotal=total_res_count,
        activeTotal=active_total,
        grandTotal=grand_total,
        supMitigatedPct=round(sup_mitigated * 100.0 / max(1, total_sup_count), 1),
        resMitigatedPct=round(res_mitigated * 100.0 / max(1, total_res_count), 1),
        totalMitigatedPct=round(total_mitigated * 100.0 / max(1, grand_total), 1),
        supAvgDuration=int(round(sup_duration / max(1, sup_mitigated))),
        resAvgDuration=int(round(res_duration / max(1, res_mitigated))),
        totalAvgDuration=int(round((sup_duration + res_duration) / max(1, total_mitigated))),
        supAvgVolume=format_val(sup_cum_volume / max(1, sup_mitigated)),
        resAvgVolume=format_val(res_cum_volume / max(1, res_mitigated)),
        totalAvgVolume=format_val((sup_cum_volume + res_cum_volume) / max(1, total_mitigated)),
        supSweeps=sup_sweeps_count,
        resSweeps=res_sweeps_count,
        totalSweeps=sup_sweeps_count + res_sweeps_count,
    )

    return {
        "levels": all_levels,
        "visibleLevels": visible_levels,
        "markers": [asdict(m) for m in markers],
        "dashboard": asdict(dashboard),
        "currentAtr": atr_series[-1],
        "lastSwingType": last_swing_type,
    }
