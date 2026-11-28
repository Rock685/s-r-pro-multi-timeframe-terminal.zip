import { create } from 'zustand';
import {
  createJSONStorage,
  persist,
  StateStorage,
} from 'zustand/middleware';
import {
  runLocalAutoOptimize,
  runLocalBacktest,
} from '../engine/backtester';
import { buildLocalMtfSnapshot } from '../engine/biasEntry';
import { DEFAULT_CONFIG, getSymbolDecimals } from '../engine/defaultConfig';
import {
  appendLiveTick,
  generateSynchronizedMtfData,
  parseTimeframeSeconds,
} from '../engine/mockData';
import {
  BacktestParams,
  BacktestResult,
  Candle,
  Config,
  EntrySignal,
  JournalTrade,
  LayoutMode,
  LockedRange,
  MtfSnapshot,
  OptimizeResult,
  PaperTrade,
  PriceAlert,
  TradeStatus,
  TradingPerformanceStats,
} from '../types/trading';

export const DEFAULT_BACKTEST_PARAMS: BacktestParams = {
  sensitivity: 10.0,
  atrMult: 0.5,
  minSweeps: 0,
  biasThreshold: 30,
  spreadPct: 0.02,
};

export type PaneId = 'htf' | 'bias' | 'ltf';

const memoryStorageFallback = new Map<string, string>();
const safeLocalStorage: StateStorage = {
  getItem: (name) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(name);
      }
    } catch {
      // Fallback to in-memory map
    }
    return memoryStorageFallback.get(name) ?? null;
  },
  setItem: (name, value) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(name, value);
        return;
      }
    } catch {
      // Ignore quota errors
    }
    memoryStorageFallback.set(name, value);
  },
  removeItem: (name) => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(name);
        return;
      }
    } catch {
      // Ignore
    }
    memoryStorageFallback.delete(name);
  },
};

export function playAlertBeep(isSupport: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = win.AudioContext || win.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Distinct crystalline two-harmonic 'ping' oscillator
    const oscPrimary = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    oscPrimary.type = 'sine';
    oscHarmonic.type = 'triangle';
    const baseFreq = isSupport ? 987.77 : 783.99; // B5 ping vs G5 ping
    oscPrimary.frequency.setValueAtTime(baseFreq, now);
    oscPrimary.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.08);
    oscHarmonic.frequency.setValueAtTime(baseFreq * 2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.36);

    oscPrimary.connect(gain);
    oscHarmonic.connect(gain);
    gain.connect(ctx.destination);

    oscPrimary.start(now);
    oscHarmonic.start(now);
    oscPrimary.stop(now + 0.38);
    oscHarmonic.stop(now + 0.38);
  } catch {
    // Web Audio may be blocked prior to user interaction
  }
}

export function requestBrowserNotificationPermission(): void {
  try {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'default'
    ) {
      void Notification.requestPermission();
    }
  } catch {
    // Notification API unavailable or blocked
  }
}

export function fireBrowserAlertNotification(
  alert: PriceAlert,
  triggerPrice: number
): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const decimals = getSymbolDecimals(alert.symbol);
    const kind = alert.isSupport ? 'Support' : 'Resistance';
    const prefix = alert.paneLabel ? `${alert.paneLabel} ` : '';
    const title = `S&R Pro Alert · ${alert.symbol}`;
    const body = `${alert.symbol} crossed ${prefix}${kind} at ${triggerPrice.toFixed(decimals)}`;

    if (Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // Notification API unavailable or blocked in embedded context
  }
}

export function fireSetupReadyNotification(
  symbol: string,
  side: 'LONG' | 'SHORT',
  entryPrice: number
): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const decimals = getSymbolDecimals(symbol);
    const title = `Setup READY · ${symbol}`;
    const body = `${symbol} ${side} setup READY at ${entryPrice.toFixed(decimals)}`;
    if (Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // Ignore Notification API errors
  }
}

export function entrySignalToJournalTrade(
  signal: EntrySignal,
  status: TradeStatus = 'WIN'
): JournalTrade {
  const signedR =
    status === 'OPEN'
      ? 0
      : status === 'WIN'
        ? Math.abs(signal.rr)
        : status === 'LOSS'
          ? -1
          : 0;
  return {
    id: signal.id,
    symbol: signal.symbol,
    direction: signal.side === 'BUY' ? 'LONG' : 'SHORT',
    entry: signal.entry,
    stop: signal.stop,
    takeProfit: signal.tp1,
    rMultiple: Number(signedR.toFixed(2)),
    plannedRR: signal.rr,
    status,
    timestamp: signal.time,
    biasScore: signal.biasScore,
    notes: signal.notes,
  };
}

