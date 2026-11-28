import {
  Candle,
  Config,
  DashboardStats,
  Level,
  MarkerEvent,
  OverlapMode,
  PaneAnalysis,
} from '../types/trading';

export const OVERLAP_NONE: OverlapMode = 'None';
export const OVERLAP_MERGE: OverlapMode = 'Merge Overlapping';
export const OVERLAP_HIDE_OLD: OverlapMode = 'Hide Overlapping (Oldest Precedence)';
export const OVERLAP_HIDE_YOUNG: OverlapMode = 'Hide Overlapping (Youngest Precedence)';

export interface DonchianState {
  donchOs: number;
  donchVal: number | null;
  donchValLoc: number | null;
}

// Module-level Donchian state (mirroring Pine `var int donchOs`, `var float donchVal`, `var int donchValLoc`)
export let donchOs = 0;
export let donchVal: number | null = null;
export let donchValLoc: number | null = null;

export function resetDonchianState(): void {
  donchOs = 0;
  donchVal = null;
  donchValLoc = null;
}

export function getDonchianState(): DonchianState {
  return { donchOs, donchVal, donchValLoc };
}

export function stepDonchian(
  barIndex: number,
  high: number,
  low: number,
  donchHighest: number | null,
  prevDonchHighest: number | null,
  donchLowest: number | null,
  prevDonchLowest: number | null,
  state?: DonchianState
): {
  ph: number | null;
  phBar: number | null;
  pl: number | null;
  plBar: number | null;
} {
  let curOs = state ? state.donchOs : donchOs;
  let curVal = state ? state.donchVal : donchVal;
  let curLoc = state ? state.donchValLoc : donchValLoc;

  const prevOs = curOs;
  if (
    donchHighest !== null &&
    prevDonchHighest !== null &&
    donchHighest > prevDonchHighest
  ) {
    curOs = 1;
  } else if (
    donchLowest !== null &&
    prevDonchLowest !== null &&
    donchLowest < prevDonchLowest
  ) {
    curOs = -1;
  }

  let ph: number | null = null;
  let phBar: number | null = null;
  let pl: number | null = null;
  let plBar: number | null = null;

  if (curOs !== prevOs) {
    if (curOs === 1) {
      if (curVal !== null && curLoc !== null) {
        pl = curVal;
        plBar = curLoc;
      }
      curVal = high;
      curLoc = barIndex;
    } else {
      if (curVal !== null && curLoc !== null) {
        ph = curVal;
        phBar = curLoc;
      }
      curVal = low;
      curLoc = barIndex;
    }
  } else {
    if (curOs === 1) {
      const cmp = curVal !== null ? curVal : -1.0e10;
      if (high >= cmp) {
        curVal = high;
        curLoc = barIndex;
      }
    } else if (curOs === -1) {
      const cmp = curVal !== null ? curVal : 1.0e10;
      if (low <= cmp) {
        curVal = low;
        curLoc = barIndex;
      }
    }
  }

  if (state) {
    state.donchOs = curOs;
    state.donchVal = curVal;
    state.donchValLoc = curLoc;
  } else {
    donchOs = curOs;
    donchVal = curVal;
    donchValLoc = curLoc;
  }

  return { ph, phBar, pl, plBar };
}

/**
 * Exact port of Pine `format_val(float val)`:
 * >= 1e9 -> B, >= 1e6 -> M, >= 1e3 -> K, else #.#.
 */
export function formatVolume(val: number): string {
  if (!Number.isFinite(val)) {
    return '0';
  }
  const fmt = (num: number): string => {
    const rounded = Math.round(num * 10) / 10;
    if (Math.abs(rounded) < 1e-9) return '0';
    const fixed = rounded.toFixed(1);
    return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
  };

  if (val >= 1_000_000_000) return `${fmt(val / 1_000_000_000)}B`;
  if (val >= 1_000_000) return `${fmt(val / 1_000_000)}M`;
  if (val >= 1_000) return `${fmt(val / 1_000)}K`;
  return fmt(val);
}

