import React, { useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Play,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { getSymbolDecimals } from '../engine/defaultConfig';
import {
  DEFAULT_BACKTEST_PARAMS,
  useTradingStore,
} from '../store/useTradingStore';
import { Candle } from '../types/trading';
import { LockTradeRangeBar } from './LockTradeRangeBar';

const EMPTY_CANDLES: Candle[] = [];
type TesterTab = 'parameters' | 'results' | 'tradelog';

export const StrategyTester: React.FC = () => {
  const open = useTradingStore((s) => s.strategyTesterOpen);
  const toggleStrategyTester = useTradingStore((s) => s.toggleStrategyTester);
  const params = useTradingStore((s) => s.backtestParams);
  const setBacktestParams = useTradingStore((s) => s.setBacktestParams);
  const result = useTradingStore((s) => s.backtestResult);
  const optimizeSummary = useTradingStore((s) => s.optimizeSummary);
  const isBacktesting = useTradingStore((s) => s.isBacktesting);
  const isOptimizing = useTradingStore((s) => s.isOptimizing);
  const runBacktest = useTradingStore((s) => s.runBacktest);
  const autoOptimize = useTradingStore((s) => s.autoOptimize);
  const applyBestParams = useTradingStore((s) => s.applyBestParams);
  const setSettingsOpen = useTradingStore((s) => s.setSettingsOpen);
  const symbol = useTradingStore((s) => s.config.market.symbol);
  const ltfCandles = useTradingStore(
    (s) => s.snapshot?.ltf.candles ?? EMPTY_CANDLES
  );
  const lockedRange = useTradingStore((s) => s.lockedRange);

  const [activeTab, setActiveTab] = useState<TesterTab>('parameters');

  const handleRunBacktest = async () => {
    await runBacktest();
    setActiveTab('results');
  };

  const handleAutoOptimize = async () => {
    await autoOptimize();
    setActiveTab('results');
  };

  if (!open) {
    return (
      <aside
        aria-label="Strategy Tester Right Sidebar (Collapsed)"
        className="shrink-0 bg-[#161616] border-t lg:border-t-0 lg:border-l border-[#2E2E2E] flex lg:flex-col items-center justify-between lg:justify-start px-3 py-2 lg:px-0 lg:py-2.5 lg:w-10 gap-3"
      >
        <button
          type="button"
          onClick={toggleStrategyTester}
          aria-label="Expand Strategy Tester"
          title="Expand Strategy Tester"
          className="p-1.5 rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#089981] hover:bg-[#2E2E2E] transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={toggleStrategyTester}
          className="text-[11px] font-display font-semibold tracking-wider text-[#808080] hover:text-[#DBDBDB] uppercase lg:[writing-mode:vertical-rl] whitespace-nowrap select-none transition-colors"
        >
          Strategy Tester{result ? ` (${result.totalTrades})` : ''}
        </button>
      </aside>
    );
  }

  const decimals = getSymbolDecimals(result?.symbol ?? symbol);

  // Build SVG sparkline path for equity curve
  const equityPath = (() => {
    if (!result || result.equityCurve.length < 2) return '';
    const pts = result.equityCurve;
    const minEq = Math.min(...pts.map((p) => p.equity));
    const maxEq = Math.max(...pts.map((p) => p.equity));
    const span = Math.max(maxEq - minEq, 1);
    const w = 290;
    const h = 64;
    return pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * w;
        const y = h - ((p.equity - minEq) / span) * (h - 8) - 4;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  return (
    <aside
      aria-label="Strategy Tester Right Sidebar"
      className="w-full lg:w-[348px] xl:w-[376px] shrink-0 bg-[#161616] border-t lg:border-t-0 lg:border-l border-[#2E2E2E] flex flex-col min-h-0"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[#2E2E2E] bg-[#191919] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-[#089981] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-xs font-semibold tracking-wide text-[#DBDBDB] truncate">
              Strategy Tester
            </h2>
            <p className="text-[10px] font-mono-tabular text-[#808080] truncate">
              {symbol} · 1% Risk · {params.spreadPct.toFixed(2)}% Spread
              {lockedRange.enabled ? ' · Locked Window' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Full Indicator & Visual Settings"
            className="p-1 rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#808080] hover:text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleStrategyTester}
            aria-label="Collapse Strategy Tester"
            title="Collapse Strategy Tester"
            className="p-1 rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#808080] hover:text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Action Buttons: Run Backtest + Walk-Forward Auto-Optimize */}
      <div className="grid grid-cols-2 gap-2 px-3 py-2.5 border-b border-[#2E2E2E] bg-[#171717] shrink-0">
        <button
          type="button"
          onClick={handleRunBacktest}
          disabled={isBacktesting || isOptimizing}
          className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded bg-[#089981] text-[#161616] hover:bg-[#0aa88e] disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          {isBacktesting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Play className="w-3.5 h-3.5" />
          )}
          <span>{isBacktesting ? 'Running...' : 'Run Backtest'}</span>
        </button>

        <button
          type="button"
          onClick={handleAutoOptimize}
          disabled={isBacktesting || isOptimizing}
          className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#DBDBDB] hover:bg-[#3B82F6]/25 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          {isOptimizing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3B82F6]" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-[#3B82F6]" />
          )}
          <span>{isOptimizing ? 'Optimizing...' : 'Auto-Optimize'}</span>
        </button>
      </div>

      {/* 3 Sub-Tabs */}
      <div className="grid grid-cols-3 border-b border-[#2E2E2E] bg-[#191919] text-xs shrink-0">
        {(
          [
            { id: 'parameters', label: 'Parameters' },
            { id: 'results', label: 'Results' },
            {
              id: 'tradelog',
              label: `Trade Log${result ? ` (${result.totalTrades})` : ''}`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`py-2 text-center font-medium border-b-2 transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'border-[#089981] text-[#DBDBDB] bg-[#161616]'
                : 'border-transparent text-[#808080] hover:text-[#DBDBDB]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {activeTab === 'parameters' && (
          <div className="space-y-4 text-xs">
            <LockTradeRangeBar candles={ltfCandles} variant="sidebar" />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono-tabular">
                <label htmlFor="st-sens" className="text-[#808080]">
                  Sensitivity (Lookback)
                </label>
                <span className="text-[#DBDBDB] font-semibold">
                  {params.sensitivity}
                </span>
              </div>
              <input
                id="st-sens"
                type="range"
                min={5}
                max={20}
                step={1}
                value={params.sensitivity}
                onChange={(e) =>
                  setBacktestParams((p) => ({
                    ...p,
                    sensitivity: Number(e.target.value),
                  }))
                }
                className="w-full accent-[#089981]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono-tabular">
                <label htmlFor="st-atr" className="text-[#808080]">
                  ATR Zone Multiplier
                </label>
                <span className="text-[#DBDBDB] font-semibold">
                  {params.atrMult.toFixed(2)}
                </span>
              </div>
              <input
                id="st-atr"
                type="range"
                min={0.1}
                max={1.0}
                step={0.05}
                value={params.atrMult}
                onChange={(e) =>
                  setBacktestParams((p) => ({
                    ...p,
                    atrMult: Number(e.target.value),
                  }))
                }
                className="w-full accent-[#089981]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono-tabular">
                <label htmlFor="st-sweeps" className="text-[#808080]">
                  Min Zone Sweeps
                </label>
                <span className="text-[#DBDBDB] font-semibold">
                  {params.minSweeps}
                </span>
              </div>
              <input
                id="st-sweeps"
                type="range"
                min={0}
                max={5}
                step={1}
                value={params.minSweeps}
                onChange={(e) =>
                  setBacktestParams((p) => ({
                    ...p,
                    minSweeps: Number(e.target.value),
                  }))
                }
                className="w-full accent-[#089981]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono-tabular">
                <label htmlFor="st-bias" className="text-[#808080]">
                  Bias Score Threshold
                </label>
                <span className="text-[#DBDBDB] font-semibold">
                  ±{params.biasThreshold}
                </span>
              </div>
              <input
                id="st-bias"
                type="range"
                min={10}
                max={80}
                step={5}
                value={params.biasThreshold}
                onChange={(e) =>
                  setBacktestParams((p) => ({
                    ...p,
                    biasThreshold: Number(e.target.value),
                  }))
                }
                className="w-full accent-[#089981]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono-tabular">
                <label htmlFor="st-spread" className="text-[#808080]">
                  Spread &amp; Commission (%)
                </label>
                <span className="text-[#DBDBDB] font-semibold">
                  {params.spreadPct.toFixed(2)}%
                </span>
              </div>
              <input
                id="st-spread"
                type="range"
                min={0}
                max={0.2}
                step={0.01}
                value={params.spreadPct}
                onChange={(e) =>
                  setBacktestParams((p) => ({
                    ...p,
                    spreadPct: Number(e.target.value),
                  }))
                }
                className="w-full accent-[#089981]"
              />
            </div>

            <div className="pt-2 border-t border-[#2E2E2E] flex items-center justify-between">
              <span className="text-[11px] text-[#808080]">
                Conservative SL priority · 1% dynamic sizing
              </span>
              <button
                type="button"
                onClick={() => setBacktestParams(() => DEFAULT_BACKTEST_PARAMS)}
                className="text-[11px] text-[#808080] hover:text-[#DBDBDB] underline"
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {activeTab === 'results' && (
          <div className="space-y-3">
            {optimizeSummary && (
              <div className="p-2.5 rounded border border-[#3B82F6]/50 bg-[#3B82F6]/10 text-[11px] font-mono-tabular space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold text-[#DBDBDB]">
                    Walk-Forward Auto-Optimize Complete
                  </span>
                  <button
                    type="button"
                    onClick={applyBestParams}
                    className={`px-2 py-1 text-[10px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      optimizeSummary.applied
                        ? 'bg-[#089981]/20 text-[#089981] border border-[#089981]/50'
                        : 'bg-[#3B82F6] text-white hover:bg-[#2563EB]'
                    }`}
                  >
                    {optimizeSummary.applied ? 'Applied to Chart' : 'Apply Best Params'}
                  </button>
                </div>
                <div className="text-[#808080]">
                  Tested {optimizeSummary.combinationsTested} ATR × Sensitivity pairs
                  {lockedRange.enabled ? ' (Locked Range)' : ''} · Best PF:{' '}
                  <span className="text-[#089981] font-semibold">
                    {optimizeSummary.bestProfitFactor}
                  </span>{' '}
                  (Sens {optimizeSummary.bestParams.sensitivity}, ATR{' '}
                  {optimizeSummary.bestParams.atrMult})
                </div>
              </div>
            )}

            {!result ? (
              <div className="p-6 text-center text-xs text-[#808080] border border-dashed border-[#2E2E2E] rounded">
                Click <span className="text-[#089981] font-semibold">Run Backtest</span> or{' '}
                <span className="text-[#3B82F6] font-semibold">Auto-Optimize</span> above to simulate strategy performance.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 font-mono-tabular">
                  <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919]">
                    <div className="text-[10px] text-[#808080]">Net Profit %</div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        result.netProfitPct >= 0
                          ? 'text-[#089981]'
                          : 'text-[#f23645]'
                      }`}
                    >
                      {result.netProfitPct >= 0 ? '+' : ''}
                      {result.netProfitPct.toFixed(2)}%
                    </div>
                  </div>

                  <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919]">
                    <div className="text-[10px] text-[#808080]">Win Rate</div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        result.winRate >= 50
                          ? 'text-[#089981]'
                          : 'text-[#f23645]'
                      }`}
                    >
                      {result.winRate.toFixed(1)}%
                    </div>
                  </div>

                  <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919]">
                    <div className="text-[10px] text-[#808080]">Profit Factor</div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        result.profitFactor === null || result.profitFactor >= 1
                          ? 'text-[#089981]'
                          : 'text-[#f23645]'
                      }`}
                    >
                      {result.profitFactorLabel}
                    </div>
                  </div>

                  <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919]">
                    <div className="text-[10px] text-[#808080]">Max Drawdown</div>
                    <div className="text-base font-bold mt-0.5 text-[#f23645]">
                      -{result.maxDrawdownPct.toFixed(2)}%
                    </div>
                  </div>

                  <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919]">
                    <div className="text-[10px] text-[#808080]">Expectancy</div>
                    <div
                      className={`text-sm font-semibold mt-0.5 ${
                        result.expectancy >= 0
                          ? 'text-[#089981]'
                          : 'text-[#f23645]'
                      }`}
                    >
                      {result.expectancy >= 0 ? '+' : ''}
                      {result.expectancy.toFixed(2)}R
                    </div>
                  </div>

                  <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919]">
                    <div className="text-[10px] text-[#808080]">
                      Avg R / Trades
                    </div>
                    <div className="text-sm font-semibold mt-0.5 text-[#DBDBDB]">
                      {result.averageR >= 0 ? '+' : ''}
                      {result.averageR.toFixed(2)}R ({result.totalTrades})
                    </div>
                  </div>
                </div>

                {/* Equity Curve Sparkline */}
                {equityPath && (
                  <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919] space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                      <span className="text-[#808080]">Equity Curve ($10K)</span>
                      <span
                        className={
                          result.finalEquity >= 10000
                            ? 'text-[#089981] font-semibold'
                            : 'text-[#f23645] font-semibold'
                        }
                      >
                        ${result.finalEquity.toLocaleString()}
                      </span>
                    </div>
                    <svg
                      viewBox="0 0 290 64"
                      className="w-full h-16 overflow-visible"
                      aria-label="Backtest Equity Curve"
                    >
                      <path
                        d={equityPath}
                        fill="none"
                        stroke={
                          result.netProfitPct >= 0 ? '#089981' : '#f23645'
                        }
                        strokeWidth="1.75"
                      />
                    </svg>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'tradelog' && (
          <div>
            {!result || result.trades.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#808080] border border-dashed border-[#2E2E2E] rounded">
                {result
                  ? 'No simulated trades triggered within the selected parameters/range. Try lowering Bias Threshold or expanding Lock Trade Range.'
                  : 'Run a backtest first to inspect simulated trades.'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded border border-[#2E2E2E]">
                <table className="w-full text-left border-collapse text-[11px] font-mono-tabular">
                  <thead>
                    <tr className="bg-[#191919] border-b border-[#2E2E2E] text-[#808080]">
                      <th className="px-2 py-1.5">Date</th>
                      <th className="px-2 py-1.5">Dir</th>
                      <th className="px-2 py-1.5 text-right">Entry</th>
                      <th className="px-2 py-1.5 text-right">Exit</th>
                      <th className="px-2 py-1.5 text-right">R</th>
                      <th className="px-2 py-1.5 text-right">PnL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t) => (
                      <tr
                        key={t.id}
                        className="border-b border-[#2E2E2E]/60 hover:bg-[#1E1E1E]"
                      >
                        <td className="px-2 py-1.5 text-[#808080] whitespace-nowrap">
                          {new Date(t.entryTime * 1000).toLocaleDateString([], {
                            month: '2-digit',
                            day: '2-digit',
                          })}{' '}
                          {new Date(t.entryTime * 1000).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </td>
                        <td
                          className={`px-2 py-1.5 font-semibold ${
                            t.type === 'LONG'
                              ? 'text-[#089981]'
                              : 'text-[#f23645]'
                          }`}
                        >
                          {t.type}
                        </td>
                        <td className="px-2 py-1.5 text-right text-[#DBDBDB]">
                          {t.entryPrice.toFixed(decimals)}
                        </td>
                        <td className="px-2 py-1.5 text-right text-[#DBDBDB]">
                          {t.exitPrice.toFixed(decimals)}
                        </td>
                        <td
                          className={`px-2 py-1.5 text-right font-semibold ${
                            t.rMultiple > 0
                              ? 'text-[#089981]'
                              : t.rMultiple < 0
                                ? 'text-[#f23645]'
                                : 'text-[#808080]'
                          }`}
                        >
                          {t.rMultiple > 0 ? `+${t.rMultiple}` : t.rMultiple}R
                        </td>
                        <td
                          className={`px-2 py-1.5 text-right ${
                            t.pnl >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                          }`}
                        >
                          {t.pnl >= 0 ? `+$${t.pnl}` : `-$${Math.abs(t.pnl)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
