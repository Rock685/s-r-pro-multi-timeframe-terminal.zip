import {
  Candle,
  CorrelationEntry,
} from '../types/trading';
import { SYMBOL_GROUPS } from './defaultConfig';
import { generateOhlcvBars, parseTimeframeSeconds } from './mockData';

const CORRELATION_PEERS: { symbol: string; label: string; assetClass: string }[] = [
  { symbol: 'BTC/USDT', label: 'BTC/USDT', assetClass: 'Crypto' },
  { symbol: 'ETH/USDT', label: 'ETH/USDT', assetClass: 'Crypto' },
  { symbol: 'SOL/USDT', label: 'SOL/USDT', assetClass: 'Crypto' },
  { symbol: 'EURUSD', label: 'EURUSD', assetClass: 'Forex' },
  { symbol: 'GBPUSD', label: 'GBPUSD', assetClass: 'Forex' },
  { symbol: 'USDJPY', label: 'USDJPY', assetClass: 'Forex' },
  { symbol: 'XAUUSD', label: 'Gold (XAU)', assetClass: 'Metals' },
  { symbol: 'XAGUSD', label: 'Silver (XAG)', assetClass: 'Metals' },
  { symbol: 'NAS100', label: 'Nasdaq 100', assetClass: 'Indices' },
  { symbol: 'SPX500', label: 'S&P 500', assetClass: 'Indices' },
  { symbol: 'GER40', label: 'DAX 40', assetClass: 'Indices' },
  { symbol: 'VIX', label: 'VIX Vol', assetClass: 'Volatility' },
];

export function computePearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;

  const xsW = xs.slice(xs.length - n);
  const ysW = ys.slice(ys.length - n);

  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xsW[i];
    my += ysW[i];
  }
  mx /= n;
  my /= n;

  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xsW[i] - mx;
    const dy = ysW[i] - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }

  const denom = Math.sqrt(vx * vy);
  if (denom <= 1e-12) return 0;
  return Math.max(-1, Math.min(1, cov / denom));
}

function getReturns(candles: Candle[]): number[] {
  const rets: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1].close;
    const cur = candles[i].close;
    rets.push(prev > 0 ? (cur - prev) / prev : 0);
  }
  return rets;
}

function resolveAssetClass(symbol: string): string {
  for (const g of SYMBOL_GROUPS) {
    if (g.options.some((o) => o.value === symbol)) {
      return g.label;
    }
  }
  return 'Asset';
}

export function computeLiveCorrelationMatrix(
  baseSymbol: string,
  baseCandles: Candle[],
  baseLtfTimeframe: string,
  lookback = 60
): CorrelationEntry[] {
  if (baseCandles.length < 4) return [];

  const tfSec = parseTimeframeSeconds(baseLtfTimeframe);
  const endTime = baseCandles[baseCandles.length - 1].time;
  const baseReturns = getReturns(baseCandles).slice(-lookback);

  const peers = [...CORRELATION_PEERS];
  if (!peers.some((p) => p.symbol === baseSymbol)) {
    peers.unshift({
      symbol: baseSymbol,
      label: baseSymbol,
      assetClass: resolveAssetClass(baseSymbol),
    });
  }

  return peers.map((peer) => {
    const peerBars =
      peer.symbol === baseSymbol
        ? baseCandles.slice(-(lookback + 1))
        : generateOhlcvBars(peer.symbol, tfSec, lookback + 2, endTime);

    const peerReturns = getReturns(peerBars).slice(-lookback);
    const corr =
      peer.symbol === baseSymbol
        ? 1
        : computePearsonCorrelation(baseReturns, peerReturns);

    const lastPrice = peerBars[peerBars.length - 1]?.close ?? 0;
    const firstPrice = peerBars[0]?.close ?? lastPrice;
    const changePct =
      firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;

    return {
      symbol: peer.symbol,
      label: peer.label,
      assetClass: peer.assetClass,
      correlation: Number(corr.toFixed(2)),
      lastPrice,
      changePct: Number(changePct.toFixed(2)),
      sampleSize: Math.min(baseReturns.length, peerReturns.length),
    };
  });
}
