import { useEffect, useMemo } from 'react';
import { BacktestTrade, EntrySignal, Level } from './types/trading';
import { useTradingStore } from './store/useTradingStore';
import { BiasPane } from './components/BiasPane';
import { ChartPane } from './components/ChartPane';
import { CorrelationHeatmapModal } from './components/CorrelationHeatmapModal';
import { JournalPanel } from './components/JournalPanel';
import { computeConsideredRiskReward } from './components/Layout';
import { LockTradeRangeBar } from './components/LockTradeRangeBar';
import { SettingsDrawer } from './components/SettingsDrawer';
import { SettingsModal } from './components/SettingsModal';
import { StatsPanel } from './components/StatsPanel';
import { StrategyTester } from './components/StrategyTester';
import { TopBar } from './components/TopBar';
import { TradeChecklistPanel } from './components/TradeChecklistPanel';

const EMPTY_LEVELS: Level[] = [];
const EMPTY_BT_TRADES: BacktestTrade[] = [];
const EMPTY_SIGNALS: EntrySignal[] = [];

export default function App() {
  const config = useTradingStore((s) => s.config);
  const snapshot = useTradingStore((s) => s.snapshot);
  const layoutMode = useTradingStore((s) => s.layoutMode);
  const projectHtfZones = useTradingStore((s) => s.projectHtfZones);
  const statsSidebarOpen = useTradingStore((s) => s.statsSidebarOpen);
  const rrToolEnabled = useTradingStore((s) => s.rrToolEnabled);
  const backtestResult = useTradingStore((s) => s.backtestResult);
  const showBacktestTrades = useTradingStore((s) => s.showBacktestTrades);
  const openPaperTrades = useTradingStore((s) => s.openPaperTrades);
  const signalHistoryForSymbol = useTradingStore(
    (s) => s.signalHistoryBySymbol[s.config.market.symbol] ?? EMPTY_SIGNALS
  );
  const startFeed = useTradingStore((s) => s.startFeed);
  const saveSignalToJournal = useTradingStore((s) => s.saveSignalToJournal);
  const toggleStatsSidebar = useTradingStore((s) => s.toggleStatsSidebar);
  const toggleRrTool = useTradingStore((s) => s.toggleRrTool);

  useEffect(() => {
    return startFeed();
  }, [startFeed]);

  const symbolPaperTrades = useMemo(
    () =>
      openPaperTrades.filter(
        (t) => t.symbol === config.market.symbol && t.status === 'OPEN'
      ),
    [openPaperTrades, config.market.symbol]
  );

  const persistedLtfSignals = useMemo(() => {
    const live = snapshot?.ltf.signals ?? EMPTY_SIGNALS;
    if (signalHistoryForSymbol.length === 0) return live;
    const byId = new Map<string, EntrySignal>();
    for (const s of signalHistoryForSymbol) byId.set(s.id, s);
    for (const s of live) byId.set(s.id, s);
    return Array.from(byId.values()).sort((a, b) => a.time - b.time);
  }, [signalHistoryForSymbol, snapshot]);

  const consideredRrOverlay = useMemo(() => {
    if (!snapshot || !rrToolEnabled) return null;
    return computeConsideredRiskReward(snapshot);
  }, [snapshot, rrToolEnabled]);

  if (!snapshot) {
    return (
      <div className="min-h-screen bg-[#161616] text-[#DBDBDB] flex items-center justify-center text-sm">
        Loading market structure...
      </div>
    );
  }

  const projectedLevels = projectHtfZones
    ? snapshot.htf.visibleLevels
    : EMPTY_LEVELS;
  const btTrades = backtestResult?.trades ?? EMPTY_BT_TRADES;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#161616] text-[#DBDBDB] overflow-x-hidden lg:overflow-hidden">
      <TopBar />

      {/* Dual-Handle Lock Trade Range Selector directly above the 3 charts */}
      <LockTradeRangeBar candles={snapshot.ltf.candles} variant="topbar" />

      {/* Main Workspace: 3-Pane Chart Grid + Collapsible Right Sidebars (S&R Stats & Strategy Tester) */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <main
          className={`flex-1 min-w-0 min-h-0 p-2.5 gap-2.5 grid ${
            layoutMode === 'side-by-side'
              ? 'grid-cols-1 lg:grid-cols-3'
              : 'grid-cols-1 overflow-y-auto'
          }`}
        >
          {/* Pane 1: HTF Structure & Major S&R */}
          <div className="flex flex-col min-w-0 min-h-[380px] lg:min-h-0 h-full">
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <ChartPane
                paneId="htf"
                title="HTF Structure"
                timeframeLabel={snapshot.timeframes.htf}
                subtitle="Major S&R Zones & Swings"
                candles={snapshot.htf.candles}
                visibleLevels={snapshot.htf.visibleLevels}
                markers={snapshot.htf.markers}
                config={config}
              />
            </div>
          </div>

          {/* Pane 2: Bias Directional Context */}
          <BiasPane
            timeframeLabel={snapshot.timeframes.bias}
            candles={snapshot.bias.candles}
            visibleLevels={snapshot.bias.visibleLevels}
            projectedHtfLevels={projectedLevels}
            markers={snapshot.bias.markers}
            biasScore={snapshot.bias.biasScore}
            lastSwingType={snapshot.htf.lastSwingType}
            config={config}
          />

          {/* Pane 3: Confirmation & Entry Execution + R:R Tool + Backtest Trade Overlays */}
          <div className="flex flex-col min-w-0 min-h-[460px] lg:min-h-0 h-full border border-[#2E2E2E] rounded-md overflow-hidden bg-[#161616]">
            <div className="flex-1 flex flex-col min-w-0 min-h-0 [&>section]:border-0 [&>section]:rounded-none">
              <ChartPane
                paneId="ltf"
                title="Confirmation & Entry"
                timeframeLabel={snapshot.timeframes.ltf}
                subtitle="Sweeps, Breakouts & Triggers"
                candles={snapshot.ltf.candles}
                visibleLevels={snapshot.ltf.visibleLevels}
                projectedHtfLevels={projectedLevels}
                markers={snapshot.ltf.markers}
                signals={persistedLtfSignals}
                checklist={snapshot.ltf.checklist}
                currentAtr={snapshot.ltf.currentAtr}
                openPaperTrades={symbolPaperTrades}
                riskRewardOverlay={consideredRrOverlay}
                backtestTrades={btTrades}
                showBacktestTrades={showBacktestTrades}
                config={config}
                headerActions={
                  <button
                    type="button"
                    onClick={toggleRrTool}
                    title="Toggle visual Risk/Reward position zone on Entry chart"
                    className={`px-1.5 py-0.5 text-[10px] font-mono-tabular rounded border transition-colors whitespace-nowrap shrink-0 ${
                      rrToolEnabled
                        ? 'border-[#089981]/70 text-[#089981] bg-[#089981]/10'
                        : 'border-[#2E2E2E] text-[#808080] bg-[#161616]'
                    }`}
                  >
                    R:R {consideredRrOverlay ? `${consideredRrOverlay.rr}R` : 'Tool'}
                  </button>
                }
              />
            </div>
            <TradeChecklistPanel
              checklist={snapshot.ltf.checklist}
              signals={persistedLtfSignals}
              onLogTrade={saveSignalToJournal}
            />
          </div>
        </main>

        <StatsPanel
          stats={snapshot.htf.dashboard}
          snapshot={snapshot}
          open={statsSidebarOpen}
          onToggle={toggleStatsSidebar}
        />

        <StrategyTester />
      </div>

      <SettingsDrawer />
      <SettingsModal />
      <JournalPanel />
      <CorrelationHeatmapModal />
    </div>
  );
}