export function computeTradingStats(
  trades: JournalTrade[]
): TradingPerformanceStats {
  const settled = trades.filter((t) => t.status !== 'OPEN');
  const totalTrades = settled.length;
  if (totalTrades === 0) {
    return {
      totalTrades: 0,
      wins: 0,
      losses: 0,
      breakevens: 0,
      winRatePct: 0,
      profitFactor: null,
      profitFactorLabel: 'N/A',
      averageRR: 0,
      expectancy: 0,
    };
  }

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  let positiveRSum = 0;
  let negativeRSum = 0;
  let totalRSum = 0;
  let winRSum = 0;
  let lossRSum = 0;

  for (const t of settled) {
    const r = Number.isFinite(t.rMultiple) ? t.rMultiple : 0;
    totalRSum += r;

    if (r > 0) positiveRSum += r;
    else if (r < 0) negativeRSum += r;

    if (t.status === 'WIN') {
      wins += 1;
      winRSum += Math.max(0, r);
    } else if (t.status === 'LOSS') {
      losses += 1;
      lossRSum += Math.abs(r < 0 ? r : -1);
    } else {
      breakevens += 1;
    }
  }

  const winRate = wins / totalTrades;
  const lossRate = losses / totalTrades;
  const winRatePct = winRate * 100;

  const absNegR = Math.abs(negativeRSum);
  let profitFactor: number | null = null;
  let profitFactorLabel = 'N/A';

  if (absNegR > 0) {
    profitFactor = positiveRSum / absNegR;
    profitFactorLabel = profitFactor.toFixed(2);
  } else if (positiveRSum > 0) {
    profitFactor = null;
    profitFactorLabel = '∞';
  }

  const averageRR = totalRSum / totalTrades;
  const avgWinR = wins > 0 ? winRSum / wins : 0;
  const avgLossR = losses > 0 ? lossRSum / losses : 0;
  const expectancy = winRate * avgWinR - lossRate * avgLossR;

  return {
    totalTrades,
    wins,
    losses,
    breakevens,
    winRatePct,
    profitFactor,
    profitFactorLabel,
    averageRR,
    expectancy,
  };
}

export interface ExecutePaperTradeInput {
  side: 'BUY' | 'SELL';
  entry: number;
  stop: number;
  takeProfit: number;
  biasScore?: number;
  isForced?: boolean;
  notes?: string;
}

export interface AlertNotice {
  id: string;
  symbol: string;
  message: string;
  isSupport: boolean;
  timestamp: number;
}

interface TradingState {
  config: Config;
  snapshot: MtfSnapshot | null;
  layoutMode: LayoutMode;
  crosshairSync: boolean;
  zoomSync: boolean;
  projectHtfZones: boolean;
  hoveredTime: number | null;
  hoverSourcePane: PaneId | null;
  visibleTimeRange: { from: number; to: number } | null;
  rangeSourcePane: PaneId | null;
  feedMode: 'websocket' | 'local';
  isPaused: boolean;
  journal: JournalTrade[];
  paperBalance: number;
  openPaperTrades: PaperTrade[];
  signalHistoryBySymbol: Record<string, EntrySignal[]>;
  alerts: PriceAlert[];
  lastAlertNotice: AlertNotice | null;
  hasUnreadAlert: boolean;
  lastReadyAlertKey: string | null;
  settingsOpen: boolean;
  settingsModalOpen: boolean;
  journalOpen: boolean;
  alertsOpen: boolean;
  statsSidebarOpen: boolean;
  rrToolEnabled: boolean;
  strategyTesterOpen: boolean;
  correlationOpen: boolean;
  showBacktestTrades: boolean;
  lockedRange: LockedRange;
  backtestParams: BacktestParams;
  backtestResult: BacktestResult | null;
  optimizeSummary: {
    bestParams: BacktestParams;
    bestProfitFactor: number;
    bestNetProfitPct: number;
    bestTotalTrades: number;
    combinationsTested: number;
    applied: boolean;
  } | null;
  isBacktesting: boolean;
  isOptimizing: boolean;

