import {
  BiasScore,
  Candle,
  ChecklistState,
  Config,
  EntrySignal,
  Level,
  MtfSnapshot,
  PINE_COLORS,
  ZoneProximity,
} from '../types/trading';
import { formatTimeframeLabel, parseTimeframeSeconds } from './mockData';
import { runSrEngine } from './srEngine';

export function computeEma(values: number[], period = 50): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return ema;
}

export function computeSma(values: number[], period = 20): number {
  if (values.length === 0) return 0;
  const slice = values.slice(-period);
  return slice.reduce((acc, v) => acc + v, 0) / slice.length;
}

export function computeBiasScore(
  htfCandles: Candle[],
  htfLevels: Level[],
  htfAtr: number,
  htfLastSwing: 'HH_HL' | 'LH_LL' | 'NEUTRAL',
  ltfCandles: Candle[],
  ltfLevels: Level[]
): BiasScore {
  if (htfCandles.length === 0 || ltfCandles.length === 0) {
    return {
      score: 0,
      direction: 'NEUTRAL',
      color: PINE_COLORS.HEADERS,
      ema50: 0,
      emaDelta: 0,
      swingDelta: 0,
      proximityDelta: 0,
      sweepDelta: 0,
      nearestSupport: null,
      nearestResistance: null,
    };
  }

  const htfCloses = htfCandles.map((c) => c.close);
  const ema50 = computeEma(htfCloses, 50);
  const htfClose = htfCloses[htfCloses.length - 1];
  const ltfLast = ltfCandles[ltfCandles.length - 1];
  const ltfPrice = ltfLast.close;

  let bias = 0;

  // 1. HTF.close > HTF.EMA(50)
  const emaDelta = htfClose > ema50 ? 25 : -25;
  bias += emaDelta;

  // 2. HTF swing structure
  let swingDelta = 0;
  if (htfLastSwing === 'HH_HL') swingDelta = 25;
  else if (htfLastSwing === 'LH_LL') swingDelta = -25;
  bias += swingDelta;

  // 3. LTF price proximity to unmitigated HTF S&R zones (within 0.5 * HTF ATR)
  const proxBand = htfAtr * 0.5;
  const activeHtfSup = htfLevels.filter(
    (l) => !l.isMitigated && !l.isUserHidden && l.isSupport
  );
  const activeHtfRes = htfLevels.filter(
    (l) => !l.isMitigated && !l.isUserHidden && !l.isSupport
  );

  const zoneDist = (l: Level): number =>
    l.btm <= ltfPrice && ltfPrice <= l.top
      ? 0
      : Math.min(Math.abs(ltfPrice - l.top), Math.abs(ltfPrice - l.btm));

  let nearestSupport: ZoneProximity | null = null;
  if (activeHtfSup.length > 0) {
    const closest = activeHtfSup.reduce((best, cur) =>
      zoneDist(cur) < zoneDist(best) ? cur : best
    );
    const dist = zoneDist(closest);
    nearestSupport = {
      basePrice: closest.basePrice,
      top: closest.top,
      btm: closest.btm,
      distance: Number(dist.toFixed(4)),
      distanceAtr: Number((dist / Math.max(htfAtr, 1e-9)).toFixed(2)),
    };
  }

  let nearestResistance: ZoneProximity | null = null;
  if (activeHtfRes.length > 0) {
    const closest = activeHtfRes.reduce((best, cur) =>
      zoneDist(cur) < zoneDist(best) ? cur : best
    );
    const dist = zoneDist(closest);
    nearestResistance = {
      basePrice: closest.basePrice,
      top: closest.top,
      btm: closest.btm,
      distance: Number(dist.toFixed(4)),
      distanceAtr: Number((dist / Math.max(htfAtr, 1e-9)).toFixed(2)),
    };
  }

  let proximityDelta = 0;
  if (nearestSupport && nearestSupport.distance <= proxBand) proximityDelta += 25;
  if (nearestResistance && nearestResistance.distance <= proxBand) proximityDelta -= 25;
  bias += proximityDelta;

  // 4. Recent LTF sweep (last 3 bars) & close back above/below
  const recentBars = ltfCandles.slice(-3);
  const activeLtfSup = ltfLevels.filter(
    (l) => !l.isMitigated && !l.isUserHidden && l.isSupport
  );
  const activeLtfRes = ltfLevels.filter(
    (l) => !l.isMitigated && !l.isUserHidden && !l.isSupport
  );

  let sweepDelta = 0;
  const supSwept = recentBars.some((b) =>
    activeLtfSup.some(
      (l) =>
        b.low < l.btm &&
        Math.min(b.close, b.open) > l.btm &&
        b.close > l.btm
    )
  );
  const resSwept = recentBars.some((b) =>
    activeLtfRes.some(
      (l) =>
        b.high > l.top &&
        Math.max(b.close, b.open) < l.top &&
        b.close < l.top
    )
  );
  if (supSwept) sweepDelta += 25;
  if (resSwept) sweepDelta -= 25;
  bias += sweepDelta;

  const score = Math.max(-100, Math.min(100, bias));
  const direction =
    score >= 30 ? 'BULLISH' : score <= -30 ? 'BEARISH' : 'NEUTRAL';
  const color =
    score >= 30
      ? PINE_COLORS.BULL_COLOR
      : score <= -30
        ? PINE_COLORS.BEAR_COLOR
        : PINE_COLORS.HEADERS;

  return {
    score,
    direction,
    color,
    ema50: Number(ema50.toFixed(4)),
    emaDelta,
    swingDelta,
    proximityDelta,
    sweepDelta,
    nearestSupport,
    nearestResistance,
  };
}

