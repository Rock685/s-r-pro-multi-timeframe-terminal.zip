import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  computeTradingStats,
  useTradingStore,
} from '../store/useTradingStore';

interface TradingStatsPanelProps {
  variant?: 'header' | 'panel';
}

export const TradingStatsPanel: React.FC<TradingStatsPanelProps> = ({
  variant = 'header',
}) => {
  const journal = useTradingStore((s) => s.journal);
  const [collapsed, setCollapsed] = useState(false);

  const stats = useMemo(() => computeTradingStats(journal), [journal]);

  const winRateColor =
    stats.totalTrades === 0
      ? 'text-[#808080]'
      : stats.winRatePct >= 50
        ? 'text-[#089981]'
        : 'text-[#f23645]';

  const pfColor =
    stats.totalTrades === 0 || stats.profitFactorLabel === 'N/A'
      ? 'text-[#808080]'
      : stats.profitFactor === null || stats.profitFactor >= 1
        ? 'text-[#089981]'
        : 'text-[#f23645]';

  const avgRRColor =
    stats.totalTrades === 0
      ? 'text-[#808080]'
      : stats.averageRR > 0
        ? 'text-[#089981]'
        : stats.averageRR < 0
          ? 'text-[#f23645]'
          : 'text-[#DBDBDB]';

  const expectancyColor =
    stats.totalTrades === 0
      ? 'text-[#808080]'
      : stats.expectancy > 0
        ? 'text-[#089981]'
        : stats.expectancy < 0
          ? 'text-[#f23645]'
          : 'text-[#DBDBDB]';

  if (variant === 'header') {
    return (
      <div
        aria-label="Trading Performance Stats"
        className="flex items-center gap-3 px-2.5 py-1 rounded border border-[#2E2E2E] bg-[#161616] text-[11px] font-mono-tabular whitespace-nowrap shrink-0"
      >
        <span className="text-[#808080]">
          Trades{' '}
          <span className="text-[#DBDBDB] font-semibold">
            {stats.totalTrades}
          </span>
        </span>
        <span className="text-[#2E2E2E]">|</span>
        <span className="text-[#808080]">
          WR{' '}
          <span className={`font-semibold ${winRateColor}`}>
            {stats.totalTrades > 0 ? `${stats.winRatePct.toFixed(1)}%` : '0.0%'}
          </span>
        </span>
        <span className="text-[#2E2E2E]">|</span>
        <span className="text-[#808080]">
          PF{' '}
          <span className={`font-semibold ${pfColor}`}>
            {stats.profitFactorLabel}
          </span>
        </span>
        <span className="text-[#2E2E2E]">|</span>
        <span className="text-[#808080]">
          Avg R{' '}
          <span className={`font-semibold ${avgRRColor}`}>
            {stats.averageRR >= 0 && stats.totalTrades > 0 ? '+' : ''}
            {stats.averageRR.toFixed(2)}R
          </span>
        </span>
        <span className="hidden 2xl:inline text-[#2E2E2E]">|</span>
        <span className="hidden 2xl:inline text-[#808080]">
          Exp{' '}
          <span className={`font-semibold ${expectancyColor}`}>
            {stats.expectancy >= 0 && stats.totalTrades > 0 ? '+' : ''}
            {stats.expectancy.toFixed(2)}R
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="bg-[#161616] border-t border-[#2E2E2E] text-xs">
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-[#1B1B1B] transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="font-display font-semibold text-[#DBDBDB]">
            Performance Stats
          </span>
          <span className="text-[#808080]">·</span>
          <span className="font-mono-tabular text-[11px] text-[#808080]">
            {stats.wins}W / {stats.losses}L / {stats.breakevens}BE
          </span>
        </div>
        {collapsed ? (
          <ChevronDown className="w-3.5 h-3.5 text-[#808080]" />
        ) : (
          <ChevronUp className="w-3.5 h-3.5 text-[#808080]" />
        )}
      </button>

      {!collapsed && (
        <div className="grid grid-cols-3 gap-2 px-3 pb-3 font-mono-tabular">
          <div className="p-2 rounded border border-[#2E2E2E] bg-[#191919]">
            <div className="text-[10px] text-[#808080]">Total Trades</div>
            <div className="text-sm font-semibold text-[#DBDBDB] mt-0.5">
              {stats.totalTrades}
            </div>
          </div>

          <div className="p-2 rounded border border-[#2E2E2E] bg-[#191919]">
            <div className="text-[10px] text-[#808080]">Win Rate</div>
            <div className={`text-sm font-semibold mt-0.5 ${winRateColor}`}>
              {stats.winRatePct.toFixed(1)}%
            </div>
          </div>

          <div className="p-2 rounded border border-[#2E2E2E] bg-[#191919]">
            <div className="text-[10px] text-[#808080]">Profit Factor</div>
            <div className={`text-sm font-semibold mt-0.5 ${pfColor}`}>
              {stats.profitFactorLabel}
            </div>
          </div>

          <div className="p-2 rounded border border-[#2E2E2E] bg-[#191919]">
            <div className="text-[10px] text-[#808080]">Average R:R</div>
            <div className={`text-sm font-semibold mt-0.5 ${avgRRColor}`}>
              {stats.averageRR >= 0 && stats.totalTrades > 0 ? '+' : ''}
              {stats.averageRR.toFixed(2)}R
            </div>
          </div>

          <div className="p-2 rounded border border-[#2E2E2E] bg-[#191919]">
            <div className="text-[10px] text-[#808080]">Expectancy</div>
            <div className={`text-sm font-semibold mt-0.5 ${expectancyColor}`}>
              {stats.expectancy >= 0 && stats.totalTrades > 0 ? '+' : ''}
              {stats.expectancy.toFixed(2)}R
            </div>
          </div>

          <div className="p-2 rounded border border-[#2E2E2E] bg-[#191919]">
            <div className="text-[10px] text-[#808080]">W / L / BE</div>
            <div className="text-sm font-semibold text-[#DBDBDB] mt-0.5">
              {stats.wins}/{stats.losses}/{stats.breakevens}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