  setConfig: (updater: (prev: Config) => Config) => void;
  resetConfig: () => void;
  setLayoutMode: (mode: LayoutMode) => void;
  toggleCrosshairSync: () => void;
  toggleZoomSync: () => void;
  toggleProjectHtfZones: () => void;
  setCrosshair: (time: number | null, source: PaneId) => void;
  setVisibleTimeRange: (
    range: { from: number; to: number } | null,
    source: PaneId
  ) => void;
  togglePaused: () => void;
  setSettingsOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setJournalOpen: (open: boolean) => void;
  setAlertsOpen: (open: boolean) => void;
  toggleStatsSidebar: () => void;
  setStatsSidebarOpen: (open: boolean) => void;
  toggleRrTool: () => void;
  toggleStrategyTester: () => void;
  setStrategyTesterOpen: (open: boolean) => void;
  setCorrelationOpen: (open: boolean) => void;
  toggleShowBacktestTrades: () => void;
  setLockedRange: (next: LockedRange) => void;
  resetLockedRange: () => void;
  setBacktestParams: (
    updater: (prev: BacktestParams) => BacktestParams
  ) => void;
  runBacktest: () => Promise<void>;
  autoOptimize: () => Promise<void>;
  applyBestParams: () => void;
  executePaperTrade: (input: ExecutePaperTradeInput) => Promise<PaperTrade>;
  closePaperTrade: (
    tradeId: string,
    exitPrice: number,
    forcedStatus?: TradeStatus
  ) => void;
  addAlert: (input: {
    symbol: string;
    zoneKey: string;
    paneLabel?: string;
    isSupport: boolean;
    top: number;
    btm: number;
    basePrice: number;
  }) => PriceAlert;
  removeAlert: (id: string) => void;
  rearmAlert: (id: string) => void;
  clearTriggeredAlerts: () => void;
  dismissAlertNotice: () => void;
  clearUnreadAlert: () => void;
  evaluateLiveMarketEvents: (snap: MtfSnapshot) => void;
  saveSignalToJournal: (
    signal: EntrySignal,
    status?: TradeStatus
  ) => Promise<void>;
  addJournalTrade: (trade: JournalTrade) => void;
  importJournalTrades: (trades: JournalTrade[]) => void;
  updateJournalTradeStatus: (
    id: string,
    status: TradeStatus,
    rMultiple?: number
  ) => void;
  removeJournalTrade: (id: string) => void;
  startFeed: () => () => void;
}

let wsInstance: WebSocket | null = null;
let localMtfCache: { htf: Candle[]; bias: Candle[]; ltf: Candle[] } | null = null;
let tickCounter = 0;

export function mergeSignalHistory(
  historyMap: Record<string, EntrySignal[]>,
  symbol: string,
  incoming: EntrySignal[]
): Record<string, EntrySignal[]> {
  if (incoming.length === 0) return historyMap;
  const existing = historyMap[symbol] ?? [];
  const byId = new Map<string, EntrySignal>();
  for (const sig of existing) {
    byId.set(sig.id, sig);
  }
  let changed = false;
  for (const sig of incoming) {
    if (!byId.has(sig.id)) {
      changed = true;
    }
    byId.set(sig.id, sig);
  }
  if (!changed && existing.length === byId.size) return historyMap;
  const merged = Array.from(byId.values())
    .sort((a, b) => a.time - b.time)
    .slice(-60);
  return {
    ...historyMap,
    [symbol]: merged,
  };
}

function recomputeLocal(config: Config, resetData: boolean): MtfSnapshot {
  if (resetData || !localMtfCache) {
    localMtfCache = generateSynchronizedMtfData(
      config.market.symbol,
      config.market.baseLtfTimeframe,
      config.market.biasMultiplier,
      config.market.htfMultiplier,
      config.market.barsPerPane
    );
  }
  return buildLocalMtfSnapshot(localMtfCache, config);
}

