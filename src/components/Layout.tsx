import React, { useEffect, useMemo } from 'react';
import { getSymbolDecimals } from '../engine/defaultConfig';
import { useTradingStore } from '../store/useTradingStore';
import { Level, MtfSnapshot, RiskRewardOverlay } from '../types/trading';
import { BiasGaugePanel } from './BiasGaugePanel';
import { ChartPane } from './ChartPane';
import { JournalPanel } from './JournalPanel';
import { SettingsDrawer } from './SettingsDrawer';
import { StatsPanel } from './StatsPanel';
import { TopBar } from './TopBar';
import { TradeChecklistPanel } from './TradeChecklistPanel';

const EMPTY_LEVELS: Level[] = [];

export function computeConsideredRiskReward(
  snapshot: MtfSnapshot
): RiskRewardOverlay | null {
  const { signals, checklist, candles, visibleLevels, currentAtr } = snapshot.ltf;
  if (candles.length === 0) return null;

  const decimals = getSymbolDecimals(snapshot.symbol);
  const roundPrice = (v: number) => Number(v.toFixed(decimals));

  // 1. Prefer latest confirmed entry signal when present
  const latestSignal = signals[signals.length - 1];
  if (latestSignal) {
    return {
      side: latestSignal.side,
      entry: latestSignal.entry,
      stop: latestSignal.stop,
      target: latestSignal.tp1,
      rr: latestSignal.rr,
      startTime: latestSignal.time,
      isConfirmed: true,
    };
  }

  // 2. Otherwise project a considered Risk/Reward zone when directional bias/setup is active
  const lastBar = candles[candles.length - 1];
  const biasDir = snapshot.bias.biasScore.direction;
  const activeSide: 'BUY' | 'SELL' | null =
    checklist.side === 'LONG'
      ? 'BUY'
      : checklist.side === 'SHORT'
        ? 'SELL'
        : biasDir === 'BULLISH'
          ? 'BUY'
          : biasDir === 'BEARISH'
            ? 'SELL'
            : null;

  if (!activeSide) return null;

  const atr = Math.max(currentAtr || lastBar.close * 0.0025, lastBar.close * 0.0005);
  const entry = lastBar.close;
  const startBar = candles[Math.max(0, candles.length - 12)];

  if (activeSide === 'BUY') {
    const activeSupports = visibleLevels
      .filter((l) => l.isSupport && !l.isMitigated && l.btm < entry)
      .sort((a, b) => b.basePrice - a.basePrice);
    const nearestSup = activeSupports[0];
    const stop = roundPrice(
      nearestSup ? nearestSup.btm - atr * 0.25 : entry - atr * 1.4
    );
    const risk = Math.max(entry - stop, atr * 0.3);

    const activeResistances = visibleLevels
      .filter((l) => !l.isSupport && !l.isMitigated && l.btm > entry + risk * 1.2)
      .sort((a, b) => a.btm - b.btm);
    const target = roundPrice(
      activeResistances[0] ? activeResistances[0].btm : entry + risk * 2.0
    );
    const rr = Number(Math.max(0.5, (target - entry) / risk).toFixed(2));

    return {
      side: 'BUY',
      entry: roundPrice(entry),
      stop,
      target,
      rr,
      startTime: startBar.time,
      isConfirmed: false,
    };
  }

  const activeResistances = visibleLevels
    .filter((l) => !l.isSupport && !l.isMitigated && l.top > entry)
    .sort((a, b) => a.basePrice - b.basePrice);
  const nearestRes = activeResistances[0];
  const stop = roundPrice(
    nearestRes ? nearestRes.top + atr * 0.25 : entry + atr * 1.4
  );
  const risk = Math.max(stop - entry, atr * 0.3);

  const activeSupports = visibleLevels
    .filter((l) => l.isSupport && !l.isMitigated && l.top < entry - risk * 1.2)
    .sort((a, b) => b.top - a.top);
  const target = roundPrice(
    activeSupports[0] ? activeSupports[0].top : entry - risk * 2.0
  );
  const rr = Number(Math.max(0.5, (entry - target) / risk).toFixed(2));

  return {
    side: 'SELL',
    entry: roundPrice(entry),
    stop,
    target,
    rr,
    startTime: startBar.time,
    isConfirmed: false,
  };
}

export const Layout: React.FC = () => {
  const config = useTradingStore((s) => s.config);
  const snapshot = useTradingStore((s) => s.snapshot);
  const layoutMode = useTradingStore((s) => s.layoutMode);
  const projectHtfZones = useTradingStore((s) => s.projectHtfZones);
  const statsSidebarOpen = useTradingStore((s) => s.statsSidebarOpen);
  const rrToolEnabled = useTradingStore((s) => s.rrToolEnabled);
  const startFeed = useTradingStore((s) => s.startFeed);
  const saveSignalToJournal = useTradingStore((s) => s.saveSignalToJournal);
  const toggleStatsSidebar = useTradingStore((s) => s.toggleStatsSidebar);
  const toggleRrTool = useTradingStore((s) => s.toggleRrTool);

  useEffect(() => {
    return startFeed();
  }, [startFeed]);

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

  const projectedLevels = projectHtfZones ? snapshot.htf.visibleLevels : EMPTY_LEVELS;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#161616] text-[#DBDBDB] overflow-x-hidden lg:overflow-hidden">
      <TopBar />

      {/* Main Workspace: 3-Pane Chart Grid + Collapsible Right Stats Sidebar */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <main
          className={`flex-1 min-w-0 min-h-0 p-2.5 gap-2.5 grid ${
            layoutMode === 'side-by-side'
              ? 'grid-cols-1 lg:grid-cols-3'
              : 'grid-cols-1 overflow-y-auto'
          }`}
        >
          {/* Pane 1: HTF Structure & Major S&R (Clean canvas without floating table) */}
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
          <div className="flex flex-col min-w-0 min-h-[460px] lg:min-h-0 h-full border border-[#2E2E2E] rounded-md overflow-hidden bg-[#161616]">
            <div className="flex-1 flex flex-col min-w-0 min-h-0 [&>section]:border-0 [&>section]:rounded-none">
              <ChartPane
                paneId="bias"
                title="Bias Context"
                timeframeLabel={snapshot.timeframes.bias}
                subtitle="EMA(50) & HTF Zone Alignment"
                candles={snapshot.bias.candles}
                visibleLevels={snapshot.bias.visibleLevels}
                projectedHtfLevels={projectedLevels}
                markers={snapshot.bias.markers}
                config={config}
              />
            </div>
            <BiasGaugePanel
              biasScore={snapshot.bias.biasScore}
              lastSwingType={snapshot.htf.lastSwingType}
            />
          </div>

          {/* Pane 3: Confirmation / Entry Execution + Visual R:R Tool */}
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
                signals={snapshot.ltf.signals}
                riskRewardOverlay={consideredRrOverlay}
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
              signals={snapshot.ltf.signals}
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
      </div>

      <SettingsDrawer />
      <JournalPanel />
    </div>
  );
};
