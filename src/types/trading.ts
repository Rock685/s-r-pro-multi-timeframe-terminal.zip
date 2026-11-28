export const PINE_COLORS = {
  BULL_COLOR: '#089981',
  BEAR_COLOR: '#f23645',
  NONE_COLOR: '#00000000',
  DATA: '#DBDBDB',
  HEADERS: '#808080',
  BACKGROUND: '#161616',
  BORDERS: '#2E2E2E',
} as const;

export type DetectionMethod = 'Pivots' | 'Donchian' | 'CSID' | 'ZigZag';
export type DisplayStyle = 'Levels' | 'Zones';
export type OverlapMode =
  | 'None'
  | 'Merge Overlapping'
  | 'Hide Overlapping (Oldest Precedence)'
  | 'Hide Overlapping (Youngest Precedence)';
export type DashboardPosition = 'Top Right' | 'Bottom Right' | 'Bottom Left';
export type DashboardSize = 'Tiny' | 'Small' | 'Normal' | 'Large' | 'Huge';
export type DataSourceType = 'mock' | 'ccxt' | 'yfinance';
export type LayoutMode = 'side-by-side' | 'vertical-stack';

export interface Candle {
  time: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LineObject {
  startTime: number;
  endTime: number;
  price: number;
  color: string;
}

export interface BoxObject {
  startTime: number;
  endTime: number;
  top: number;
  btm: number;
  color: string;
  opacity: number;
}

export interface ExtLineObject {
  startBar: number;
  endBar: number;
  price: number;
  color: string;
}

export interface ExtBoxObject {
  startBar: number;
  endBar: number;
  top: number;
  btm: number;
  color: string;
  opacity: number;
}

/** Exact TypeScript port of Pine Script `type level` */
export type Level = {
  top: number;
  btm: number;
  basePrice: number;
  startBar: number;
  startTime: number;
  mitigationBar: number;
  mitigationTime: number;
  isSupport: boolean;
  isMitigated: boolean;
  isUserHidden: boolean;
  entries: number;
  strength: number;
  sweeps: number;
  tradedVolume: number;
  lineId: LineObject | null;
  boxId: BoxObject | null;
  extLineId: ExtLineObject | null;
  extBoxId: ExtBoxObject | null;
  statsLabel: string | null;
};

export interface Zone {
  id: string;
  top: number;
  btm: number;
  basePrice: number;
  startTime: number;
  endTime: number;
  isSupport: boolean;
  isMitigated: boolean;
  strength: number;
  entries: number;
  sweeps: number;
  tradedVolume: number;
  color: string;
  statsLabel: string | null;
}

export interface MarkerEvent {
  time: number;
  barIndex: number;
  price: number;
  kind:
    | 'pivot_high'
    | 'pivot_low'
    | 'sweep_sup'
    | 'sweep_res'
    | 'break_sup'
    | 'break_res';
  text: string;
  color: string;
  position: 'aboveBar' | 'belowBar';
}

export interface DashboardStats {
  supActive: number;
  supTotal: number;
  resActive: number;
  resTotal: number;
  activeTotal: number;
  grandTotal: number;
  supMitigatedPct: number;
  resMitigatedPct: number;
  totalMitigatedPct: number;
  supAvgDuration: number;
  resAvgDuration: number;
  totalAvgDuration: number;
  supAvgVolume: string;
  resAvgVolume: string;
  totalAvgVolume: string;
  supSweeps: number;
  resSweeps: number;
  totalSweeps: number;
}

export interface ZoneProximity {
  basePrice: number;
  top: number;
  btm: number;
  distance: number;
  distanceAtr: number;
}

export interface BiasScore {
  score: number; // -100 .. +100
  direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  color: string;
  ema50: number;
  emaDelta: number;
  swingDelta: number;
  proximityDelta: number;
  sweepDelta: number;
  nearestSupport: ZoneProximity | null;
  nearestResistance: ZoneProximity | null;
}

export interface EntrySignal {
  id: string;
  symbol: string;
  time: number;
  barIndex: number;
  side: 'BUY' | 'SELL';
  entry: number;
  stop: number;
  tp1: number;
  rr: number;
  biasScore: number;
  notes?: string;
}

export interface RiskRewardOverlay {
  side: 'BUY' | 'SELL';
  entry: number;
  stop: number;
  target: number;
  rr: number;
  startTime: number;
  isConfirmed: boolean;
}

export type TradeDirection = 'LONG' | 'SHORT';
export type TradeStatus = 'OPEN' | 'WIN' | 'LOSS' | 'BE';

export interface JournalTrade {
  id: string;
  symbol: string;
  direction: TradeDirection;
  entry: number;
  stop: number;
  takeProfit: number;
  rMultiple: number;
  plannedRR?: number;
  status: TradeStatus;
  timestamp: number;
  biasScore?: number;
  notes?: string;
}

export interface TradingPerformanceStats {
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRatePct: number;
  profitFactor: number | null; // null represents ∞ when positiveR > 0 and negativeR == 0
  profitFactorLabel: string;
  averageRR: number;
  expectancy: number;
}

export interface ChecklistState {
  biasAligned: boolean;
  sweepOccurred: boolean;
  closeConfirmed: boolean;
  volumeOk: boolean;
  ready: boolean;
  side: 'LONG' | 'SHORT' | 'NONE';
}

export interface Config {
  market: {
    symbol: string;
    dataSource: DataSourceType;
    baseLtfTimeframe: string;
    biasMultiplier: number;
    htfMultiplier: number;
    barsPerPane: number;
  };
  detection: {
    method: DetectionMethod;
    sensitivity: number;
  };
  sizing: {
    displayStyle: DisplayStyle;
    atrPeriod: number;
    atrMult: number;
    securityMult: number;
  };
  filtering: {
    overlapMode: OverlapMode;
    maxLevels: number;
    showBrokenSR: boolean;
    extendUnmitigated: boolean;
  };
  minimumRequirements: {
    minEntries: number;
    minStrength: number;
    minSweeps: number;
    minVolume: number;
    minDuration: number;
  };
  visuals: {
    supColor: string;
    resColor: string;
    noneColor: string;
    dataColor: string;
    headersColor: string;
    backgroundColor: string;
    bordersColor: string;
    sweepHighlight: boolean;
    breakHighlight: boolean;
    showStatsLabels: boolean;
    alertOnSetupReady: boolean;
  };
  dashboard: {
    enabled: boolean;
    position: DashboardPosition;
    size: DashboardSize;
  };
}

export interface PaneAnalysis {
  candles: Candle[];
  levels: Level[];
  visibleLevels: Level[];
  markers: MarkerEvent[];
  dashboard: DashboardStats;
  currentAtr: number;
  lastSwingType: 'HH_HL' | 'LH_LL' | 'NEUTRAL';
}

export interface MtfSnapshot {
  symbol: string;
  timeframes: {
    htf: string;
    bias: string;
    ltf: string;
  };
  htf: PaneAnalysis;
  bias: PaneAnalysis & {
    biasScore: BiasScore;
  };
  ltf: PaneAnalysis & {
    signals: EntrySignal[];
    checklist: ChecklistState;
  };
}

export interface CorrelationEntry {
  symbol: string;
  label: string;
  assetClass: string;
  correlation: number; // -1.0 .. +1.0
  lastPrice: number;
  changePct: number;
  sampleSize: number;
}

export interface LockedRange {
  enabled: boolean;
  startTime: number | null;
  endTime: number | null;
}

export interface BacktestParams {
  sensitivity: number;
  atrMult: number;
  minSweeps: number;
  biasThreshold: number;
  spreadPct: number;
  startTime?: number | null;
  endTime?: number | null;
}

export interface BacktestTrade {
  id: string;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  stopPrice: number;
  tpPrice: number;
  type: TradeDirection;
  rMultiple: number;
  pnl: number;
  pnlPct: number;
  status: TradeStatus;
}

export interface BacktestEquityPoint {
  time: number;
  equity: number;
  drawdownPct: number;
}

export interface BacktestResult {
  symbol: string;
  totalTrades: number;
  wins: number;
  losses: number;
  breakevens: number;
  winRate: number;
  profitFactor: number | null;
  profitFactorLabel: string;
  averageR: number;
  expectancy: number;
  maxDrawdownPct: number;
  netProfitPct: number;
  finalEquity: number;
  trades: BacktestTrade[];
  equityCurve: BacktestEquityPoint[];
}

export interface OptimizeResult {
  bestParams: BacktestParams;
  bestProfitFactor: number;
  bestNetProfitPct: number;
  bestTotalTrades: number;
  combinationsTested: number;
  backtest: BacktestResult;
}

export interface PaperTrade {
  id: string;
  symbol: string;
  direction: TradeDirection;
  entry: number;
  stop: number;
  takeProfit: number;
  qty: number;
  riskAmount: number;
  plannedRR: number;
  openedAt: number;
  isForced: boolean;
  status: 'OPEN' | 'CLOSED';
}

export interface PriceAlert {
  id: string;
  symbol: string;
  zoneKey: string;
  paneLabel?: string;
  isSupport: boolean;
  top: number;
  btm: number;
  basePrice: number;
  active: boolean;
  triggered: boolean;
  triggeredAt?: number;
  triggeredPrice?: number;
  createdAt: number;
}