export function computeAtrSeries(candles: Candle[], period: number): number[] {
  const n = candles.length;
  if (n === 0) return [];

  const trVals: number[] = [];
  const fallbackVals: number[] = [];
  let cumRange = 0;

  for (let i = 0; i < n; i++) {
    const c = candles[i];
    const hl = Math.abs(c.high - c.low);
    cumRange += hl;
    fallbackVals.push(cumRange / (i + 1));

    if (i === 0) {
      trVals.push(hl);
    } else {
      const prevClose = candles[i - 1].close;
      const tr = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevClose),
        Math.abs(c.low - prevClose)
      );
      trVals.push(tr);
    }
  }

  const atrOut = new Array<number>(n).fill(0);
  const p = Math.max(1, Math.floor(period));
  let rma: number | null = null;
  const alpha = 1 / p;

  for (let i = 0; i < n; i++) {
    if (i + 1 < p) {
      atrOut[i] = fallbackVals[i];
    } else if (i + 1 === p) {
      let sum = 0;
      for (let k = 0; k < p; k++) sum += trVals[k];
      rma = sum / p;
      atrOut[i] = rma;
    } else {
      rma = alpha * trVals[i] + (1 - alpha) * (rma ?? trVals[i]);
      atrOut[i] = rma;
    }
  }

  return atrOut;
}

/**
 * Exact port of Pine `handle_structure`:
 * Iterates newest -> oldest across unmitigated, same-direction, non-hidden levels.
 */
export function handleStructure(
  levelsArray: Level[],
  top: number,
  btm: number,
  base: number,
  start: number,
  startTime: number,
  isSup: boolean,
  overlapMode: OverlapMode
): boolean {
  let shouldAdd = true;

  for (let i = 0; i < levelsArray.length; i++) {
    const l = levelsArray[i];
    if (!l.isMitigated && !l.isUserHidden && l.isSupport === isSup) {
      const overlaps = Math.max(btm, l.btm) < Math.min(top, l.top);
      if (overlaps) {
        if (overlapMode === OVERLAP_HIDE_OLD) {
          shouldAdd = false;
          break;
        } else if (overlapMode === OVERLAP_HIDE_YOUNG) {
          l.isUserHidden = true;
        } else if (overlapMode === OVERLAP_MERGE) {
          l.top = Math.max(l.top, top);
          l.btm = Math.min(l.btm, btm);
          shouldAdd = false;
          break;
        }
      }
    }
  }

  if (shouldAdd) {
    const newL: Level = {
      top,
      btm,
      basePrice: base,
      startBar: start,
      startTime,
      mitigationBar: 0,
      mitigationTime: 0,
      isSupport: isSup,
      isMitigated: false,
      isUserHidden: false,
      entries: 0,
      strength: 0,
      sweeps: 0,
      tradedVolume: 0,
      lineId: null,
      boxId: null,
      extLineId: null,
      extBoxId: null,
      statsLabel: null,
    };
    levelsArray.unshift(newL);
    return true;
  }

  return false;
}