export function evaluateEntrySignals(
  ltfCandles: Candle[],
  ltfLevels: Level[],
  biasScore: number,
  symbol: string
): { signals: EntrySignal[]; checklist: ChecklistState } {
  if (ltfCandles.length === 0) {
    return {
      signals: [],
      checklist: {
        biasAligned: false,
        sweepOccurred: false,
        closeConfirmed: false,
        volumeOk: false,
        ready: false,
        side: 'NONE',
      },
    };
  }

  const volumes = ltfCandles.map((c) => c.volume);
  const activeSup = ltfLevels.filter((l) => !l.isUserHidden && l.isSupport);
  const activeRes = ltfLevels.filter((l) => !l.isUserHidden && !l.isSupport);
  const signals: EntrySignal[] = [];

  const startScan = Math.max(1, ltfCandles.length - 80);
  for (let idx = startScan; idx < ltfCandles.length; idx++) {
    const bar = ltfCandles[idx];
    const volSma20 = computeSma(volumes.slice(0, idx + 1), 20);
    if (bar.volume <= volSma20) continue;

    if (biasScore >= 30) {
      for (const l of activeSup) {
        if (l.startBar >= idx) continue;
        if (l.isMitigated && l.mitigationBar < idx) continue;
        const swept =
          bar.low < l.btm && Math.min(bar.close, bar.open) > l.btm;
        if (swept && bar.close > l.top) {
          const entryP = bar.close;
          const stopP = l.btm;
          const opposing = activeRes
            .filter(
              (r) =>
                r.basePrice > entryP &&
                (!r.isMitigated || r.mitigationBar > idx)
            )
            .map((r) => r.basePrice);
          const tp1 =
            opposing.length > 0
              ? Math.min(...opposing)
              : entryP + (entryP - stopP) * 2;
          const risk = Math.max(Math.abs(entryP - stopP), 1e-9);
          signals.push({
            id: `${symbol}-LONG-${bar.time}`,
            symbol,
            time: bar.time,
            barIndex: idx,
            side: 'BUY',
            entry: Number(entryP.toFixed(4)),
            stop: Number(stopP.toFixed(4)),
            tp1: Number(tp1.toFixed(4)),
            rr: Number((Math.abs(tp1 - entryP) / risk).toFixed(2)),
            biasScore,
          });
          break;
        }
      }
    }

    if (biasScore <= -30) {
      for (const l of activeRes) {
        if (l.startBar >= idx) continue;
        if (l.isMitigated && l.mitigationBar < idx) continue;
        const swept =
          bar.high > l.top && Math.max(bar.close, bar.open) < l.top;
        if (swept && bar.close < l.btm) {
          const entryP = bar.close;
          const stopP = l.top;
          const opposing = activeSup
            .filter(
              (s) =>
                s.basePrice < entryP &&
                (!s.isMitigated || s.mitigationBar > idx)
            )
            .map((s) => s.basePrice);
          const tp1 =
            opposing.length > 0
              ? Math.max(...opposing)
              : entryP - (stopP - entryP) * 2;
          const risk = Math.max(Math.abs(stopP - entryP), 1e-9);
          signals.push({
            id: `${symbol}-SHORT-${bar.time}`,
            symbol,
            time: bar.time,
            barIndex: idx,
            side: 'SELL',
            entry: Number(entryP.toFixed(4)),
            stop: Number(stopP.toFixed(4)),
            tp1: Number(tp1.toFixed(4)),
            rr: Number((Math.abs(entryP - tp1) / risk).toFixed(2)),
            biasScore,
          });
          break;
        }
      }
    }
  }

  const lastIdx = ltfCandles.length - 1;
  const last = ltfCandles[lastIdx];
  const volSma = computeSma(volumes, 20);
  const volumeOk = last.volume > volSma;
  const biasAligned = biasScore >= 30 || biasScore <= -30;
  const side: 'LONG' | 'SHORT' | 'NONE' =
    biasScore >= 30 ? 'LONG' : biasScore <= -30 ? 'SHORT' : 'NONE';

  let sweepOccurred = false;
  let closeConfirmed = false;

  if (side === 'LONG') {
    for (const l of activeSup) {
      if (l.startBar >= lastIdx) continue;
      if (l.isMitigated && l.mitigationBar < lastIdx) continue;
      if (last.low < l.btm && Math.min(last.close, last.open) > l.btm) {
        sweepOccurred = true;
        if (last.close > l.top) {
          closeConfirmed = true;
          break;
        }
      }
    }
  } else if (side === 'SHORT') {
    for (const l of activeRes) {
      if (l.startBar >= lastIdx) continue;
      if (l.isMitigated && l.mitigationBar < lastIdx) continue;
      if (last.high > l.top && Math.max(last.close, last.open) < l.top) {
        sweepOccurred = true;
        if (last.close < l.btm) {
          closeConfirmed = true;
          break;
        }
      }
    }
  }

  return {
    signals,
    checklist: {
      biasAligned,
      sweepOccurred,
      closeConfirmed,
      volumeOk,
      ready: biasAligned && sweepOccurred && closeConfirmed && volumeOk,
      side,
    },
  };
}

