import {
  BacktestEquityPoint,
  BacktestParams,
  BacktestResult,
  BacktestTrade,
  Candle,
  Config,
  OptimizeResult,
} from '../types/trading';
import { computeBiasScore, computeSma } from './biasEntry';
import { getSymbolDecimals } from './defaultConfig';
import { runSrEngine } from './srEngine';

function buildParamConfig(cfg: Config, params: BacktestParams): Config {
  return {
    ...cfg,
    detection: {
      ...cfg.detection,
      sensitivity: params.sensitivity,
    },
    sizing: {
      ...cfg.sizing,
      atrMult: params.atrMult,
    },
    minimumRequirements: {
      ...cfg.minimumRequirements,
      minSweeps: params.minSweeps,
    },
  };
}

export function runLocalBacktest(
  mtfCandles: { htf: Candle[]; bias: Candle[]; ltf: Candle[] },
  cfg: Config,
  params: BacktestParams,
  initialEquity = 10000,
  riskPerTradePct = 1.0,
  startTime?: number | null,
  endTime?: number | null
): BacktestResult {
  const htfCandles = mtfCandles.htf;
  const ltfCandles = mtfCandles.ltf;
  const symbol = cfg.market.symbol;
  const decimals = getSymbolDecimals(symbol);
  const roundPrice = (v: number) => Number(v.toFixed(decimals));

  let effectiveStart = startTime ?? params.startTime ?? null;
  let effectiveEnd = endTime ?? params.endTime ?? null;
  if (
    effectiveStart !== null &&
    effectiveEnd !== null &&
    effectiveStart > effectiveEnd
  ) {
    [effectiveStart, effectiveEnd] = [effectiveEnd, effectiveStart];
  }

  if (ltfCandles.length < 25 || htfCandles.length === 0) {
    return {
      symbol,
      totalTrades: 0,
      wins: 0,
      losses: 0,
      breakevens: 0,
      winRate: 0,
      profitFactor: null,
      profitFactorLabel: 'N/A',
      averageR: 0,
      expectancy: 0,
      maxDrawdownPct: 0,
      netProfitPct: 0,
      finalEquity: initialEquity,
      trades: [],
      equityCurve: [],
    };
  }

  const simCfg = buildParamConfig(cfg, params);
  const htfRes = runSrEngine(htfCandles, simCfg);
  const ltfRes = runSrEngine(ltfCandles, simCfg);

  const htfLevels = htfRes.levels;
  const ltfLevels = ltfRes.levels;
  const activeSup = ltfLevels.filter((l) => !l.isUserHidden && l.isSupport);
  const activeRes = ltfLevels.filter((l) => !l.isUserHidden && !l.isSupport);
  const volumes = ltfCandles.map((c) => c.volume);

  const fee = Math.max(0, params.spreadPct) / 100;
  const threshold = Math.max(0, Math.min(100, Math.round(params.biasThreshold)));
  const minSweeps = Math.max(0, Math.round(params.minSweeps));

  let equity = initialEquity;
  let peakEquity = equity;
  let maxDrawdownPct = 0;
  const equityCurve: BacktestEquityPoint[] = [];
  const trades: BacktestTrade[] = [];

  interface OpenTradeState {
    type: 'LONG' | 'SHORT';
    entryTime: number;
    entryPrice: number;
    entryFill: number;
    stopPrice: number;
    tpPrice: number;
    qty: number;
    riskAmount: number;
  }

  let openTrade: OpenTradeState | null = null;
  let htfPtr = 0;

  for (let idx = 20; idx < ltfCandles.length; idx++) {
    const bar = ltfCandles[idx];
    const barTime = bar.time;

    while (htfPtr + 1 < htfCandles.length && htfCandles[htfPtr + 1].time <= barTime) {
      htfPtr++;
    }

    const inStart = effectiveStart === null || barTime >= effectiveStart;
    const inEnd = effectiveEnd === null || barTime <= effectiveEnd;
    const inWindow = inStart && inEnd;
    const isWindowEnd =
      (effectiveEnd !== null && barTime >= effectiveEnd) ||
      idx === ltfCandles.length - 1;

    // 1. Resolve active position conservatively (SL takes precedence if both SL & TP hit)
    if (openTrade !== null) {
      const isLong = openTrade.type === 'LONG';
      const hitSl = isLong
        ? bar.low <= openTrade.stopPrice
        : bar.high >= openTrade.stopPrice;
      const hitTp = isLong
        ? bar.high >= openTrade.tpPrice
        : bar.low <= openTrade.tpPrice;

      let exitRaw: number | null = null;
      if (hitSl) {
        exitRaw = openTrade.stopPrice;
      } else if (hitTp) {
        exitRaw = openTrade.tpPrice;
      } else if (isWindowEnd) {
        exitRaw = bar.close;
      }

      if (exitRaw !== null) {
        const exitFill = isLong ? exitRaw * (1 - fee) : exitRaw * (1 + fee);
        const pnl = isLong
          ? openTrade.qty * (exitFill - openTrade.entryFill)
          : openTrade.qty * (openTrade.entryFill - exitFill);
        const rMultiple = pnl / Math.max(openTrade.riskAmount, 1e-9);
        const equityBefore = equity;
        equity = Math.max(1, equity + pnl);
        peakEquity = Math.max(peakEquity, equity);
        const ddPct = ((peakEquity - equity) / peakEquity) * 100;
        maxDrawdownPct = Math.max(maxDrawdownPct, ddPct);

        const status =
          rMultiple > 0.02 ? 'WIN' : rMultiple < -0.02 ? 'LOSS' : 'BE';

        trades.push({
          id: `BT-${symbol}-${trades.length + 1}-${openTrade.entryTime}`,
          entryTime: openTrade.entryTime,
          exitTime: barTime,
          entryPrice: roundPrice(openTrade.entryPrice),
          exitPrice: roundPrice(exitRaw),
          stopPrice: roundPrice(openTrade.stopPrice),
          tpPrice: roundPrice(openTrade.tpPrice),
          type: openTrade.type,
          rMultiple: Number(rMultiple.toFixed(2)),
          pnl: Number(pnl.toFixed(2)),
          pnlPct: Number(((pnl / Math.max(equityBefore, 1e-9)) * 100).toFixed(2)),
          status,
        });
        openTrade = null;
      }
    }

    if (inWindow) {
      const curDd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
      equityCurve.push({
        time: barTime,
        equity: Number(equity.toFixed(2)),
        drawdownPct: Number(curDd.toFixed(2)),
      });
    }

    // 2. Entry scan ONLY when flat, inside locked window, and >= 1 bar remains
    if (openTrade !== null || !inWindow || isWindowEnd) continue;

    const volSma20 = computeSma(volumes.slice(Math.max(0, idx - 19), idx + 1), 20);
    if (bar.volume <= volSma20) continue;

    const htfSlice = htfCandles.slice(0, htfPtr + 1);
    const htfLvlsSlice = htfLevels.filter((l) => l.startTime <= barTime);
    const ltfLvlsSlice = ltfLevels.filter((l) => l.startBar < idx);

    const biasInfo = computeBiasScore(
      htfSlice,
      htfLvlsSlice,
      htfRes.currentAtr,
      htfRes.lastSwingType,
      ltfCandles.slice(0, idx + 1),
      ltfLvlsSlice
    );

    if (biasInfo.score >= threshold) {
      for (const l of activeSup) {
        if (l.startBar >= idx) continue;
        if (l.isMitigated && l.mitigationBar < idx) continue;
        if (l.sweeps < minSweeps) continue;
        const swept = bar.low < l.btm && Math.min(bar.close, bar.open) > l.btm;
        if (swept && bar.close > l.top) {
          const rawEntry = bar.close;
          const stopPrice = l.btm;
          if (rawEntry <= stopPrice) continue;
          const opposing = activeRes
            .filter(
              (r) =>
                r.startBar < idx &&
                r.basePrice > rawEntry &&
                (!r.isMitigated || r.mitigationBar > idx)
            )
            .map((r) => r.basePrice);
          const tpPrice =
            opposing.length > 0
              ? Math.min(...opposing)
              : rawEntry + (rawEntry - stopPrice) * 2;
          const entryFill = rawEntry * (1 + fee);
          const stopExitFill = stopPrice * (1 - fee);
          const unitRisk = Math.max(entryFill - stopExitFill, 1e-9);
          const riskAmount = equity * (riskPerTradePct / 100);
          openTrade = {
            type: 'LONG',
            entryTime: barTime,
            entryPrice: rawEntry,
            entryFill,
            stopPrice,
            tpPrice,
            qty: riskAmount / unitRisk,
            riskAmount,
          };
          break;
        }
      }
    } else if (biasInfo.score <= -threshold) {
      for (const l of activeRes) {
        if (l.startBar >= idx) continue;
        if (l.isMitigated && l.mitigationBar < idx) continue;
        if (l.sweeps < minSweeps) continue;
        const swept = bar.high > l.top && Math.max(bar.close, bar.open) < l.top;
        if (swept && bar.close < l.btm) {
          const rawEntry = bar.close;
          const stopPrice = l.top;
          if (stopPrice <= rawEntry) continue;
          const opposing = activeSup
            .filter(
              (s) =>
                s.startBar < idx &&
                s.basePrice < rawEntry &&
                (!s.isMitigated || s.mitigationBar > idx)
            )
            .map((s) => s.basePrice);
          const tpPrice =
            opposing.length > 0
              ? Math.max(...opposing)
              : rawEntry - (stopPrice - rawEntry) * 2;
          const entryFill = rawEntry * (1 - fee);
          const stopExitFill = stopPrice * (1 + fee);
          const unitRisk = Math.max(stopExitFill - entryFill, 1e-9);
          const riskAmount = equity * (riskPerTradePct / 100);
          openTrade = {
            type: 'SHORT',
            entryTime: barTime,
            entryPrice: rawEntry,
            entryFill,
            stopPrice,
            tpPrice,
            qty: riskAmount / unitRisk,
            riskAmount,
          };
          break;
        }
      }
    }
  }

  const totalTrades = trades.length;
  const wins = trades.filter((t) => t.status === 'WIN').length;
  const losses = trades.filter((t) => t.status === 'LOSS').length;
  const breakevens = totalTrades - wins - losses;

  const winRate =
    totalTrades > 0 ? Number(((wins / totalTrades) * 100).toFixed(2)) : 0;
  const posR = trades
    .filter((t) => t.rMultiple > 0)
    .reduce((acc, t) => acc + t.rMultiple, 0);
  const negR = Math.abs(
    trades
      .filter((t) => t.rMultiple < 0)
      .reduce((acc, t) => acc + t.rMultiple, 0)
  );

  let profitFactor: number | null = null;
  let profitFactorLabel = 'N/A';
  if (totalTrades > 0 && (posR > 0 || negR > 0)) {
    if (negR === 0) {
      profitFactorLabel = '∞';
    } else {
      profitFactor = Number((posR / negR).toFixed(2));
      profitFactorLabel = profitFactor.toFixed(2);
    }
  }

  const averageR =
    totalTrades > 0
      ? Number(
          (
            trades.reduce((acc, t) => acc + t.rMultiple, 0) / totalTrades
          ).toFixed(2)
        )
      : 0;
  const avgWinR = wins > 0 ? posR / wins : 0;
  const avgLossR = losses > 0 ? negR / losses : 0;
  const winP = totalTrades > 0 ? wins / totalTrades : 0;
  const lossP = totalTrades > 0 ? losses / totalTrades : 0;
  const expectancy = Number((winP * avgWinR - lossP * avgLossR).toFixed(2));
  const netProfitPct = Number(
    (((equity - initialEquity) / initialEquity) * 100).toFixed(2)
  );

  return {
    symbol,
    totalTrades,
    wins,
    losses,
    breakevens,
    winRate,
    profitFactor,
    profitFactorLabel,
    averageR,
    expectancy,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    netProfitPct,
    finalEquity: Number(equity.toFixed(2)),
    trades,
    equityCurve,
  };
}