export function runSrEngine(candles: Candle[], config: Config): PaneAnalysis {
  if (candles.length === 0) {
    return {
      candles: [],
      levels: [],
      visibleLevels: [],
      markers: [],
      dashboard: {
        supActive: 0,
        supTotal: 0,
        resActive: 0,
        resTotal: 0,
        activeTotal: 0,
        grandTotal: 0,
        supMitigatedPct: 0,
        resMitigatedPct: 0,
        totalMitigatedPct: 0,
        supAvgDuration: 0,
        resAvgDuration: 0,
        totalAvgDuration: 0,
        supAvgVolume: '0',
        resAvgVolume: '0',
        totalAvgVolume: '0',
        supSweeps: 0,
        resSweeps: 0,
        totalSweeps: 0,
      },
      currentAtr: 0,
      lastSwingType: 'NEUTRAL',
    };
  }

  const method = config.detection.method;
  const sensitivity = config.detection.sensitivity;
  const sensInt = Math.max(1, Math.floor(sensitivity));
  const atrSeries = computeAtrSeries(candles, config.sizing.atrPeriod);
  const n = candles.length;

  const levelsArray: Level[] = [];
  const markers: MarkerEvent[] = [];

  let totalSupCount = 0;
  let totalResCount = 0;
  let supMitigated = 0;
  let resMitigated = 0;
  let supDuration = 0;
  let resDuration = 0;
  let supSweepsCount = 0;
  let resSweepsCount = 0;
  let supCumVolume = 0;
  let resCumVolume = 0;

  resetDonchianState();
  const donchState: DonchianState = {
    donchOs: 0,
    donchVal: null,
    donchValLoc: null,
  };
  let prevDonchHighest: number | null = null;
  let prevDonchLowest: number | null = null;

  let bullCount = 0;
  let bearCount = 0;

  let zzHigh: number | null = null;
  let zzLow: number | null = null;
  let zzHighBar = 0;
  let zzLowBar = 0;
  let zzDir = 0;

  let cumVolume = 0;
  const swingHighs: number[] = [];
  const swingLows: number[] = [];

  const supColor = config.visuals.supColor;
  const resColor = config.visuals.resColor;
  const displayStyle = config.sizing.displayStyle;

  let activeSupCount = 0;
  let activeResCount = 0;
  let activeTotal = 0;

  for (let barIndex = 0; barIndex < n; barIndex++) {
    const c = candles[barIndex];
    const { high, low, open, close, volume, time: barTime } = c;
    const currentAtr = atrSeries[barIndex];

    cumVolume += volume;
    const avgVolume = cumVolume / (barIndex + 1);

    let ph: number | null = null;
    let pl: number | null = null;
    let phBar: number | null = null;
    let plBar: number | null = null;

    let donchHighest: number | null = null;
    let donchLowest: number | null = null;
    let csidHbars = 0;
    let csidLbars = 0;

    if (barIndex >= sensInt - 1) {
      const winStart = barIndex - sensInt + 1;
      let maxH = -Infinity;
      let minL = Infinity;
      let maxIdx = 0;
      let minIdx = 0;
      for (let k = winStart; k <= barIndex; k++) {
        if (candles[k].high > maxH) {
          maxH = candles[k].high;
          maxIdx = k - winStart;
        }
        if (candles[k].low < minL) {
          minL = candles[k].low;
          minIdx = k - winStart;
        }
      }
      donchHighest = maxH;
      donchLowest = minL;
      csidHbars = maxIdx - (sensInt - 1);
      csidLbars = minIdx - (sensInt - 1);
    }

    if (method === 'Pivots') {
      if (barIndex >= 2 * sensInt) {
        const center = barIndex - sensInt;
        const cHigh = candles[center].high;
        const cLow = candles[center].low;
        let isHighPivot = true;
        let isLowPivot = true;
        for (let k = center - sensInt; k < center; k++) {
          if (candles[k].high > cHigh) isHighPivot = false;
          if (candles[k].low < cLow) isLowPivot = false;
        }
        for (let k = center + 1; k <= center + sensInt; k++) {
          if (candles[k].high >= cHigh) isHighPivot = false;
          if (candles[k].low <= cLow) isLowPivot = false;
        }
        if (isHighPivot) {
          ph = cHigh;
          phBar = center;
        }
        if (isLowPivot) {
          pl = cLow;
          plBar = center;
        }
      }
    } else if (method === 'Donchian') {
      const stepped = stepDonchian(
        barIndex,
        high,
        low,
        donchHighest,
        prevDonchHighest,
        donchLowest,
        prevDonchLowest,
        donchState
      );
      ph = stepped.ph;
      phBar = stepped.phBar;
      pl = stepped.pl;
      plBar = stepped.plBar;
    } else if (method === 'CSID') {
      bullCount = close > open ? bullCount + 1 : 0;
      bearCount = close < open ? bearCount + 1 : 0;
      if (bullCount === sensInt && donchHighest !== null) {
        ph = donchHighest;
        phBar = barIndex + csidHbars;
      }
      if (bearCount === sensInt && donchLowest !== null) {
        pl = donchLowest;
        plBar = barIndex + csidLbars;
      }
    } else if (method === 'ZigZag') {
      const dev = (close * sensitivity) / 100;
      if (zzDir === 0) {
        zzHigh = high;
        zzLow = low;
        zzHighBar = barIndex;
        zzLowBar = barIndex;
        zzDir = close > open ? 1 : -1;
      } else if (zzDir === 1) {
        if (high > (zzHigh ?? -Infinity)) {
          zzHigh = high;
          zzHighBar = barIndex;
        } else if (low < (zzHigh ?? 0) - dev) {
          ph = zzHigh;
          phBar = zzHighBar;
          zzLow = low;
          zzLowBar = barIndex;
          zzDir = -1;
        }
      } else {
        if (low < (zzLow ?? Infinity)) {
          zzLow = low;
          zzLowBar = barIndex;
        } else if (high > (zzLow ?? 0) + dev) {
          pl = zzLow;
          plBar = zzLowBar;
          zzHigh = high;
          zzHighBar = barIndex;
          zzDir = 1;
        }
      }
    }

    prevDonchHighest = donchHighest;
    prevDonchLowest = donchLowest;

    if (ph !== null && phBar !== null) {
      swingHighs.push(ph);
      const phTime = candles[phBar].time;
      markers.push({
        time: phTime,
        barIndex: phBar,
        price: ph,
        kind: 'pivot_high',
        text: '▼',
        color: resColor,
        position: 'aboveBar',
      });
      if (
        handleStructure(
          levelsArray,
          ph + currentAtr * config.sizing.securityMult,
          ph - currentAtr * config.sizing.atrMult,
          ph,
          phBar,
          phTime,
          false,
          config.filtering.overlapMode
        )
      ) {
        totalResCount += 1;
      }
    }

    if (pl !== null && plBar !== null) {
      swingLows.push(pl);
      const plTime = candles[plBar].time;
      markers.push({
        time: plTime,
        barIndex: plBar,
        price: pl,
        kind: 'pivot_low',
        text: '▲',
        color: supColor,
        position: 'belowBar',
      });
      if (
        handleStructure(
          levelsArray,
          pl + currentAtr * config.sizing.atrMult,
          pl - currentAtr * config.sizing.securityMult,
          pl,
          plBar,
          plTime,
          true,
          config.filtering.overlapMode
        )
      ) {
        totalSupCount += 1;
      }
    }

    if (levelsArray.length > 100) {
      levelsArray.pop();
    }

    activeSupCount = 0;
    activeResCount = 0;
    activeTotal = 0;

    for (let i = 0; i < levelsArray.length; i++) {
      const l = levelsArray[i];
      if (!l.isMitigated) {
        if (l.isSupport) {
          if (close < l.btm) {
            l.isMitigated = true;
            l.mitigationBar = barIndex;
            l.mitigationTime = barTime;
            supMitigated += 1;
            supDuration += l.mitigationBar - l.startBar;
            supCumVolume += l.tradedVolume;
            if (config.visuals.breakHighlight) {
              markers.push({
                time: barTime,
                barIndex,
                price: low,
                kind: 'break_sup',
                text: '✖',
                color: supColor,
                position: 'belowBar',
              });
            }
          }
        } else {
          if (close > l.top) {
            l.isMitigated = true;
            l.mitigationBar = barIndex;
            l.mitigationTime = barTime;
            resMitigated += 1;
            resDuration += l.mitigationBar - l.startBar;
            resCumVolume += l.tradedVolume;
            if (config.visuals.breakHighlight) {
              markers.push({
                time: barTime,
                barIndex,
                price: high,
                kind: 'break_res',
                text: '✖',
                color: resColor,
                position: 'aboveBar',
              });
            }
          }
        }

        if (!l.isMitigated) {
          if (high >= l.btm && low <= l.top) {
            l.tradedVolume += volume;
          }
          if (l.isSupport) {
            if (low <= l.top && close >= l.btm) {
              l.entries += 1;
            }
            if (low < l.btm && Math.min(close, open) > l.btm) {
              l.sweeps += 1;
              supSweepsCount += 1;
              if (config.visuals.sweepHighlight) {
                markers.push({
                  time: barTime,
                  barIndex,
                  price: low,
                  kind: 'sweep_sup',
                  text: '●',
                  color: supColor,
                  position: 'belowBar',
                });
              }
            }
          } else {
            if (high >= l.btm && close <= l.top) {
              l.entries += 1;
            }
            if (high > l.top && Math.max(close, open) < l.top) {
              l.sweeps += 1;
              resSweepsCount += 1;
              if (config.visuals.sweepHighlight) {
                markers.push({
                  time: barTime,
                  barIndex,
                  price: high,
                  kind: 'sweep_res',
                  text: '●',
                  color: resColor,
                  position: 'aboveBar',
                });
              }
            }
          }

          l.strength = Math.round(
            l.entries + 2 * l.sweeps + l.tradedVolume / Math.max(avgVolume, 1e-9)
          );
        }
      }

      const curD = l.isMitigated
        ? l.mitigationBar - l.startBar
        : barIndex - l.startBar;
      const meets =
        l.entries >= config.minimumRequirements.minEntries &&
        l.strength >= config.minimumRequirements.minStrength &&
        l.sweeps >= config.minimumRequirements.minSweeps &&
        l.tradedVolume >= config.minimumRequirements.minVolume &&
        curD >= config.minimumRequirements.minDuration &&
        !l.isUserHidden;

      let show = false;
      if (meets) {
        if (!l.isMitigated && activeTotal < config.filtering.maxLevels) {
          show = true;
          activeTotal += 1;
          if (l.isSupport) {
            activeSupCount += 1;
          } else {
            activeResCount += 1;
          }
        } else if (l.isMitigated && config.filtering.showBrokenSR) {
          show = true;
        }
      }

      if (show) {
        const endT = l.isMitigated ? l.mitigationTime : barTime;
        const cCol = l.isSupport ? supColor : resColor;
        l.lineId = {
          startTime: l.startTime,
          endTime: endT,
          price: l.basePrice,
          color: cCol,
        };
        l.boxId =
          displayStyle === 'Zones'
            ? {
                startTime: l.startTime,
                endTime: endT,
                top: l.top,
                btm: l.btm,
                color: cCol,
                opacity: 0.15,
              }
            : null;

        if (!l.isMitigated && config.filtering.extendUnmitigated) {
          const endExt = barIndex + 25;
          l.extLineId = {
            startBar: barIndex,
            endBar: endExt,
            price: l.basePrice,
            color: cCol,
          };
          l.extBoxId =
            displayStyle === 'Zones'
              ? {
                  startBar: barIndex,
                  endBar: endExt,
                  top: l.top,
                  btm: l.btm,
                  color: cCol,
                  opacity: 0.15,
                }
              : null;
          l.statsLabel = `E:${l.entries} | S:${l.strength} | SW:${l.sweeps} | V:${formatVolume(l.tradedVolume)} | D:${curD}`;
        } else {
          l.extLineId = null;
          l.extBoxId = null;
          l.statsLabel = null;
        }
      } else {
        l.lineId = null;
        l.boxId = null;
        l.extLineId = null;
        l.extBoxId = null;
        l.statsLabel = null;
      }
    }
  }

  let lastSwingType: 'HH_HL' | 'LH_LL' | 'NEUTRAL' = 'NEUTRAL';
  if (swingHighs.length >= 2 && swingLows.length >= 2) {
    const hh = swingHighs[swingHighs.length - 1] > swingHighs[swingHighs.length - 2];
    const hl = swingLows[swingLows.length - 1] > swingLows[swingLows.length - 2];
    const lh = swingHighs[swingHighs.length - 1] < swingHighs[swingHighs.length - 2];
    const ll = swingLows[swingLows.length - 1] < swingLows[swingLows.length - 2];
    if (hh && hl) lastSwingType = 'HH_HL';
    else if (lh && ll) lastSwingType = 'LH_LL';
  }

  const grandTotal = totalSupCount + totalResCount;
  const totalMitigated = supMitigated + resMitigated;

  const dashboard: DashboardStats = {
    supActive: activeSupCount,
    supTotal: totalSupCount,
    resActive: activeResCount,
    resTotal: totalResCount,
    activeTotal,
    grandTotal,
    supMitigatedPct: Number(((supMitigated * 100) / Math.max(1, totalSupCount)).toFixed(1)),
    resMitigatedPct: Number(((resMitigated * 100) / Math.max(1, totalResCount)).toFixed(1)),
    totalMitigatedPct: Number(((totalMitigated * 100) / Math.max(1, grandTotal)).toFixed(1)),
    supAvgDuration: Math.round(supDuration / Math.max(1, supMitigated)),
    resAvgDuration: Math.round(resDuration / Math.max(1, resMitigated)),
    totalAvgDuration: Math.round(
      (supDuration + resDuration) / Math.max(1, totalMitigated)
    ),
    supAvgVolume: formatVolume(supCumVolume / Math.max(1, supMitigated)),
    resAvgVolume: formatVolume(resCumVolume / Math.max(1, resMitigated)),
    totalAvgVolume: formatVolume(
      (supCumVolume + resCumVolume) / Math.max(1, totalMitigated)
    ),
    supSweeps: supSweepsCount,
    resSweeps: resSweepsCount,
    totalSweeps: supSweepsCount + resSweepsCount,
  };

  return {
    candles,
    levels: levelsArray,
    visibleLevels: levelsArray.filter((l) => l.lineId !== null),
    markers,
    dashboard,
    currentAtr: atrSeries[atrSeries.length - 1],
    lastSwingType,
  };
}
