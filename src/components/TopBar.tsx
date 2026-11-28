import React from 'react';
import {
  BookOpen,
  Columns3,
  Crosshair,
  FlaskConical,
  GitCommitHorizontal,
  Grid3X3,
  Layers,
  Pause,
  Play,
  Rows3,
  Settings,
  ZoomIn,
} from 'lucide-react';
import { BASE_LTF_OPTIONS, SYMBOL_GROUPS } from '../engine/defaultConfig';
import { useTradingStore } from '../store/useTradingStore';
import { DetectionMethod } from '../types/trading';
import { AlertManager } from './AlertManager';
import { TradingStatsPanel } from './TradingStatsPanel';

const METHODS: DetectionMethod[] = ['Donchian', 'Pivots', 'CSID', 'ZigZag'];

export const TopBar: React.FC = () => {
  const config = useTradingStore((s) => s.config);
  const snapshot = useTradingStore((s) => s.snapshot);
  const layoutMode = useTradingStore((s) => s.layoutMode);
  const crosshairSync = useTradingStore((s) => s.crosshairSync);
  const zoomSync = useTradingStore((s) => s.zoomSync);
  const projectHtfZones = useTradingStore((s) => s.projectHtfZones);
  const isPaused = useTradingStore((s) => s.isPaused);
  const journalCount = useTradingStore((s) => s.journal.length);
  const strategyTesterOpen = useTradingStore((s) => s.strategyTesterOpen);
  const correlationOpen = useTradingStore((s) => s.correlationOpen);
  const showBacktestTrades = useTradingStore((s) => s.showBacktestTrades);
  const backtestTradeCount = useTradingStore(
    (s) => s.backtestResult?.trades.length ?? 0
  );

  const setConfig = useTradingStore((s) => s.setConfig);
  const setLayoutMode = useTradingStore((s) => s.setLayoutMode);
  const toggleCrosshairSync = useTradingStore((s) => s.toggleCrosshairSync);
  const toggleZoomSync = useTradingStore((s) => s.toggleZoomSync);
  const toggleProjectHtfZones = useTradingStore((s) => s.toggleProjectHtfZones);
  const togglePaused = useTradingStore((s) => s.togglePaused);
  const setJournalOpen = useTradingStore((s) => s.setJournalOpen);
  const setSettingsModalOpen = useTradingStore((s) => s.setSettingsModalOpen);
  const toggleStrategyTester = useTradingStore((s) => s.toggleStrategyTester);
  const setCorrelationOpen = useTradingStore((s) => s.setCorrelationOpen);
  const toggleShowBacktestTrades = useTradingStore(
    (s) => s.toggleShowBacktestTrades
  );

  return (
    <header className="w-full bg-[#161616] border-b border-[#2E2E2E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
      {/* Zone 1: Wordmark & Symbol Selector */}
      <div className="flex items-center gap-3">
        <span className="font-display text-sm font-bold tracking-tight text-[#DBDBDB] whitespace-nowrap shrink-0">
          S&amp;R Pro Toolkit
        </span>
        <span className="text-[#2E2E2E]">|</span>
        <select
          aria-label="Trading Symbol"
          value={config.market.symbol}
          onChange={(e) =>
            setConfig((c) => ({
              ...c,
              market: { ...c.market, symbol: e.target.value },
            }))
          }
          className="bg-[#1F1F1F] border border-[#2E2E2E] rounded px-2.5 py-1 text-xs font-mono-tabular font-semibold text-[#DBDBDB] focus:outline-none focus:border-[#089981]"
        >
          {SYMBOL_GROUPS.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>

        {/* Timeframe Multiplier Chain */}
        <div className="flex items-center gap-1.5 text-xs font-mono-tabular text-[#808080]">
          <select
            aria-label="Base LTF Timeframe"
            value={config.market.baseLtfTimeframe}
            onChange={(e) =>
              setConfig((c) => ({
                ...c,
                market: { ...c.market, baseLtfTimeframe: e.target.value },
              }))
            }
            className="bg-[#1F1F1F] border border-[#2E2E2E] rounded px-2 py-1 text-xs text-[#DBDBDB] focus:outline-none focus:border-[#089981]"
          >
            {BASE_LTF_OPTIONS.map((tf) => (
              <option key={tf} value={tf}>
                LTF {tf}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1 bg-[#1F1F1F] border border-[#2E2E2E] rounded px-2 py-1">
            <span>Bias×</span>
            <input
              type="number"
              min={1}
              max={24}
              value={config.market.biasMultiplier}
              onChange={(e) =>
                setConfig((c) => ({
                  ...c,
                  market: {
                    ...c.market,
                    biasMultiplier: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                  },
                }))
              }
              className="w-9 bg-transparent text-[#DBDBDB] text-center focus:outline-none"
            />
          </label>

          <label className="flex items-center gap-1 bg-[#1F1F1F] border border-[#2E2E2E] rounded px-2 py-1">
            <span>HTF×</span>
            <input
              type="number"
              min={1}
              max={24}
              value={config.market.htfMultiplier}
              onChange={(e) =>
                setConfig((c) => ({
                  ...c,
                  market: {
                    ...c.market,
                    htfMultiplier: Math.max(1, Math.min(24, Number(e.target.value) || 1)),
                  },
                }))
              }
              className="w-9 bg-transparent text-[#DBDBDB] text-center focus:outline-none"
            />
          </label>

          {snapshot && (
            <span className="hidden xl:inline text-[11px] text-[#808080] pl-1 whitespace-nowrap">
              {snapshot.timeframes.htf} / {snapshot.timeframes.bias} / {snapshot.timeframes.ltf}
            </span>
          )}
        </div>
      </div>

      {/* Zone 2: Detection Method & Sync Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Detection Method Segmented Bar */}
        <div className="flex items-center bg-[#1F1F1F] border border-[#2E2E2E] rounded p-0.5">
          {METHODS.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() =>
                setConfig((c) => ({
                  ...c,
                  detection: { ...c.detection, method: m },
                }))
              }
              className={`px-2.5 py-1 text-xs rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                config.detection.method === m
                  ? 'bg-[#2E2E2E] text-[#DBDBDB] font-medium'
                  : 'text-[#808080] hover:text-[#DBDBDB]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Sync Toggles */}
        <button
          type="button"
          onClick={toggleCrosshairSync}
          title="Sync crosshair across all 3 panes"
          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
            crosshairSync
              ? 'border-[#089981]/70 text-[#089981] bg-[#089981]/10'
              : 'border-[#2E2E2E] text-[#808080] bg-[#1F1F1F]'
          }`}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span>Crosshair</span>
        </button>

        <button
          type="button"
          onClick={toggleZoomSync}
          title="Sync zoom and scroll across all 3 panes"
          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
            zoomSync
              ? 'border-[#089981]/70 text-[#089981] bg-[#089981]/10'
              : 'border-[#2E2E2E] text-[#808080] bg-[#1F1F1F]'
          }`}
        >
          <ZoomIn className="w-3.5 h-3.5" />
          <span>Zoom</span>
        </button>

        <button
          type="button"
          onClick={toggleProjectHtfZones}
          title="Project HTF S&R levels onto Bias and LTF panes"
          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
            projectHtfZones
              ? 'border-[#089981]/70 text-[#089981] bg-[#089981]/10'
              : 'border-[#2E2E2E] text-[#808080] bg-[#1F1F1F]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>HTF Proj</span>
        </button>

        {/* Layout Mode Toggle */}
        <div className="flex items-center bg-[#1F1F1F] border border-[#2E2E2E] rounded p-0.5">
          <button
            type="button"
            onClick={() => setLayoutMode('side-by-side')}
            title="Side-by-side 3 columns"
            className={`p-1 rounded-sm transition-colors ${
              layoutMode === 'side-by-side'
                ? 'bg-[#2E2E2E] text-[#DBDBDB]'
                : 'text-[#808080] hover:text-[#DBDBDB]'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('vertical-stack')}
            title="Vertical stack"
            className={`p-1 rounded-sm transition-colors ${
              layoutMode === 'vertical-stack'
                ? 'bg-[#2E2E2E] text-[#DBDBDB]'
                : 'text-[#808080] hover:text-[#DBDBDB]'
            }`}
          >
            <Rows3 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Feed Play/Pause */}
        <button
          type="button"
          onClick={togglePaused}
          title={isPaused ? 'Resume live bars' : 'Pause live bars'}
          className="flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors whitespace-nowrap shrink-0"
        >
          {isPaused ? (
            <>
              <Play className="w-3.5 h-3.5 text-[#089981]" />
              <span>Resume</span>
            </>
          ) : (
            <>
              <Pause className="w-3.5 h-3.5 text-[#808080]" />
              <span>Pause</span>
            </>
          )}
        </button>

        {/* Live Trading Performance Stats */}
        <TradingStatsPanel variant="header" />

        {/* Correlation Heat-Map Button */}
        <button
          type="button"
          onClick={() => setCorrelationOpen(!correlationOpen)}
          title="Open Real-Time Cross-Asset Correlation Heat-Map"
          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
            correlationOpen
              ? 'border-[#089981]/70 text-[#089981] bg-[#089981]/10'
              : 'border-[#2E2E2E] text-[#DBDBDB] bg-[#1F1F1F] hover:bg-[#2E2E2E]'
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5 text-[#089981]" />
          <span>Correlation</span>
        </button>

        {/* Show Backtest Trades Toggle */}
        <button
          type="button"
          onClick={toggleShowBacktestTrades}
          title="Toggle simulated backtest entry arrows & TP/SL lines on Entry chart"
          className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
            showBacktestTrades
              ? 'border-[#3B82F6]/70 text-[#3B82F6] bg-[#3B82F6]/10'
              : 'border-[#2E2E2E] text-[#808080] bg-[#1F1F1F] hover:text-[#DBDBDB]'
          }`}
        >
          <GitCommitHorizontal className="w-3.5 h-3.5" />
          <span>
            Show Backtest Trades
            {backtestTradeCount > 0 ? ` (${backtestTradeCount})` : ''}
          </span>
        </button>

        {/* Alert Manager Bell & Dropdown */}
        <AlertManager />

        {/* Journal Button */}
        <button
          type="button"
          onClick={() => setJournalOpen(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#808080]" />
          <span>Journal ({journalCount})</span>
        </button>

        {/* Chart Aesthetics Settings Gear Button */}
        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          aria-label="Chart Aesthetics Settings"
          title="Chart Aesthetics & Display Settings"
          className="flex items-center justify-center p-1.5 rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors shrink-0"
        >
          <Settings className="w-3.5 h-3.5 text-[#808080]" />
        </button>

        {/* Strategy Tester Sidebar Button */}
        <button
          type="button"
          onClick={toggleStrategyTester}
          className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
            strategyTesterOpen
              ? 'bg-[#0aa88e] text-[#161616] ring-1 ring-[#089981]'
              : 'bg-[#089981] text-[#161616] hover:bg-[#0aa88e]'
          }`}
        >
          <FlaskConical className="w-3.5 h-3.5" />
          <span>Strategy Tester</span>
        </button>
      </div>
    </header>
  );
};
