import { Candle } from '../types/trading';

// [basePrice, volScale, decimalPrecision]
const SYMBOL_SPECS: Record<string, [number, number, number]> = {
  // Crypto
  'BTC/USDT': [67450.0, 0.0022, 2],
  'ETH/USDT': [3420.0, 0.0026, 2],
  'SOL/USDT': [178.5, 0.0038, 2],
  // Forex Majors
  EURUSD: [1.052, 0.00045, 5],
  GBPUSD: [1.264, 0.0005, 5],
  USDJPY: [151.45, 0.00055, 3],
  USDCHF: [0.884, 0.00045, 5],
  AUDUSD: [0.651, 0.00055, 5],
  USDCAD: [1.398, 0.00045, 5],
  NZDUSD: [0.592, 0.0006, 5],
  // Commodities (Metals)
  XAUUSD: [2315.0, 0.0011, 2],
  XAGUSD: [30.45, 0.0018, 2],
  // Volatility & Indices
  US30: [43250.0, 0.0011, 2],
  NAS100: [20450.0, 0.0014, 2],
  SPX500: [5920.0, 0.001, 2],
  GER40: [19280.0, 0.0012, 2],
  VIX: [16.4, 0.0065, 2],
  // Equities
  AAPL: [228.4, 0.0014, 2],
  SPY: [586.2, 0.001, 2],
  NVDA: [138.6, 0.0028, 2],
};

function getSpec(symbol: string): [number, number, number] {
  if (symbol in SYMBOL_SPECS) return SYMBOL_SPECS[symbol];
  const upper = symbol.toUpperCase();
  if (upper in SYMBOL_SPECS) return SYMBOL_SPECS[upper];
  return [100.0, 0.0025, 2];
}

const TIMEFRAME_SECONDS: Record<string, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '40m': 2400,
  '1H': 3600,
  '4H': 14400,
  '320m': 19200,
  '1D': 86400,
};

export function parseTimeframeSeconds(tf: string): number {
  if (tf in TIMEFRAME_SECONDS) {
    return TIMEFRAME_SECONDS[tf];
  }
  const clean = tf.trim();
  if (clean.endsWith('m')) {
    return parseInt(clean.slice(0, -1), 10) * 60;
  }
  if (clean.endsWith('H') || clean.endsWith('h')) {
    return parseInt(clean.slice(0, -1), 10) * 3600;
  }
  if (clean.endsWith('D') || clean.endsWith('d')) {
    return parseInt(clean.slice(0, -1), 10) * 86400;
  }
  return 300;
}

export function formatTimeframeLabel(seconds: number): string {
  if (seconds % 86400 === 0) {
    return `${seconds / 86400}D`;
  }
  if (seconds % 3600 === 0) {
    return `${seconds / 3600}H`;
  }
  return `${Math.max(1, Math.floor(seconds / 60))}m`;
}

function lcgNext(seed: number): number {
  return (Math.imul(1664525, seed) + 1013904223) >>> 0;
}

