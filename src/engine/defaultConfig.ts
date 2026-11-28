import { Config, PINE_COLORS } from '../types/trading';

export const DEFAULT_CONFIG: Config = {
  market: {
    symbol: 'BTC/USDT',
    dataSource: 'mock',
    baseLtfTimeframe: '5m',
    biasMultiplier: 8,
    htfMultiplier: 8,
    barsPerPane: 260,
  },
  detection: {
    method: 'Donchian',
    sensitivity: 10.0,
  },
  sizing: {
    displayStyle: 'Zones',
    atrPeriod: 200,
    atrMult: 0.5,
    securityMult: 0.0,
  },
  filtering: {
    overlapMode: 'Hide Overlapping (Oldest Precedence)',
    maxLevels: 5,
    showBrokenSR: true,
    extendUnmitigated: true,
  },
  minimumRequirements: {
    minEntries: 0,
    minStrength: 0,
    minSweeps: 0,
    minVolume: 0,
    minDuration: 0,
  },
  visuals: {
    supColor: PINE_COLORS.BULL_COLOR,
    resColor: PINE_COLORS.BEAR_COLOR,
    noneColor: PINE_COLORS.NONE_COLOR,
    dataColor: PINE_COLORS.DATA,
    headersColor: PINE_COLORS.HEADERS,
    backgroundColor: PINE_COLORS.BACKGROUND,
    bordersColor: PINE_COLORS.BORDERS,
    sweepHighlight: true,
    breakHighlight: true,
    showStatsLabels: true,
    alertOnSetupReady: true,
  },
  dashboard: {
    enabled: true,
    position: 'Top Right',
    size: 'Small',
  },
};

export interface SymbolOption {
  value: string;
  label: string;
  decimals: number;
}

export interface SymbolGroup {
  label: string;
  options: SymbolOption[];
}

export const SYMBOL_GROUPS: SymbolGroup[] = [
  {
    label: 'Crypto',
    options: [
      { value: 'BTC/USDT', label: 'BTC/USDT', decimals: 2 },
      { value: 'ETH/USDT', label: 'ETH/USDT', decimals: 2 },
      { value: 'SOL/USDT', label: 'SOL/USDT', decimals: 2 },
    ],
  },
  {
    label: 'Forex Majors',
    options: [
      { value: 'EURUSD', label: 'EURUSD', decimals: 5 },
      { value: 'GBPUSD', label: 'GBPUSD', decimals: 5 },
      { value: 'USDJPY', label: 'USDJPY', decimals: 3 },
      { value: 'USDCHF', label: 'USDCHF', decimals: 5 },
      { value: 'AUDUSD', label: 'AUDUSD', decimals: 5 },
      { value: 'USDCAD', label: 'USDCAD', decimals: 5 },
      { value: 'NZDUSD', label: 'NZDUSD', decimals: 5 },
    ],
  },
  {
    label: 'Metals',
    options: [
      { value: 'XAUUSD', label: 'XAUUSD (Gold)', decimals: 2 },
      { value: 'XAGUSD', label: 'XAGUSD (Silver)', decimals: 2 },
    ],
  },
  {
    label: 'Volatility & Indices',
    options: [
      { value: 'US30', label: 'US30 (Dow)', decimals: 2 },
      { value: 'NAS100', label: 'NAS100 (Nasdaq)', decimals: 2 },
      { value: 'SPX500', label: 'SPX500 (S&P 500)', decimals: 2 },
      { value: 'GER40', label: 'GER40 (DAX)', decimals: 2 },
      { value: 'VIX', label: 'VIX (Volatility)', decimals: 2 },
    ],
  },
  {
    label: 'Equities',
    options: [
      { value: 'AAPL', label: 'AAPL', decimals: 2 },
      { value: 'SPY', label: 'SPY', decimals: 2 },
      { value: 'NVDA', label: 'NVDA', decimals: 2 },
    ],
  },
];

export const AVAILABLE_SYMBOLS: string[] = SYMBOL_GROUPS.flatMap((g) =>
  g.options.map((o) => o.value)
);

export function getSymbolDecimals(symbol: string): number {
  for (const group of SYMBOL_GROUPS) {
    const match = group.options.find(
      (o) => o.value.toUpperCase() === symbol.toUpperCase()
    );
    if (match) return match.decimals;
  }
  return 2;
}

export const BASE_LTF_OPTIONS = ['1m', '3m', '5m', '15m', '30m'];