export function runLocalAutoOptimize(
  mtfCandles: { htf: Candle[]; bias: Candle[]; ltf: Candle[] },
  cfg: Config,
  baseParams: BacktestParams,
  startTime?: number | null,
  endTime?: number | null
): OptimizeResult {
  const effectiveStart = startTime ?? baseParams.startTime ?? null;
  const effectiveEnd = endTime ?? baseParams.endTime ?? null;

  const atrGrid = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0];
  const sensGrid = [5, 8, 10, 12, 15, 18, 20];

  let bestScore = -1;
  let bestParams: BacktestParams = {
    ...baseParams,
    startTime: effectiveStart,
    endTime: effectiveEnd,
  };
  let bestResult = runLocalBacktest(
    mtfCandles,
    cfg,
    bestParams,
    10000,
    1.0,
    effectiveStart,
    effectiveEnd
  );
  let combinationsTested = 0;

  for (const atrMult of atrGrid) {
    for (const sensitivity of sensGrid) {
      combinationsTested++;
      const candidate: BacktestParams = {
        ...baseParams,
        atrMult,
        sensitivity,
        startTime: effectiveStart,
        endTime: effectiveEnd,
      };
      const res = runLocalBacktest(
        mtfCandles,
        cfg,
        candidate,
        10000,
        1.0,
        effectiveStart,
        effectiveEnd
      );
      if (res.totalTrades === 0) continue;

      const pfVal =
        res.profitFactor === null && res.wins > 0
          ? 99
          : res.profitFactor ?? 0;
      const robustness = res.totalTrades >= 2 ? 1.0 : 0.75;
      const score = pfVal * robustness + res.netProfitPct * 0.001;

      if (score > bestScore) {
        bestScore = score;
        bestParams = candidate;
        bestResult = res;
      }
    }
  }

  const bestPfNumeric =
    bestResult.profitFactor === null && bestResult.wins > 0
      ? 99
      : bestResult.profitFactor ?? 0;

  return {
    bestParams,
    bestProfitFactor: Number(bestPfNumeric.toFixed(2)),
    bestNetProfitPct: bestResult.netProfitPct,
    bestTotalTrades: bestResult.totalTrades,
    combinationsTested,
    backtest: bestResult,
  };
}