export const useTradingStore = create<TradingState>()(
  persist(
    (set, get) => ({
      config: DEFAULT_CONFIG,
      snapshot: recomputeLocal(DEFAULT_CONFIG, true),
      layoutMode: 'side-by-side',
      crosshairSync: true,
      zoomSync: true,
      projectHtfZones: true,
      hoveredTime: null,
      hoverSourcePane: null,
      visibleTimeRange: null,
      rangeSourcePane: null,
      feedMode: 'local',
      isPaused: false,
      journal: [],
      paperBalance: 10000,
      openPaperTrades: [],
      signalHistoryBySymbol: {},
      alerts: [],
      lastAlertNotice: null,
      hasUnreadAlert: false,
      lastReadyAlertKey: null,
      settingsOpen: false,
      settingsModalOpen: false,
      journalOpen: false,
      alertsOpen: false,
      statsSidebarOpen: true,
      rrToolEnabled: true,
      strategyTesterOpen: false,
      correlationOpen: false,
      showBacktestTrades: true,
      lockedRange: { enabled: false, startTime: null, endTime: null },
      backtestParams: DEFAULT_BACKTEST_PARAMS,
      backtestResult: null,
      optimizeSummary: null,
      isBacktesting: false,
      isOptimizing: false,

      setConfig: (updater) => {
        const prev = get().config;
        const next = updater(prev);
        const marketChanged =
          prev.market.symbol !== next.market.symbol ||
          prev.market.dataSource !== next.market.dataSource ||
          prev.market.baseLtfTimeframe !== next.market.baseLtfTimeframe ||
          prev.market.biasMultiplier !== next.market.biasMultiplier ||
          prev.market.htfMultiplier !== next.market.htfMultiplier ||
          prev.market.barsPerPane !== next.market.barsPerPane;

        set({
          config: next,
          ...(marketChanged
            ? {
                lockedRange: { enabled: false, startTime: null, endTime: null },
              }
            : {}),
        });

        if (wsInstance && wsInstance.readyState === WebSocket.OPEN) {
          wsInstance.send(JSON.stringify({ type: 'config', config: next }));
        } else {
          const snap = recomputeLocal(next, marketChanged);
          set((s) => ({
            snapshot: snap,
            signalHistoryBySymbol: mergeSignalHistory(
              s.signalHistoryBySymbol,
              snap.symbol,
              snap.ltf.signals
            ),
          }));
        }
      },

      resetConfig: () => {
        get().setConfig(() => structuredClone(DEFAULT_CONFIG));
      },

      setLayoutMode: (mode) => set({ layoutMode: mode }),
      toggleCrosshairSync: () =>
        set((s) => ({ crosshairSync: !s.crosshairSync })),
      toggleZoomSync: () => set((s) => ({ zoomSync: !s.zoomSync })),
      toggleProjectHtfZones: () =>
        set((s) => ({ projectHtfZones: !s.projectHtfZones })),

      setCrosshair: (time, source) =>
        set({
          hoveredTime: time,
          hoverSourcePane: time === null ? null : source,
        }),

      setVisibleTimeRange: (range, source) =>
        set({ visibleTimeRange: range, rangeSourcePane: source }),

      togglePaused: () => set((s) => ({ isPaused: !s.isPaused })),
      setSettingsOpen: (open) => set({ settingsOpen: open }),
      setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
      setJournalOpen: (open) => set({ journalOpen: open }),
      setAlertsOpen: (open) =>
        set((s) => ({
          alertsOpen: open,
          hasUnreadAlert: open ? false : s.hasUnreadAlert,
        })),
      toggleStatsSidebar: () =>
        set((s) => ({ statsSidebarOpen: !s.statsSidebarOpen })),
      setStatsSidebarOpen: (open) => set({ statsSidebarOpen: open }),
      toggleRrTool: () => set((s) => ({ rrToolEnabled: !s.rrToolEnabled })),
      toggleStrategyTester: () =>
        set((s) => ({ strategyTesterOpen: !s.strategyTesterOpen })),
      setStrategyTesterOpen: (open) => set({ strategyTesterOpen: open }),
      setCorrelationOpen: (open) => set({ correlationOpen: open }),
      toggleShowBacktestTrades: () =>
        set((s) => ({ showBacktestTrades: !s.showBacktestTrades })),

      setLockedRange: (next) => set({ lockedRange: next }),
      resetLockedRange: () =>
        set({ lockedRange: { enabled: false, startTime: null, endTime: null } }),

      setBacktestParams: (updater) => {
        const prev = get().backtestParams;
        const next = updater(prev);
        set({ backtestParams: next });
        get().setConfig((c) => ({
          ...c,
          detection: { ...c.detection, sensitivity: next.sensitivity },
          sizing: { ...c.sizing, atrMult: next.atrMult },
          minimumRequirements: {
            ...c.minimumRequirements,
            minSweeps: next.minSweeps,
          },
        }));
      },

      runBacktest: async () => {
        const { config, backtestParams, lockedRange } = get();
        const startTime = lockedRange.enabled ? lockedRange.startTime : null;
        const endTime = lockedRange.enabled ? lockedRange.endTime : null;
        const payloadParams: BacktestParams = {
          ...backtestParams,
          startTime,
          endTime,
        };

        set({ isBacktesting: true });
        let result: BacktestResult | null = null;
        try {
          const res = await fetch('/api/backtest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              config,
              params: payloadParams,
              start_time: startTime,
              end_time: endTime,
            }),
          });
          if (res.ok) {
            result = (await res.json()) as BacktestResult;
          }
        } catch {
          // Fallback to local engine if Python backend is not running
        }

        if (!result) {
          if (!localMtfCache) {
            recomputeLocal(config, true);
          }
          if (localMtfCache) {
            result = runLocalBacktest(
              localMtfCache,
              config,
              payloadParams,
              10000,
              1.0,
              startTime,
              endTime
            );
          }
        }

        set({
          backtestResult: result,
          isBacktesting: false,
          showBacktestTrades: result ? true : get().showBacktestTrades,
        });
      },

      autoOptimize: async () => {
        const { config, backtestParams, lockedRange } = get();
        const startTime = lockedRange.enabled ? lockedRange.startTime : null;
        const endTime = lockedRange.enabled ? lockedRange.endTime : null;
        const payloadParams: BacktestParams = {
          ...backtestParams,
          startTime,
          endTime,
        };

        set({ isOptimizing: true });
        let opt: OptimizeResult | null = null;
        try {
          const res = await fetch('/api/optimize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              config,
              params: payloadParams,
              start_time: startTime,
              end_time: endTime,
            }),
          });
          if (res.ok) {
            opt = (await res.json()) as OptimizeResult;
          }
        } catch {
          // Fallback to local engine if Python backend is not running
        }

        if (!opt) {
          if (!localMtfCache) {
            recomputeLocal(config, true);
          }
          if (localMtfCache) {
            opt = runLocalAutoOptimize(
              localMtfCache,
              config,
              payloadParams,
              startTime,
              endTime
            );
          }
        }

        if (opt) {
          set({
            backtestParams: opt.bestParams,
            backtestResult: opt.backtest,
            optimizeSummary: {
              bestParams: opt.bestParams,
              bestProfitFactor: opt.bestProfitFactor,
              bestNetProfitPct: opt.bestNetProfitPct,
              bestTotalTrades: opt.bestTotalTrades,
              combinationsTested: opt.combinationsTested,
              applied: false,
            },
            showBacktestTrades: true,
            isOptimizing: false,
          });
        } else {
          set({ isOptimizing: false });
        }
      },

      applyBestParams: () => {
        const summary = get().optimizeSummary;
        if (!summary) return;
        const { bestParams } = summary;
        set({
          backtestParams: bestParams,
          optimizeSummary: { ...summary, applied: true },
        });
        get().setConfig((c) => ({
          ...c,
          detection: { ...c.detection, sensitivity: bestParams.sensitivity },
          sizing: { ...c.sizing, atrMult: bestParams.atrMult },
          minimumRequirements: {
            ...c.minimumRequirements,
            minSweeps: bestParams.minSweeps,
          },
        }));
      },

      executePaperTrade: async (input) => {
        const { config, paperBalance, snapshot } = get();
        const symbol = config.market.symbol;
        const decimals = getSymbolDecimals(symbol);
        const roundP = (v: number) => Number(v.toFixed(decimals));

        const entry = roundP(input.entry);
        const stop = roundP(input.stop);
        const takeProfit = roundP(input.takeProfit);
        const unitRisk = Math.max(Math.abs(entry - stop), entry * 0.0001);
        const riskAmount = Number((paperBalance * 0.01).toFixed(2));
        const qty = Number((riskAmount / unitRisk).toFixed(4));
        const plannedRR = Number(
          Math.max(0.1, Math.abs(takeProfit - entry) / unitRisk).toFixed(2)
        );
        const nowSec = Math.floor(Date.now() / 1000);
        const id = `PAPER-${symbol}-${nowSec}-${Math.random().toString(36).slice(2, 6)}`;
        const direction = input.side === 'BUY' ? 'LONG' : 'SHORT';

        const trade: PaperTrade = {
          id,
          symbol,
          direction,
          entry,
          stop,
          takeProfit,
          qty,
          riskAmount,
          plannedRR,
          openedAt: nowSec,
          isForced: Boolean(input.isForced),
          status: 'OPEN',
        };

        set((s) => ({
          openPaperTrades: [trade, ...s.openPaperTrades],
        }));

        const signal: EntrySignal = {
          id,
          symbol,
          time: nowSec,
          barIndex: snapshot?.ltf.candles.length ?? 0,
          side: input.side,
          entry,
          stop,
          tp1: takeProfit,
          rr: plannedRR,
          biasScore: input.biasScore ?? snapshot?.bias.biasScore.score ?? 0,
          notes:
            input.notes ??
            `${input.isForced ? 'Manual override' : 'Setup'} paper trade · Qty ${qty} · 1% risk ($${riskAmount})`,
        };

        await get().saveSignalToJournal(signal, 'OPEN');
        return trade;
      },

      closePaperTrade: (tradeId, exitPrice, forcedStatus) => {
        const { openPaperTrades, paperBalance } = get();
        const target = openPaperTrades.find((t) => t.id === tradeId);
        if (!target) return;

        const unitRisk = Math.max(
          Math.abs(target.entry - target.stop),
          target.entry * 0.0001
        );
        const rawDiff =
          target.direction === 'LONG'
            ? exitPrice - target.entry
            : target.entry - exitPrice;
        const realizedR = Number((rawDiff / unitRisk).toFixed(2));
        const status: TradeStatus =
          forcedStatus ??
          (realizedR > 0.02 ? 'WIN' : realizedR < -0.02 ? 'LOSS' : 'BE');
        const finalR =
          status === 'LOSS' && forcedStatus === 'LOSS'
            ? -1.0
            : status === 'WIN' && forcedStatus === 'WIN'
              ? target.plannedRR
              : realizedR;
        const pnl = target.riskAmount * finalR;
        const nextBalance = Math.max(
          100,
          Number((paperBalance + pnl).toFixed(2))
        );

        set((s) => ({
          paperBalance: nextBalance,
          openPaperTrades: s.openPaperTrades.filter((t) => t.id !== tradeId),
        }));

        get().updateJournalTradeStatus(tradeId, status, finalR);
      },

      addAlert: (input) => {
        requestBrowserNotificationPermission();

        const nowSec = Math.floor(Date.now() / 1000);
        const newAlert: PriceAlert = {
          id: `ALT-${input.symbol}-${input.zoneKey}-${nowSec}`,
          symbol: input.symbol,
          zoneKey: input.zoneKey,
          paneLabel: input.paneLabel,
          isSupport: input.isSupport,
          top: input.top,
          btm: input.btm,
          basePrice: input.basePrice,
          active: true,
          triggered: false,
          createdAt: nowSec,
        };

        set((s) => ({
          alerts: [
            newAlert,
            ...s.alerts.filter(
              (a) =>
                !(a.symbol === input.symbol && a.zoneKey === input.zoneKey && a.active)
            ),
          ],
        }));
        return newAlert;
      },

      removeAlert: (id) =>
        set((s) => ({
          alerts: s.alerts.filter((a) => a.id !== id),
        })),

      rearmAlert: (id) =>
        set((s) => ({
          alerts: s.alerts.map((a) =>
            a.id === id
              ? {
                  ...a,
                  active: true,
                  triggered: false,
                  triggeredAt: undefined,
                  triggeredPrice: undefined,
                }
              : a
          ),
        })),

      clearTriggeredAlerts: () =>
        set((s) => ({
          alerts: s.alerts.filter((a) => !a.triggered),
        })),

      dismissAlertNotice: () => set({ lastAlertNotice: null, hasUnreadAlert: false }),
      clearUnreadAlert: () => set({ hasUnreadAlert: false }),

      evaluateLiveMarketEvents: (snap) => {
        const ltfBars = snap.ltf.candles;
        if (ltfBars.length === 0) return;
        const lastBar = ltfBars[ltfBars.length - 1];
        const decimals = getSymbolDecimals(snap.symbol);

        // 1. Auto-close open paper trades if SL or TP is hit (conservative SL priority)
        const activeTrades = get().openPaperTrades.filter(
          (t) => t.symbol === snap.symbol && t.status === 'OPEN'
        );
        for (const trade of activeTrades) {
          const isLong = trade.direction === 'LONG';
          const hitSl = isLong
            ? lastBar.low <= trade.stop
            : lastBar.high >= trade.stop;
          const hitTp = isLong
            ? lastBar.high >= trade.takeProfit
            : lastBar.low <= trade.takeProfit;

          if (hitSl) {
            get().closePaperTrade(trade.id, trade.stop, 'LOSS');
          } else if (hitTp) {
            get().closePaperTrade(trade.id, trade.takeProfit, 'WIN');
          }
        }

        // 2. Evaluate active zone alerts against live price bar crossing zone boundary
        const activeAlerts = get().alerts.filter(
          (a) => a.symbol === snap.symbol && a.active && !a.triggered
        );

        const triggeredIds = new Set<string>();
        let newestNotice: AlertNotice | null = null;

        for (const alert of activeAlerts) {
          const crossedBoundary =
            (lastBar.low <= alert.top && lastBar.high >= alert.top) ||
            (lastBar.low <= alert.btm && lastBar.high >= alert.btm) ||
            (lastBar.low <= alert.basePrice && lastBar.high >= alert.basePrice);

          if (crossedBoundary) {
            triggeredIds.add(alert.id);
            playAlertBeep(alert.isSupport);
            fireBrowserAlertNotification(alert, lastBar.close);
            const prefix = alert.paneLabel ? `${alert.paneLabel} ` : '';
            newestNotice = {
              id: alert.id,
              symbol: alert.symbol,
              isSupport: alert.isSupport,
              timestamp: lastBar.time,
              message: `${alert.symbol} crossed ${prefix}${alert.isSupport ? 'Support' : 'Resistance'} at ${lastBar.close.toFixed(decimals)}`,
            };
          }
        }

        // 3. Auto-Signal Alert when Setup Checklist becomes READY
        const { config, lastReadyAlertKey } = get();
        let nextReadyKey = lastReadyAlertKey;
        if (config.visuals.alertOnSetupReady && snap.ltf.checklist.ready && snap.ltf.checklist.side !== 'NONE') {
          const readyKey = `${snap.symbol}-${lastBar.time}-${snap.ltf.checklist.side}`;
          if (readyKey !== lastReadyAlertKey) {
            nextReadyKey = readyKey;
            const isLong = snap.ltf.checklist.side === 'LONG';
            playAlertBeep(isLong);
            fireSetupReadyNotification(snap.symbol, snap.ltf.checklist.side, lastBar.close);
            if (!newestNotice) {
              newestNotice = {
                id: `READY-${readyKey}`,
                symbol: snap.symbol,
                isSupport: isLong,
                timestamp: lastBar.time,
                message: `${snap.symbol} ${snap.ltf.checklist.side} Setup READY @ ${lastBar.close.toFixed(decimals)}`,
              };
            }
          }
        }

        if (triggeredIds.size > 0 || newestNotice !== null || nextReadyKey !== lastReadyAlertKey) {
          set((s) => ({
            alerts:
              triggeredIds.size > 0
                ? s.alerts.map((a) =>
                    triggeredIds.has(a.id)
                      ? {
                          ...a,
                          active: false,
                          triggered: true,
                          triggeredAt: lastBar.time,
                          triggeredPrice: lastBar.close,
                        }
                      : a
                  )
                : s.alerts,
            lastAlertNotice: newestNotice ?? s.lastAlertNotice,
            hasUnreadAlert: newestNotice ? true : s.hasUnreadAlert,
            lastReadyAlertKey: nextReadyKey,
          }));
        }
      },

      saveSignalToJournal: async (signal, status = 'WIN') => {
        const trade = entrySignalToJournalTrade(signal, status);
        set((s) => {
          const exists = s.journal.some((item) => item.id === trade.id);
          if (exists) return s;
          return { journal: [trade, ...s.journal] };
        });

        try {
          await fetch('/api/journal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(signal),
          });
        } catch {
          // Offline local mode persists journal in Zustand LocalStorage
        }
      },

      addJournalTrade: (trade) => {
        set((s) => ({
          journal: [trade, ...s.journal.filter((item) => item.id !== trade.id)],
        }));
      },

      updateJournalTradeStatus: (id, status, rMultiple) => {
        set((s) => ({
          journal: s.journal.map((item) => {
            if (item.id !== id) return item;
            const nextR =
              rMultiple !== undefined
                ? rMultiple
                : status === 'WIN'
                  ? Math.abs(
                      item.plannedRR ?? (item.rMultiple > 0 ? item.rMultiple : 2)
                    )
                  : status === 'LOSS'
                    ? -1
                    : 0;
            return {
              ...item,
              status,
              rMultiple: Number(nextR.toFixed(2)),
            };
          }),
        }));
      },

      removeJournalTrade: (id) => {
        set((s) => ({
          journal: s.journal.filter((item) => item.id !== id),
          openPaperTrades: s.openPaperTrades.filter((t) => t.id !== id),
        }));
      },

      importJournalTrades: (trades) => {
        if (!Array.isArray(trades) || trades.length === 0) return;
        set((s) => {
          const mergedMap = new Map<string, JournalTrade>();
          for (const t of trades) {
            if (t && t.id) {
              mergedMap.set(t.id, t);
            }
          }
          for (const existing of s.journal) {
            if (!mergedMap.has(existing.id)) {
              mergedMap.set(existing.id, existing);
            }
          }
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => b.timestamp - a.timestamp
          );
          return { journal: merged };
        });
      },

      startFeed: () => {
        let closed = false;
        let timerId: number | null = null;

        // Request Browser Notification permission on app load
        requestBrowserNotificationPermission();

        // Recompute snapshot immediately if persisted symbol/config differs from default
        const initSnap = recomputeLocal(get().config, true);
        set((s) => ({
          snapshot: initSnap,
          signalHistoryBySymbol: mergeSignalHistory(
            s.signalHistoryBySymbol,
            initSnap.symbol,
            initSnap.ltf.signals
          ),
        }));

        fetch('/api/journal')
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data && Array.isArray(data.entries) && data.entries.length > 0) {
              const mapped: JournalTrade[] = data.entries.map(
                (e: EntrySignal) => entrySignalToJournalTrade(e, 'WIN')
              );
              get().importJournalTrades(mapped);
            }
          })
          .catch(() => {});

        const startLocalLoop = () => {
          if (timerId !== null || closed) return;
          set({ feedMode: 'local' });
          timerId = window.setInterval(() => {
            const { isPaused, config } = get();
            if (isPaused || !localMtfCache) return;
            tickCounter += 1;
            const ltfSec = parseTimeframeSeconds(
              config.market.baseLtfTimeframe
            );
            const biasSec = ltfSec * config.market.biasMultiplier;
            const htfSec = biasSec * config.market.htfMultiplier;
            localMtfCache = appendLiveTick(
              localMtfCache,
              config.market.symbol,
              ltfSec,
              biasSec,
              htfSec,
              tickCounter
            );
            const snap = buildLocalMtfSnapshot(localMtfCache, config);
            set((s) => ({
              snapshot: snap,
              signalHistoryBySymbol: mergeSignalHistory(
                s.signalHistoryBySymbol,
                snap.symbol,
                snap.ltf.signals
              ),
            }));
            get().evaluateLiveMarketEvents(snap);
          }, 2000);
        };

        try {
          const protocol =
            window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          const wsUrl = `${protocol}//${window.location.host}/ws/ohlcv`;
          const ws = new WebSocket(wsUrl);
          wsInstance = ws;

          const connectTimeout = window.setTimeout(() => {
            if (ws.readyState !== WebSocket.OPEN) {
              ws.close();
              startLocalLoop();
            }
          }, 1500);

          ws.onopen = () => {
            window.clearTimeout(connectTimeout);
            if (closed) {
              ws.close();
              return;
            }
            set({ feedMode: 'websocket' });
            ws.send(JSON.stringify({ type: 'config', config: get().config }));
          };

          ws.onmessage = (evt) => {
            if (get().isPaused) return;
            try {
              const payload = JSON.parse(evt.data) as MtfSnapshot;
              set((s) => ({
                snapshot: payload,
                signalHistoryBySymbol: mergeSignalHistory(
                  s.signalHistoryBySymbol,
                  payload.symbol,
                  payload.ltf.signals
                ),
              }));
              get().evaluateLiveMarketEvents(payload);
            } catch {
              // Ignore malformed frame
            }
          };

          ws.onerror = () => {
            window.clearTimeout(connectTimeout);
            startLocalLoop();
          };

          ws.onclose = () => {
            window.clearTimeout(connectTimeout);
            if (wsInstance === ws) wsInstance = null;
            if (!closed) startLocalLoop();
          };
        } catch {
          startLocalLoop();
        }

        return () => {
          closed = true;
          if (timerId !== null) window.clearInterval(timerId);
          if (wsInstance) {
            wsInstance.close();
            wsInstance = null;
          }
        };
      },
    }),
    {
      name: 'sr-pro-terminal-persist-v1',
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        config: state.config,
        layoutMode: state.layoutMode,
        crosshairSync: state.crosshairSync,
        zoomSync: state.zoomSync,
        projectHtfZones: state.projectHtfZones,
        statsSidebarOpen: state.statsSidebarOpen,
        strategyTesterOpen: state.strategyTesterOpen,
        showBacktestTrades: state.showBacktestTrades,
        rrToolEnabled: state.rrToolEnabled,
        journal: state.journal,
        paperBalance: state.paperBalance,
        openPaperTrades: state.openPaperTrades,
        signalHistoryBySymbol: state.signalHistoryBySymbol,
        alerts: state.alerts,
        backtestParams: state.backtestParams,
        lockedRange: state.lockedRange,
      }),
      merge: (persisted, current) => {
        const p = (persisted as Partial<TradingState>) ?? {};
        const mergedConfig: Config = p.config
          ? {
              ...DEFAULT_CONFIG,
              ...p.config,
              market: { ...DEFAULT_CONFIG.market, ...p.config.market },
              detection: { ...DEFAULT_CONFIG.detection, ...p.config.detection },
              sizing: { ...DEFAULT_CONFIG.sizing, ...p.config.sizing },
              filtering: { ...DEFAULT_CONFIG.filtering, ...p.config.filtering },
              minimumRequirements: {
                ...DEFAULT_CONFIG.minimumRequirements,
                ...p.config.minimumRequirements,
              },
              visuals: { ...DEFAULT_CONFIG.visuals, ...p.config.visuals },
              dashboard: { ...DEFAULT_CONFIG.dashboard, ...p.config.dashboard },
            }
          : current.config;
        return {
          ...current,
          ...p,
          config: mergedConfig,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          const snap = recomputeLocal(state.config, true);
          state.snapshot = snap;
          state.signalHistoryBySymbol = mergeSignalHistory(
            state.signalHistoryBySymbol ?? {},
            snap.symbol,
            snap.ltf.signals
          );
        }
      },
    }
  )
);
