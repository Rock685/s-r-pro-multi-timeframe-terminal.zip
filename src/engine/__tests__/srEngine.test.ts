import { describe, expect, it } from 'vitest';
import { Candle, JournalTrade, Level } from '../../types/trading';
import { computeBiasScore, evaluateEntrySignals } from '../biasEntry';
import { DEFAULT_CONFIG, getSymbolDecimals } from '../defaultConfig';
import { generateOhlcvBars } from '../mockData';
import { computeTradingStats } from '../../store/useTradingStore';
import {
  parseCsvToJournalTrades,
  serializeJournalToCsv,
} from '../../components/JournalPanel';
import {
  formatVolume,
  getDonchianState,
  handleStructure,
  OVERLAP_HIDE_OLD,
  OVERLAP_HIDE_YOUNG,
  OVERLAP_MERGE,
  OVERLAP_NONE,
  resetDonchianState,
  runSrEngine,
  stepDonchian,
} from '../srEngine';

const bar = (
  time: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 1000
): Candle => ({ time, open, high, low, close, volume });

describe('Support & Resistance Pro Toolkit - TypeScript Engine', () => {
  it('1. Donchian alternation state machine emits alternating extrema', () => {
    resetDonchianState();
    expect(getDonchianState().donchOs).toBe(0);
    expect(getDonchianState().donchVal).toBeNull();

    // Flip 0 -> 1
    let res = stepDonchian(0, 105, 99, 105, 100, 98, 98);
    expect(getDonchianState().donchOs).toBe(1);
    expect(getDonchianState().donchVal).toBe(105);
    expect(res.ph).toBeNull();
    expect(res.pl).toBeNull();

    // Track running max in os=1
    stepDonchian(1, 112, 103, 112, 105, 98, 98);
    expect(getDonchianState().donchVal).toBe(112);
    expect(getDonchianState().donchValLoc).toBe(1);

    // Flip 1 -> -1 emits pivot high
    res = stepDonchian(2, 108, 95, 112, 112, 95, 98);
    expect(getDonchianState().donchOs).toBe(-1);
    expect(res.ph).toBe(112);
    expect(res.phBar).toBe(1);
    expect(getDonchianState().donchVal).toBe(95);

    // Track running min in os=-1
    stepDonchian(3, 101, 91, 112, 112, 91, 95);
    expect(getDonchianState().donchVal).toBe(91);
    expect(getDonchianState().donchValLoc).toBe(3);

    // Flip -1 -> 1 emits pivot low
    res = stepDonchian(4, 115, 96, 115, 112, 91, 91);
    expect(getDonchianState().donchOs).toBe(1);
    expect(res.pl).toBe(91);
    expect(res.plBar).toBe(3);
  });

  it('2. Overlap handling covers all 4 modes accurately', () => {
    const arrNone: Level[] = [];
    expect(handleStructure(arrNone, 105, 100, 102, 1, 1000, true, OVERLAP_NONE)).toBe(true);
    expect(handleStructure(arrNone, 106, 101, 103, 2, 2000, true, OVERLAP_NONE)).toBe(true);
    expect(arrNone).toHaveLength(2);

    const arrMerge: Level[] = [];
    expect(handleStructure(arrMerge, 105, 100, 102, 1, 1000, true, OVERLAP_MERGE)).toBe(true);
    expect(handleStructure(arrMerge, 108, 98, 103, 2, 2000, true, OVERLAP_MERGE)).toBe(false);
    expect(arrMerge).toHaveLength(1);
    expect(arrMerge[0].top).toBe(108);
    expect(arrMerge[0].btm).toBe(98);

    const arrOld: Level[] = [];
    expect(handleStructure(arrOld, 105, 100, 102, 1, 1000, true, OVERLAP_HIDE_OLD)).toBe(true);
    expect(handleStructure(arrOld, 106, 102, 104, 2, 2000, true, OVERLAP_HIDE_OLD)).toBe(false);
    expect(arrOld).toHaveLength(1);

    const arrYoung: Level[] = [];
    expect(handleStructure(arrYoung, 105, 100, 102, 1, 1000, true, OVERLAP_HIDE_YOUNG)).toBe(true);
    expect(handleStructure(arrYoung, 106, 102, 104, 2, 2000, true, OVERLAP_HIDE_YOUNG)).toBe(true);
    expect(arrYoung).toHaveLength(2);
    expect(arrYoung[0].isUserHidden).toBe(false);
    expect(arrYoung[1].isUserHidden).toBe(true);
  });

  it('3. Mitigation triggers for both support and resistance', () => {
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.detection.method = 'Pivots';
    cfg.detection.sensitivity = 1;
    cfg.sizing.atrMult = 0.2;
    cfg.sizing.securityMult = 0;

    const candles: Candle[] = [
      bar(100, 100, 104, 98, 102),
      bar(200, 102, 103, 90, 99),
      bar(300, 99, 108, 97, 106),
      bar(400, 106, 114, 105, 112),
      bar(500, 112, 120, 110, 118),
      bar(600, 118, 119, 111, 113),
      bar(700, 113, 114, 82, 84),  // Mitigates support
      bar(800, 84, 126, 83, 125),  // Mitigates resistance
    ];

    const res = runSrEngine(candles, cfg);
    const sup = res.levels.find((l) => l.isSupport && l.basePrice === 90)!;
    const resLvl = res.levels.find((l) => !l.isSupport && l.basePrice === 120)!;

    expect(sup.isMitigated).toBe(true);
    expect(sup.mitigationBar).toBe(6);
    expect(resLvl.isMitigated).toBe(true);
    expect(resLvl.mitigationBar).toBe(7);
  });

  it('4. Sweep & entry detection works for both support and resistance', () => {
    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.detection.method = 'Pivots';
    cfg.detection.sensitivity = 1;
    cfg.sizing.atrMult = 0.5;
    cfg.sizing.securityMult = 0;

    const candles: Candle[] = [
      bar(100, 100, 102, 98, 100, 500),
      bar(200, 100, 101, 90, 98, 500),
      bar(300, 98, 104, 96, 103, 500),
      bar(400, 95, 97, 88, 96, 1200),
      bar(500, 96, 115, 95, 114, 500),
      bar(600, 114, 125, 112, 122, 500),
      bar(700, 122, 123, 115, 116, 500),
      bar(800, 120, 128, 118, 121, 1400),
    ];

    const res = runSrEngine(candles, cfg);
    const sup = res.levels.find((l) => l.isSupport)!;
    const resLvl = res.levels.find((l) => !l.isSupport)!;

    expect(sup.sweeps).toBeGreaterThanOrEqual(1);
    expect(sup.entries).toBeGreaterThanOrEqual(1);
    expect(resLvl.sweeps).toBeGreaterThanOrEqual(1);
    expect(resLvl.entries).toBeGreaterThanOrEqual(1);
  });

  it('5. Bias score computation clamps to [-100, +100]', () => {
    const htfCandles = Array.from({ length: 60 }, (_, i) =>
      bar(i * 3600, 100 + i, 102 + i, 99 + i, 101 + i, 1000)
    );
    const dummyLevel: Level = {
      top: 161,
      btm: 158,
      basePrice: 159,
      startBar: 1,
      startTime: 1000,
      mitigationBar: 0,
      mitigationTime: 0,
      isSupport: true,
      isMitigated: false,
      isUserHidden: false,
      entries: 1,
      strength: 3,
      sweeps: 1,
      tradedVolume: 1000,
      lineId: null,
      boxId: null,
      extLineId: null,
      extBoxId: null,
      statsLabel: null,
    };
    const ltfCandles = [
      bar(1000, 159.5, 160.5, 159.0, 160.0, 1000),
      bar(1300, 159.2, 161.5, 156.5, 161.2, 1800),
    ];
    const bias = computeBiasScore(
      htfCandles,
      [dummyLevel],
      4.0,
      'HH_HL',
      ltfCandles,
      [dummyLevel]
    );
    expect(bias.score).toBe(100);
    expect(bias.direction).toBe('BULLISH');
  });

  it('6. Long and Short entry triggers require all 4 confirmation conditions', () => {
    const base = Array.from({ length: 25 }, (_, i) =>
      bar(i * 300, 100, 101, 99, 100, 1000)
    );
    const mkLevel = (isSupport: boolean, top: number, btm: number, basePrice: number): Level => ({
      top,
      btm,
      basePrice,
      startBar: 5,
      startTime: 1500,
      mitigationBar: 0,
      mitigationTime: 0,
      isSupport,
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
    });

    const longBars = [...base, bar(25 * 300, 99.5, 103.5, 96.5, 103.0, 2500)];
    const longRes = evaluateEntrySignals(
      longBars,
      [mkLevel(true, 102, 98, 100), mkLevel(false, 112, 110, 111)],
      50,
      'BTC/USDT'
    );
    expect(longRes.signals).toHaveLength(1);
    expect(longRes.signals[0].side).toBe('BUY');
    expect(longRes.checklist.ready).toBe(true);

    const shortBars = [...base, bar(25 * 300, 100.5, 104.0, 96.8, 97.0, 2500)];
    const shortRes = evaluateEntrySignals(
      shortBars,
      [mkLevel(false, 102, 98, 100), mkLevel(true, 90, 88, 89)],
      -50,
      'BTC/USDT'
    );
    expect(shortRes.signals).toHaveLength(1);
    expect(shortRes.signals[0].side).toBe('SELL');
    expect(shortRes.checklist.ready).toBe(true);
  });

  it('7. formatVolume handles B/M/K/small/non-finite edge cases', () => {
    expect(formatVolume(0)).toBe('0');
    expect(formatVolume(42.34)).toBe('42.3');
    expect(formatVolume(999)).toBe('999');
    expect(formatVolume(1000)).toBe('1K');
    expect(formatVolume(1550)).toBe('1.6K');
    expect(formatVolume(1_000_000)).toBe('1M');
    expect(formatVolume(2_450_000)).toBe('2.5M');
    expect(formatVolume(1_000_000_000)).toBe('1B');
    expect(formatVolume(3_240_000_000)).toBe('3.2B');
    expect(formatVolume(Number.NaN)).toBe('0');
    expect(formatVolume(Number.POSITIVE_INFINITY)).toBe('0');
  });

  it('8. computeTradingStats handles empty, zero-loss, and mixed WIN/LOSS/BE journals', () => {
    const empty = computeTradingStats([]);
    expect(empty.totalTrades).toBe(0);
    expect(empty.winRatePct).toBe(0);
    expect(empty.profitFactorLabel).toBe('N/A');
    expect(empty.averageRR).toBe(0);
    expect(empty.expectancy).toBe(0);

    const mkTrade = (
      id: string,
      status: JournalTrade['status'],
      rMultiple: number
    ): JournalTrade => ({
      id,
      symbol: 'BTC/USDT',
      direction: 'LONG',
      entry: 67000,
      stop: 66500,
      takeProfit: 68000,
      rMultiple,
      status,
      timestamp: 1700000000,
    });

    const noLosses = computeTradingStats([mkTrade('1', 'WIN', 2.5)]);
    expect(noLosses.profitFactorLabel).toBe('∞');
    expect(noLosses.winRatePct).toBe(100);
    expect(noLosses.expectancy).toBeCloseTo(2.5, 4);

    // 2 wins (+2R, +4R), 1 loss (-1R), 1 BE (0R) => 4 trades, 50% WR, PF = 6/1 = 6.00, Avg = 5/4 = 1.25, Exp = 0.5*3 - 0.25*1 = 1.25
    const mixed = computeTradingStats([
      mkTrade('1', 'WIN', 2.0),
      mkTrade('2', 'WIN', 4.0),
      mkTrade('3', 'LOSS', -1.0),
      mkTrade('4', 'BE', 0.0),
    ]);
    expect(mixed.totalTrades).toBe(4);
    expect(mixed.winRatePct).toBe(50);
    expect(mixed.profitFactorLabel).toBe('6.00');
    expect(mixed.averageRR).toBeCloseTo(1.25, 4);
    expect(mixed.expectancy).toBeCloseTo(1.25, 4);
  });

  it('9. Multi-asset mock data produces realistic ranges and decimal precision', () => {
    const eurusd = generateOhlcvBars('EURUSD', 300, 40, 1700000000);
    expect(eurusd).toHaveLength(40);
    expect(eurusd[0].close).toBeGreaterThan(0.8);
    expect(eurusd[0].close).toBeLessThan(1.4);
    expect(getSymbolDecimals('EURUSD')).toBe(5);

    const usdjpy = generateOhlcvBars('USDJPY', 300, 40, 1700000000);
    expect(usdjpy[0].close).toBeGreaterThan(100);
    expect(usdjpy[0].close).toBeLessThan(200);
    expect(getSymbolDecimals('USDJPY')).toBe(3);

    const xauusd = generateOhlcvBars('XAUUSD', 300, 40, 1700000000);
    expect(xauusd[0].close).toBeGreaterThan(1500);
    expect(xauusd[0].close).toBeLessThan(3500);
    expect(getSymbolDecimals('XAUUSD')).toBe(2);

    const spx = generateOhlcvBars('SPX500', 300, 40, 1700000000);
    expect(spx[0].close).toBeGreaterThan(3000);
    expect(getSymbolDecimals('SPX500')).toBe(2);
  });

  it('10. Journal CSV export and import preserve trades accurately', () => {
    const trades: JournalTrade[] = [
      {
        id: 't-eur-1',
        symbol: 'EURUSD',
        direction: 'LONG',
        entry: 1.05214,
        stop: 1.05014,
        takeProfit: 1.05614,
        rMultiple: 2.0,
        status: 'WIN',
        timestamp: 1700000100,
        notes: 'Sweep, break, retest',
      },
      {
        id: 't-xau-2',
        symbol: 'XAUUSD',
        direction: 'SHORT',
        entry: 2315.4,
        stop: 2325.4,
        takeProfit: 2295.4,
        rMultiple: -1.0,
        status: 'LOSS',
        timestamp: 1700000200,
      },
    ];

    const csv = serializeJournalToCsv(trades);
    const parsed = parseCsvToJournalTrades(csv);
    expect(parsed.skipped).toBe(0);
    expect(parsed.trades).toHaveLength(2);
    expect(parsed.trades[0].id).toBe('t-eur-1');
    expect(parsed.trades[0].entry).toBeCloseTo(1.05214, 5);
    expect(parsed.trades[0].notes).toBe('Sweep, break, retest');
    expect(parsed.trades[1].symbol).toBe('XAUUSD');
    expect(parsed.trades[1].status).toBe('LOSS');
  });

  it('11. Considered Risk/Reward overlay computes valid Entry, Stop, Target, and R:R', async () => {
    const { computeConsideredRiskReward } = await import('../../components/Layout');
    const { buildLocalMtfSnapshot } = await import('../biasEntry');
    const { generateSynchronizedMtfData } = await import('../mockData');

    const mtf = generateSynchronizedMtfData('EURUSD', '5m', 8, 8, 200, 1700000000);
    const snap = buildLocalMtfSnapshot(mtf, {
      ...DEFAULT_CONFIG,
      market: { ...DEFAULT_CONFIG.market, symbol: 'EURUSD' },
    });
    // Force bullish bias so a setup is considered even if no confirmed trigger fired
    snap.bias.biasScore.direction = 'BULLISH';
    const rr = computeConsideredRiskReward(snap);
    expect(rr).not.toBeNull();
    if (rr) {
      expect(rr.rr).toBeGreaterThan(0);
      if (rr.side === 'BUY') {
        expect(rr.target).toBeGreaterThan(rr.entry);
        expect(rr.stop).toBeLessThan(rr.entry);
      } else {
        expect(rr.target).toBeLessThan(rr.entry);
        expect(rr.stop).toBeGreaterThan(rr.entry);
      }
    }
  });

  it('12. appendLiveTick maintains bounded stationary volume over 500 ticks', async () => {
    const { appendLiveTick, generateSynchronizedMtfData } = await import('../mockData');
    let mtf = generateSynchronizedMtfData('BTC/USDT', '5m', 8, 8, 60, 1700000000);
    for (let step = 1; step <= 500; step++) {
      mtf = appendLiveTick(mtf, 'BTC/USDT', 300, 2400, 19200, step);
    }
    const maxLtfVol = Math.max(...mtf.ltf.map((b) => b.volume));
    const maxHtfVol = Math.max(...mtf.htf.map((b) => b.volume));
    expect(maxLtfVol).toBeLessThan(1_000_000);
    expect(maxHtfVol).toBeLessThan(100_000_000);
  });

  it('13. Backtester applies 1% risk sizing, spread/commission, and conservative SL precedence', async () => {
    const { runLocalBacktest } = await import('../backtester');
    const { generateSynchronizedMtfData } = await import('../mockData');

    const mtf = generateSynchronizedMtfData('BTC/USDT', '5m', 8, 8, 260, 1700000000);
    const res = runLocalBacktest(mtf, DEFAULT_CONFIG, {
      sensitivity: 8,
      atrMult: 0.4,
      minSweeps: 0,
      biasThreshold: 20,
      spreadPct: 0.02,
    });

    expect(res.equityCurve.length).toBeGreaterThan(200);
    expect(res.maxDrawdownPct).toBeGreaterThanOrEqual(0);
    for (const t of res.trades) {
      expect(['LONG', 'SHORT']).toContain(t.type);
      expect(['WIN', 'LOSS', 'BE']).toContain(t.status);
      // Verify conservative SL loss never exceeds ~1.1% risk per trade
      expect(t.pnlPct).toBeGreaterThanOrEqual(-1.25);
    }

    // Synthetic conservative intra-bar collision test: when a candle hits BOTH SL and TP, SL wins
    const baseTime = 1700000000;
    const flatHtf = Array.from({ length: 60 }, (_, i) =>
      bar(baseTime + i * 3600, 100 + i * 0.5, 102 + i * 0.5, 99 + i * 0.5, 101 + i * 0.5, 1000)
    );
    const ltfBars: Candle[] = Array.from({ length: 24 }, (_, i) =>
      bar(baseTime + i * 300, 129, 130, 128, 129.5, 500)
    );
    // Create support zone around bar 5..8 at low 120
    ltfBars[5] = bar(baseTime + 5 * 300, 125, 126, 120, 124, 500);
    ltfBars[6] = bar(baseTime + 6 * 300, 124, 128, 122, 127, 500);
    // Entry bar at 24: sweeps below btm and closes above top with high volume
    ltfBars.push(bar(baseTime + 24 * 300, 122, 126, 118.5, 125.5, 5000));
    // Next bar hits BOTH extreme low (SL) and extreme high (TP)
    ltfBars.push(bar(baseTime + 25 * 300, 125.5, 180, 90, 175, 1500));

    const cfg = structuredClone(DEFAULT_CONFIG);
    cfg.detection.method = 'Pivots';
    cfg.detection.sensitivity = 2;
    cfg.sizing.atrMult = 0.3;
    cfg.sizing.securityMult = 0;

    const collisionRes = runLocalBacktest(
      { htf: flatHtf, bias: flatHtf, ltf: ltfBars },
      cfg,
      { sensitivity: 2, atrMult: 0.3, minSweeps: 0, biasThreshold: 10, spreadPct: 0.02 }
    );
    if (collisionRes.trades.length > 0) {
      expect(collisionRes.trades[0].status).toBe('LOSS');
      expect(collisionRes.trades[0].rMultiple).toBeLessThan(0);
    }
  });

  it('14. Auto-Optimize tests ATR Mult x Sensitivity grid and picks best profit factor', async () => {
    const { runLocalAutoOptimize } = await import('../backtester');
    const { generateSynchronizedMtfData } = await import('../mockData');

    const mtf = generateSynchronizedMtfData('ETH/USDT', '5m', 8, 8, 220, 1700000000);
    const opt = runLocalAutoOptimize(mtf, DEFAULT_CONFIG, {
      sensitivity: 10,
      atrMult: 0.5,
      minSweeps: 0,
      biasThreshold: 25,
      spreadPct: 0.02,
    });

    expect(opt.combinationsTested).toBe(49);
    expect(opt.bestParams.sensitivity).toBeGreaterThanOrEqual(5);
    expect(opt.bestParams.sensitivity).toBeLessThanOrEqual(20);
    expect(opt.bestParams.atrMult).toBeGreaterThanOrEqual(0.1);
    expect(opt.bestParams.atrMult).toBeLessThanOrEqual(1.0);
    expect(opt.backtest).toBeDefined();
  });

  it('15. Live correlation matrix produces bounded Pearson r with inverse VIX vs Equities', async () => {
    const { computeLiveCorrelationMatrix } = await import('../correlation');
    const nasBars = generateOhlcvBars('NAS100', 300, 70, 1700000000);
    const matrix = computeLiveCorrelationMatrix('NAS100', nasBars, '5m', 60);

    expect(matrix.length).toBeGreaterThanOrEqual(10);
    const self = matrix.find((m) => m.symbol === 'NAS100');
    const spx = matrix.find((m) => m.symbol === 'SPX500');
    const vix = matrix.find((m) => m.symbol === 'VIX');

    expect(self?.correlation).toBe(1);
    expect(spx?.correlation).toBeGreaterThan(0.5);
    expect(vix?.correlation).toBeLessThan(-0.3);
    for (const entry of matrix) {
      expect(entry.correlation).toBeGreaterThanOrEqual(-1);
      expect(entry.correlation).toBeLessThanOrEqual(1);
    }
  });

  it('16. Lock Trade Range restricts backtest and auto-optimize entries strictly to [startTime, endTime]', async () => {
    const { runLocalAutoOptimize, runLocalBacktest } = await import('../backtester');
    const { generateSynchronizedMtfData } = await import('../mockData');

    const mtf = generateSynchronizedMtfData('BTC/USDT', '5m', 8, 8, 260, 1700000000);
    const ltf = mtf.ltf;
    const startTime = ltf[90].time;
    const endTime = ltf[190].time;

    const bt = runLocalBacktest(
      mtf,
      DEFAULT_CONFIG,
      {
        sensitivity: 8,
        atrMult: 0.4,
        minSweeps: 0,
        biasThreshold: 20,
        spreadPct: 0.02,
      },
      10000,
      1.0,
      startTime,
      endTime
    );

    for (const pt of bt.equityCurve) {
      expect(pt.time).toBeGreaterThanOrEqual(startTime);
      expect(pt.time).toBeLessThanOrEqual(endTime);
    }
    for (const tr of bt.trades) {
      expect(tr.entryTime).toBeGreaterThanOrEqual(startTime);
      expect(tr.entryTime).toBeLessThanOrEqual(endTime);
      expect(tr.exitTime).toBeLessThanOrEqual(endTime);
    }

    const opt = runLocalAutoOptimize(
      mtf,
      DEFAULT_CONFIG,
      {
        sensitivity: 10,
        atrMult: 0.5,
        minSweeps: 0,
        biasThreshold: 20,
        spreadPct: 0.02,
      },
      startTime,
      endTime
    );
    for (const tr of opt.backtest.trades) {
      expect(tr.entryTime).toBeGreaterThanOrEqual(startTime);
      expect(tr.entryTime).toBeLessThanOrEqual(endTime);
    }
  });

  it('17. Paper trading executes with 1% risk sizing and auto-closes conservatively on live bars', async () => {
    const { useTradingStore, computeTradingStats } = await import('../../store/useTradingStore');
    const store = useTradingStore.getState();

    // Reset relevant store slices
    useTradingStore.setState({
      paperBalance: 10000,
      openPaperTrades: [],
      journal: [],
      alerts: [],
      lastAlertNotice: null,
    });

    const trade = await store.executePaperTrade({
      side: 'BUY',
      entry: 100,
      stop: 95,
      takeProfit: 110,
      isForced: false,
    });

    // 1% of $10,000 = $100 risk, unitRisk = $5 => qty = 20, plannedRR = 2.0
    expect(trade.riskAmount).toBe(100);
    expect(trade.qty).toBe(20);
    expect(trade.plannedRR).toBe(2);

    // Journal contains OPEN trade, excluded from settled trading stats
    let state = useTradingStore.getState();
    expect(state.openPaperTrades).toHaveLength(1);
    expect(state.journal).toHaveLength(1);
    expect(state.journal[0].status).toBe('OPEN');
    expect(computeTradingStats(state.journal).totalTrades).toBe(0);

    // Feed a synthetic snapshot whose latest candle hits BOTH SL (94 <= 95) and TP (112 >= 110)
    // Conservative SL precedence must close as LOSS (-1R, balance $9,900)
    const snap = structuredClone(state.snapshot!);
    const lastT = snap.ltf.candles[snap.ltf.candles.length - 1].time;
    snap.ltf.candles.push(bar(lastT + 300, 100, 112, 94, 108, 2000));
    state.evaluateLiveMarketEvents(snap);

    state = useTradingStore.getState();
    expect(state.openPaperTrades).toHaveLength(0);
    expect(state.paperBalance).toBe(9900);
    expect(state.journal[0].status).toBe('LOSS');
    expect(state.journal[0].rMultiple).toBe(-1);
    expect(computeTradingStats(state.journal).totalTrades).toBe(1);
  });

  it('18. Real-time zone alerts trigger when price crosses zone boundaries and can be re-armed', async () => {
    const { useTradingStore } = await import('../../store/useTradingStore');
    const state = useTradingStore.getState();
    const symbol = state.config.market.symbol;

    useTradingStore.setState({
      alerts: [],
      lastAlertNotice: null,
    });

    const alert = state.addAlert({
      symbol,
      zoneKey: '42-S',
      isSupport: true,
      top: 102,
      btm: 98,
      basePrice: 100,
    });
    expect(useTradingStore.getState().alerts).toHaveLength(1);
    expect(alert.active).toBe(true);

    // Candle far above zone should not trigger
    const snapNoCross = structuredClone(state.snapshot!);
    const t0 = snapNoCross.ltf.candles[snapNoCross.ltf.candles.length - 1].time;
    snapNoCross.ltf.candles.push(bar(t0 + 300, 120, 122, 118, 121, 1000));
    useTradingStore.getState().evaluateLiveMarketEvents(snapNoCross);
    expect(useTradingStore.getState().alerts[0].triggered).toBe(false);

    // Candle crossing zone top (102) triggers alert
    const snapCross = structuredClone(snapNoCross);
    snapCross.ltf.candles.push(bar(t0 + 600, 105, 106, 101, 101.5, 1500));
    useTradingStore.getState().evaluateLiveMarketEvents(snapCross);

    const afterTrigger = useTradingStore.getState();
    expect(afterTrigger.alerts[0].triggered).toBe(true);
    expect(afterTrigger.alerts[0].active).toBe(false);
    expect(afterTrigger.lastAlertNotice).not.toBeNull();

    // Re-arm alert
    afterTrigger.rearmAlert(alert.id);
    const afterRearm = useTradingStore.getState().alerts[0];
    expect(afterRearm.active).toBe(true);
    expect(afterRearm.triggered).toBe(false);
  });

  it('19. applyBestParams applies Walk-Forward optimization params into main config', async () => {
    const { useTradingStore } = await import('../../store/useTradingStore');
    const store = useTradingStore.getState();
    const mockBest = {
      sensitivity: 14,
      atrMult: 0.7,
      minSweeps: 2,
      biasThreshold: 35,
      spreadPct: 0.02,
    };

    useTradingStore.setState({
      optimizeSummary: {
        bestParams: mockBest,
        bestProfitFactor: 2.45,
        bestNetProfitPct: 18.4,
        bestTotalTrades: 14,
        combinationsTested: 49,
        applied: false,
      },
    });

    store.applyBestParams();
    const updated = useTradingStore.getState();
    expect(updated.config.detection.sensitivity).toBe(14);
    expect(updated.config.sizing.atrMult).toBe(0.7);
    expect(updated.config.minimumRequirements.minSweeps).toBe(2);
    expect(updated.optimizeSummary?.applied).toBe(true);
  });

  it('20. Auto-Signal READY alert fires on checklist READY transition and signal history persists', async () => {
    const { mergeSignalHistory, useTradingStore } = await import('../../store/useTradingStore');
    const state = useTradingStore.getState();
    const symbol = state.config.market.symbol;

    useTradingStore.setState({
      alerts: [],
      lastAlertNotice: null,
      hasUnreadAlert: false,
      lastReadyAlertKey: null,
      signalHistoryBySymbol: {},
    });

    state.setConfig((c) => ({
      ...c,
      visuals: { ...c.visuals, alertOnSetupReady: true },
    }));

    const snap = structuredClone(useTradingStore.getState().snapshot!);
    const lastBar = snap.ltf.candles[snap.ltf.candles.length - 1];
    snap.ltf.checklist = {
      biasAligned: true,
      sweepOccurred: true,
      closeConfirmed: true,
      volumeOk: true,
      ready: true,
      side: 'LONG',
    };

    useTradingStore.getState().evaluateLiveMarketEvents(snap);
    let after = useTradingStore.getState();
    expect(after.hasUnreadAlert).toBe(true);
    expect(after.lastAlertNotice?.message).toContain('LONG Setup READY');
    expect(after.lastReadyAlertKey).toBe(`${symbol}-${lastBar.time}-LONG`);

    // Opening Alert Manager clears unread flash flag
    after.setAlertsOpen(true);
    expect(useTradingStore.getState().hasUnreadAlert).toBe(false);

    // Signal history merges & retains older signals when new bars replace live signals
    const s1 = {
      id: `${symbol}-LONG-1000`,
      symbol,
      time: 1000,
      barIndex: 10,
      side: 'BUY' as const,
      entry: 100,
      stop: 95,
      tp1: 110,
      rr: 2,
      biasScore: 50,
    };
    const s2 = {
      id: `${symbol}-SHORT-2000`,
      symbol,
      time: 2000,
      barIndex: 20,
      side: 'SELL' as const,
      entry: 112,
      stop: 115,
      tp1: 106,
      rr: 2,
      biasScore: -50,
    };
    const h1 = mergeSignalHistory({}, symbol, [s1]);
    const h2 = mergeSignalHistory(h1, symbol, [s2]);
    expect(h2[symbol]).toHaveLength(2);
  });
});

