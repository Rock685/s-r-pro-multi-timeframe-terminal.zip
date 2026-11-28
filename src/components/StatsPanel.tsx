import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DashboardStats, MtfSnapshot, PINE_COLORS } from '../types/trading';

interface StatsPanelProps {
  stats: DashboardStats;
  snapshot: MtfSnapshot;
  open: boolean;
  onToggle: () => void;
}

export const StatsPanel: React.FC<StatsPanelProps> = ({
  stats,
  snapshot,
  open,
  onToggle,
}) => {
  if (!open) {
    return (
      <aside
        aria-label="Support & Resistance Pro Statistics Sidebar (Collapsed)"
        className="shrink-0 bg-[#161616] border-t lg:border-t-0 lg:border-l border-[#2E2E2E] flex lg:flex-col items-center justify-between lg:justify-start px-3 py-2 lg:px-0 lg:py-2.5 lg:w-10 gap-3"
      >
        <button
          type="button"
          onClick={onToggle}
          aria-label="Expand Statistics Sidebar"
          title="Expand S&R Pro Statistics"
          className="p-1.5 rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggle}
          className="text-[11px] font-display font-semibold tracking-wider text-[#808080] hover:text-[#DBDBDB] uppercase lg:[writing-mode:vertical-rl] lg:rotate-180 whitespace-nowrap select-none transition-colors"
        >
          S&amp;R Pro Stats ({stats.activeTotal}/{stats.grandTotal})
        </button>
      </aside>
    );
  }

  const cellCls =
    'px-2 py-1.5 border border-[#2E2E2E] font-mono-tabular text-[11px] whitespace-nowrap';

  const biasColor =
    snapshot.bias.biasScore.score >= 30
      ? 'text-[#089981]'
      : snapshot.bias.biasScore.score <= -30
        ? 'text-[#f23645]'
        : 'text-[#808080]';

  return (
    <aside
      aria-label="Support & Resistance Pro Statistics Sidebar"
      className="w-full lg:w-[300px] xl:w-[324px] shrink-0 bg-[#161616] border-t lg:border-t-0 lg:border-l border-[#2E2E2E] flex flex-col min-h-0 overflow-y-auto"
    >
      {/* Sidebar Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-[#2E2E2E] bg-[#191919] shrink-0">
        <div className="min-w-0">
          <h2 className="font-display text-xs font-semibold tracking-wide text-[#DBDBDB] truncate">
            S&amp;R Pro Statistics
          </h2>
          <p className="text-[10px] font-mono-tabular text-[#808080] truncate">
            {snapshot.symbol} · HTF {snapshot.timeframes.htf}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggle}
          aria-label="Collapse Statistics Sidebar"
          title="Collapse S&R Pro Statistics"
          className="p-1 rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#808080] hover:text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Main Statistics Table */}
      <div className="p-3 space-y-3">
        <div className="overflow-x-auto rounded border border-[#2E2E2E]">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#191919]">
                <th
                  className={`${cellCls} text-left`}
                  style={{ color: PINE_COLORS.HEADERS }}
                >
                  Metric
                </th>
                <th
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.BULL_COLOR }}
                >
                  Sup
                </th>
                <th
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.BEAR_COLOR }}
                >
                  Res
                </th>
                <th
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.HEADERS }}
                >
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td
                  className={`${cellCls} text-left`}
                  style={{ color: PINE_COLORS.HEADERS }}
                >
                  Active / Total
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.supActive}/{stats.supTotal}
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.resActive}/{stats.resTotal}
                </td>
                <td
                  className={`${cellCls} text-right font-semibold`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.activeTotal}/{stats.grandTotal}
                </td>
              </tr>
              <tr>
                <td
                  className={`${cellCls} text-left`}
                  style={{ color: PINE_COLORS.HEADERS }}
                >
                  Mitigated %
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.supMitigatedPct}%
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.resMitigatedPct}%
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.totalMitigatedPct}%
                </td>
              </tr>
              <tr>
                <td
                  className={`${cellCls} text-left`}
                  style={{ color: PINE_COLORS.HEADERS }}
                >
                  Avg Duration
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.supAvgDuration}b
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.resAvgDuration}b
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.totalAvgDuration}b
                </td>
              </tr>
              <tr>
                <td
                  className={`${cellCls} text-left`}
                  style={{ color: PINE_COLORS.HEADERS }}
                >
                  Avg Volume
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.supAvgVolume}
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.resAvgVolume}
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.totalAvgVolume}
                </td>
              </tr>
              <tr>
                <td
                  className={`${cellCls} text-left`}
                  style={{ color: PINE_COLORS.HEADERS }}
                >
                  Total Sweeps
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.supSweeps}
                </td>
                <td
                  className={`${cellCls} text-right`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.resSweeps}
                </td>
                <td
                  className={`${cellCls} text-right font-semibold`}
                  style={{ color: PINE_COLORS.DATA }}
                >
                  {stats.totalSweeps}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Multi-Timeframe Structure Summary */}
        <div className="rounded border border-[#2E2E2E] bg-[#191919] p-2.5 space-y-2 text-[11px] font-mono-tabular">
          <div className="flex items-center justify-between border-b border-[#2E2E2E] pb-1.5">
            <span className="font-display font-semibold text-[#DBDBDB]">
              MTF Alignment
            </span>
            <span className={`font-semibold ${biasColor}`}>
              {snapshot.bias.biasScore.direction} (
              {snapshot.bias.biasScore.score > 0 ? '+' : ''}
              {snapshot.bias.biasScore.score})
            </span>
          </div>

          <div className="flex items-center justify-between text-[#808080]">
            <span>HTF ({snapshot.timeframes.htf})</span>
            <span className="text-[#DBDBDB]">
              {snapshot.htf.dashboard.activeTotal} active ·{' '}
              {snapshot.htf.lastSwingType}
            </span>
          </div>

          <div className="flex items-center justify-between text-[#808080]">
            <span>Bias ({snapshot.timeframes.bias})</span>
            <span className="text-[#DBDBDB]">
              {snapshot.bias.dashboard.activeTotal} active ·{' '}
              {snapshot.bias.dashboard.totalSweeps} sweeps
            </span>
          </div>

          <div className="flex items-center justify-between text-[#808080]">
            <span>Entry ({snapshot.timeframes.ltf})</span>
            <span className="text-[#DBDBDB]">
              {snapshot.ltf.dashboard.activeTotal} active ·{' '}
              {snapshot.ltf.signals.length} signals
            </span>
          </div>
        </div>

        {/* Bias Breakdown Table (Mimics Bias Context Chart HUD) */}
        <div
          aria-label="Bias Breakdown"
          className="rounded border border-[#2E2E2E] bg-[#191919] p-2.5 space-y-2 text-[11px] font-mono-tabular"
        >
          <div className="flex items-center justify-between border-b border-[#2E2E2E] pb-1.5">
            <span className="font-display font-semibold text-[#DBDBDB]">
              Bias Breakdown
            </span>
            <span className={`font-semibold ${biasColor}`}>
              {snapshot.bias.biasScore.score > 0
                ? `+${snapshot.bias.biasScore.score}`
                : snapshot.bias.biasScore.score}{' '}
              {snapshot.bias.biasScore.direction}
            </span>
          </div>

          <table className="w-full border-collapse text-[11px]">
            <tbody>
              {[
                {
                  label: 'EMA(50)',
                  reason:
                    snapshot.bias.biasScore.emaDelta > 0
                      ? 'Close > EMA50'
                      : 'Close < EMA50',
                  delta: snapshot.bias.biasScore.emaDelta,
                },
                {
                  label: 'HTF Prox',
                  reason:
                    snapshot.bias.biasScore.proximityDelta > 0
                      ? 'Near HTF Sup'
                      : snapshot.bias.biasScore.proximityDelta < 0
                        ? 'Near HTF Res'
                        : 'Mid-Range',
                  delta: snapshot.bias.biasScore.proximityDelta,
                },
                {
                  label:
                    snapshot.htf.lastSwingType === 'HH_HL'
                      ? 'HH/HL'
                      : snapshot.htf.lastSwingType === 'LH_LL'
                        ? 'LL/HL'
                        : 'Swing',
                  reason:
                    snapshot.htf.lastSwingType === 'HH_HL'
                      ? 'Bullish Structure'
                      : snapshot.htf.lastSwingType === 'LH_LL'
                        ? 'Bearish Structure'
                        : 'Neutral Range',
                  delta: snapshot.bias.biasScore.swingDelta,
                },
                {
                  label: 'Sweep',
                  reason:
                    snapshot.bias.biasScore.sweepDelta > 0
                      ? 'Sup Swept'
                      : snapshot.bias.biasScore.sweepDelta < 0
                        ? 'Res Swept'
                        : 'No Recent Sweep',
                  delta: snapshot.bias.biasScore.sweepDelta,
                },
              ].map((row) => {
                const colorCls =
                  row.delta > 0
                    ? 'text-[#089981]'
                    : row.delta < 0
                      ? 'text-[#f23645]'
                      : 'text-[#808080]';
                const formatted =
                  row.delta > 0 ? `+${row.delta}` : `${row.delta}`;
                return (
                  <tr
                    key={row.label}
                    className="border-b border-[#2E2E2E]/50 last:border-b-0"
                  >
                    <td className="py-1 text-[#DBDBDB] font-medium">
                      {row.label}
                    </td>
                    <td className="py-1 text-[#808080] text-[10px]">
                      {row.reason}
                    </td>
                    <td className={`py-1 text-right font-semibold ${colorCls}`}>
                      [{formatted}]
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </aside>
  );
};