export function buildLocalMtfSnapshot(
  mtfCandles: { htf: Candle[]; bias: Candle[]; ltf: Candle[] },
  config: Config
): MtfSnapshot {
  const ltfSec = parseTimeframeSeconds(config.market.baseLtfTimeframe);
  const biasSec = ltfSec * config.market.biasMultiplier;
  const htfSec = biasSec * config.market.htfMultiplier;

  const htfRes = runSrEngine(mtfCandles.htf, config);
  const biasRes = runSrEngine(mtfCandles.bias, config);
  const ltfRes = runSrEngine(mtfCandles.ltf, config);

  const biasScore = computeBiasScore(
    mtfCandles.htf,
    htfRes.levels,
    htfRes.currentAtr,
    htfRes.lastSwingType,
    mtfCandles.ltf,
    ltfRes.levels
  );

  const entryEval = evaluateEntrySignals(
    mtfCandles.ltf,
    ltfRes.levels,
    biasScore.score,
    config.market.symbol
  );

  return {
    symbol: config.market.symbol,
    timeframes: {
      htf: formatTimeframeLabel(htfSec),
      bias: formatTimeframeLabel(biasSec),
      ltf: formatTimeframeLabel(ltfSec),
    },
    htf: htfRes,
    bias: {
      ...biasRes,
      biasScore,
    },
    ltf: {
      ...ltfRes,
      signals: entryEval.signals,
      checklist: entryEval.checklist,
    },
  };
}
