import React from 'react';
import { Check, Minus } from 'lucide-react';
import { ChecklistState, EntrySignal } from '../types/trading';

interface TradeChecklistPanelProps {
  checklist: ChecklistState;
  signals: EntrySignal[];
  onLogTrade: (signal: EntrySignal) => void;
}

export const TradeChecklistPanel: React.FC<TradeChecklistPanelProps> = ({
  checklist,
  signals,
  onLogTrade,
}) => {
  const latestSignal = signals[signals.length - 1] ?? null;

  const items = [
    { label: 'Bias aligned', ok: checklist.biasAligned },
    { label: 'Sweep occurred', ok: checklist.sweepOccurred },
    { label: 'Close confirmed', ok: checklist.closeConfirmed },
    { label: 'Volume > SMA(20)', ok: checklist.volumeOk },
  ];

  return (
    <div className="bg-[#191919] border-t border-[#2E2E2E] px-3 py-2.5 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-display font-semibold text-[#DBDBDB]">
            Entry Checklist
          </span>
          <span className="text-[#808080]">·</span>
          <span className="font-mono-tabular text-[11px] text-[#808080]">
            Setup {checklist.side}
          </span>
        </div>

        <span
          className={`font-mono-tabular text-xs font-semibold tracking-wider px-2 py-0.5 rounded border ${
            checklist.ready
              ? 'border-[#089981] text-[#089981] bg-[#089981]/10'
              : 'border-[#2E2E2E] text-[#808080] bg-[#161616]'
          }`}
        >
          {checklist.ready ? 'READY' : 'WAIT'}
        </span>
      </div>

      {/* 4 Live Boolean Conditions */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex items-center gap-1.5 text-[11px] px-2 py-1 rounded border border-[#2E2E2E] bg-[#161616]"
          >
            {item.ok ? (
              <Check className="w-3.5 h-3.5 text-[#089981] shrink-0" />
            ) : (
              <Minus className="w-3.5 h-3.5 text-[#808080] shrink-0" />
            )}
            <span
              className={`truncate ${
                item.ok ? 'text-[#DBDBDB]' : 'text-[#808080]'
              }`}
            >
              {item.label}
            </span>
          </div>
        ))}
      </div>

      {/* Latest Signal Details */}
      {latestSignal ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#2E2E2E]/70 text-[11px] font-mono-tabular">
          <div className="flex items-center gap-3">
            <span
              className={
                latestSignal.side === 'BUY'
                  ? 'text-[#089981] font-semibold'
                  : 'text-[#f23645] font-semibold'
              }
            >
              {latestSignal.side === 'BUY' ? '▲ BUY' : '▼ SELL'}
            </span>
            <span className="text-[#808080]">
              Entry <span className="text-[#DBDBDB]">{latestSignal.entry}</span>
            </span>
            <span className="text-[#808080]">
              SL <span className="text-[#f23645]">{latestSignal.stop}</span>
            </span>
            <span className="text-[#808080]">
              TP1 <span className="text-[#089981]">{latestSignal.tp1}</span>
            </span>
            <span className="text-[#808080]">
              R:R <span className="text-[#DBDBDB]">{latestSignal.rr}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => onLogTrade(latestSignal)}
            className="px-2.5 py-1 text-[11px] font-sans font-medium text-[#DBDBDB] bg-[#222222] hover:bg-[#2E2E2E] border border-[#2E2E2E] rounded transition-colors whitespace-nowrap shrink-0"
          >
            Log Signal
          </button>
        </div>
      ) : (
        <div className="pt-1 border-t border-[#2E2E2E]/70 text-[11px] text-[#808080]">
          No confirmed entry signal on the current lookback window.
        </div>
      )}
    </div>
  );
};