function seedFromSymbol(symbol: string): number {
  let h = 2166136261;
  for (let i = 0; i < symbol.length; i++) {
    h ^= symbol.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function getMacroBeta(symbol: string): number {
  const upper = symbol.toUpperCase();
  if (upper === 'VIX') return -0.75;
  if (['USDJPY', 'USDCHF', 'USDCAD'].includes(upper)) return -0.55;
  if (['BTC/USDT', 'ETH/USDT', 'SOL/USDT'].includes(upper)) return 0.72;
  if (['EURUSD', 'GBPUSD', 'AUDUSD', 'NZDUSD', 'XAUUSD', 'XAGUSD'].includes(upper)) {
    return 0.58;
  }
  return 0.65;
}

function getBaseVolume(symbol: string): number {
  if (symbol.includes('USDT')) return 120000.0;
  if (
    ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD'].includes(
      symbol
    )
  ) {
    return 45000.0;
  }
  if (symbol === 'XAUUSD' || symbol === 'XAGUSD') return 28000.0;
  return 850000.0;
}

export function generateOhlcvBars(
  symbol = 'BTC/USDT',
  timeframeSeconds = 300,
  count = 260,
  endTime?: number
): Candle[] {
  const [basePrice, volScale, decimals] = getSpec(symbol);
  const tfScale = Math.sqrt(timeframeSeconds / 300.0);
  const stepVol = volScale * tfScale;

  const now = endTime ?? Math.floor(Date.now() / 1000);
  const alignedEnd = now - (now % timeframeSeconds);
  const startTime = alignedEnd - (count - 1) * timeframeSeconds;

  let seed = (seedFromSymbol(symbol) ^ timeframeSeconds) >>> 0;
  const candles: Candle[] = [];
  let price = basePrice;

  const macroBeta = getMacroBeta(symbol);

  for (let i = 0; i < count; i++) {
    const barTime = startTime + i * timeframeSeconds;
    seed = lcgNext(seed);
    const u1 = (seed % 10000) / 10000.0;
    seed = lcgNext(seed);
    const u2 = (seed % 10000) / 10000.0;
    seed = lcgNext(seed);
    const u3 = (seed % 10000) / 10000.0;

    const tIdx = barTime / Math.max(1, timeframeSeconds);
    const macroWave =
      Math.sin(tIdx / 5.0) * 0.55 +
      Math.cos(tIdx / 11.0) * 0.45 +
      Math.sin(tIdx / 2.3) * 0.35;
    const regime =
      (Math.sin(tIdx / 14.0) * 0.35 +
        Math.cos(tIdx / 33.0) * 0.25 +
        macroWave * 0.85) *
      macroBeta;
    const drift = regime * stepVol * price * 1.05;
    const shock = (u1 - 0.5) * 2.0 * stepVol * price * 0.48;

    const openP = price;
    const closeP = Math.max(price * 0.25, openP + drift + shock);

    const bodyHi = Math.max(openP, closeP);
    const bodyLo = Math.min(openP, closeP);

    const sweepBoost = i % 19 === 0 || i % 29 === 0 ? 2.4 : 1.0;
    const wickUp = (0.15 + u2 * 0.85) * stepVol * price * sweepBoost;
    const wickDn = (0.15 + u3 * 0.85) * stepVol * price * sweepBoost;

    const highP = bodyHi + wickUp;
    const lowP = Math.max(bodyLo * 0.5, bodyLo - wickDn);

    const rangeRatio = (highP - lowP) / Math.max(price * stepVol, 1e-9);
    const baseVol = getBaseVolume(symbol);
    const vol =
      baseVol * (0.45 + 0.55 * rangeRatio) * (sweepBoost > 1.0 ? 1.35 : 1.0);

    candles.push({
      time: startTime + i * timeframeSeconds,
      open: Number(openP.toFixed(decimals)),
      high: Number(highP.toFixed(decimals)),
      low: Number(lowP.toFixed(decimals)),
      close: Number(closeP.toFixed(decimals)),
      volume: Number(vol.toFixed(2)),
    });
    price = closeP;
  }

  return candles;
}

export function generateSynchronizedMtfData(
  symbol = 'BTC/USDT',
  baseLtfTf = '5m',
  biasMultiplier = 8,
  htfMultiplier = 8,
  barsPerPane = 260,
  endTime?: number
): { htf: Candle[]; bias: Candle[]; ltf: Candle[] } {
  const [, , decimals] = getSpec(symbol);
  const ltfSec = parseTimeframeSeconds(baseLtfTf);
  const biasSec = ltfSec * Math.max(1, biasMultiplier);
  const htfSec = biasSec * Math.max(1, htfMultiplier);

  const now = endTime ?? Math.floor(Date.now() / 1000);
  const alignedEnd = now - (now % ltfSec);

  const htfBars = generateOhlcvBars(
    symbol,
    htfSec,
    barsPerPane,
    alignedEnd - (alignedEnd % htfSec)
  );
  const biasBars = generateOhlcvBars(
    symbol,
    biasSec,
    barsPerPane,
    alignedEnd - (alignedEnd % biasSec)
  );
  const ltfBars = generateOhlcvBars(symbol, ltfSec, barsPerPane, alignedEnd);

  if (ltfBars.length > 0 && biasBars.length > 0 && htfBars.length > 0) {
    const ltfLast = ltfBars[ltfBars.length - 1].close;
    const biasScale = ltfLast / Math.max(biasBars[biasBars.length - 1].close, 1e-9);
    const htfScale = ltfLast / Math.max(htfBars[htfBars.length - 1].close, 1e-9);

    for (const b of biasBars) {
      b.open = Number((b.open * biasScale).toFixed(decimals));
      b.high = Number((b.high * biasScale).toFixed(decimals));
      b.low = Number((b.low * biasScale).toFixed(decimals));
      b.close = Number((b.close * biasScale).toFixed(decimals));
    }
    for (const h of htfBars) {
      h.open = Number((h.open * htfScale).toFixed(decimals));
      h.high = Number((h.high * htfScale).toFixed(decimals));
      h.low = Number((h.low * htfScale).toFixed(decimals));
      h.close = Number((h.close * htfScale).toFixed(decimals));
    }
  }

  return { htf: htfBars, bias: biasBars, ltf: ltfBars };
}

export function appendLiveTick(
  mtf: { htf: Candle[]; bias: Candle[]; ltf: Candle[] },
  symbol: string,
  ltfSeconds: number,
  biasSeconds: number,
  htfSeconds: number,
  tickStep: number
): { htf: Candle[]; bias: Candle[]; ltf: Candle[] } {
  const { ltf, bias, htf } = mtf;
  if (ltf.length === 0) return mtf;

  const last = ltf[ltf.length - 1];
  const [, volScale, decimals] = getSpec(symbol);
  const wave = Math.sin(tickStep * 0.7) * 0.45 + Math.cos(tickStep * 0.31) * 0.35;
  const delta = last.close * volScale * 0.55 * wave;
  const newClose = Number(
    Math.max(last.close * 0.5, last.close + delta).toFixed(decimals)
  );
  const newTime = last.time + ltfSeconds;
  const wick = absOrZero(delta) * 0.75 + last.close * volScale * 0.25;

  const baseVol = getBaseVolume(symbol);
  const tickVolume = Number(
    (
      baseVol *
      (0.55 +
        0.9 * Math.abs(Math.sin(tickStep * 0.85)) +
        0.35 * Math.abs(Math.cos(tickStep * 0.43)))
    ).toFixed(2)
  );

  const newLtfBar: Candle = {
    time: newTime,
    open: last.close,
    high: Number((Math.max(last.close, newClose) + wick).toFixed(decimals)),
    low: Number((Math.min(last.close, newClose) - wick).toFixed(decimals)),
    close: newClose,
    volume: tickVolume,
  };

  const nextLtf = [...ltf, newLtfBar];
  if (nextLtf.length > 320) nextLtf.shift();

  const updateTfBar = (series: Candle[], tfSec: number): Candle[] => {
    const copy = series.map((bar) => ({ ...bar }));
    const bucketT = newTime - (newTime % tfSec);
    const tail = copy[copy.length - 1];
    if (tail && tail.time === bucketT) {
      tail.high = Math.max(tail.high, newLtfBar.high);
      tail.low = Math.min(tail.low, newLtfBar.low);
      tail.close = newLtfBar.close;
      tail.volume = Number((tail.volume + newLtfBar.volume).toFixed(2));
    } else {
      copy.push({
        time: bucketT,
        open: newLtfBar.open,
        high: newLtfBar.high,
        low: newLtfBar.low,
        close: newLtfBar.close,
        volume: newLtfBar.volume,
      });
      if (copy.length > 320) copy.shift();
    }
    return copy;
  };

  return {
    ltf: nextLtf,
    bias: updateTfBar(bias, biasSeconds),
    htf: updateTfBar(htf, htfSeconds),
  };
}

function absOrZero(v: number): number {
  return Number.isFinite(v) ? Math.abs(v) : 0;
}
