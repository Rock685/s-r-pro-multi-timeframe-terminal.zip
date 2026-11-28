import React, { useMemo } from 'react';
import { Grid3X3, X } from 'lucide-react';
import { computeLiveCorrelationMatrix } from '../engine/correlation';
import { getSymbolDecimals } from '../engine/defaultConfig';
import { useTradingStore } from '../store/useTradingStore';

function getHeatmapStyle(corr: number): {
  bg: string;
  border: string;
  text: string;
  label: string;
} {
  const abs = Math.abs(corr);
  if (corr >= 0.65) {
    return {
      bg: 'rgba(8, 153, 129, 0.28)',
      border: 'rgba(8, 153, 129, 0.75)',
      text: '#089981',
      label: 'Strong +',
    };
  }
  if (corr >= 0.3) {
    return {
      bg: 'rgba(8, 153, 129, 0.14)',
      border: 'rgba(8, 153, 129, 0.4)',
      text: '#089981',
      label: 'Moderate +',
    };
  }
  if (corr <= -0.65) {
    return {
      bg: 'rgba(242, 54, 69, 0.28)',
      border: 'rgba(242, 54, 69, 0.75)',
      text: '#f23645',
      label: 'Strong −',
    };
  }
  if (corr <= -0.3) {
    return {
      bg: 'rgba(242, 54, 69, 0.14)',
      border: 'rgba(242, 54, 69, 0.4)',
      text: '#f23645',
      label: 'Inverse −',
    };
  }
  return {
    bg: abs < 0.15 ? 'rgba(46, 46, 46, 0.3)' : 'rgba(60, 60, 60, 0.35)',
    border: '#2E2E2E',
    text: '#808080',
    label: 'Neutral',
  };
}

export const CorrelationHeatmapModal: React.FC = () => {
  const open = useTradingStore((s) => s.correlationOpen);
  const setCorrelationOpen = useTradingStore((s) => s.setCorrelationOpen);
  const config = useTradingStore((s) => s.config);
  const snapshot = useTradingStore((s) => s.snapshot);
  const setConfig = useTradingStore((s) => s.setConfig);

  const ltfCandles = snapshot?.ltf.candles ?? [];

  const entries = useMemo(() => {
    if (!open || ltfCandles.length < 4) return [];
    return computeLiveCorrelationMatrix(
      config.market.symbol,
      ltfCandles,
      config.market.baseLtfTimeframe,
      60
    );
  }, [open, config.market.symbol, config.market.baseLtfTimeframe, ltfCandles]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-4xl bg-[#161616] border border-[#2E2E2E] rounded-md overflow-hidden shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#2E2E2E] bg-[#191919]">
          <div className="flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-[#089981]" />
            <h2 className="font-display text-sm font-semibold text-[#DBDBDB]">
              Real-Time Cross-Asset Correlation Heat-Map
            </h2>
            <span className="text-[#808080]">·</span>
            <span className="font-mono-tabular text-xs text-[#089981]">
              Base: {config.market.symbol} ({config.market.baseLtfTimeframe} · 60-bar Pearson r)
            </span>
          </div>

          <button
            type="button"
            onClick={() => setCorrelationOpen(false)}
            aria-label="Close correlation heat-map"
            className="p-1 text-[#808080] hover:text-[#DBDBDB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Heat-Map Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {entries.map((item) => {
              const style = getHeatmapStyle(item.correlation);
              const decimals = getSymbolDecimals(item.symbol);
              const isBase = item.symbol === config.market.symbol;

              return (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => {
                    if (!isBase) {
                      setConfig((c) => ({
                        ...c,
                        market: { ...c.market, symbol: item.symbol },
                      }));
                    }
                  }}
                  style={{
                    backgroundColor: style.bg,
                    borderColor: isBase ? '#DBDBDB' : style.border,
                  }}
                  className="text-left rounded border p-3 transition-transform hover:scale-[1.01] font-mono-tabular"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[#DBDBDB] truncate">
                      {item.label}
                    </span>
                    <span className="text-[10px] text-[#808080] shrink-0">
                      {item.assetClass}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between mt-2">
                    <span
                      className="text-lg font-bold"
                      style={{ color: style.text }}
                    >
                      {item.correlation > 0 ? '+' : ''}
                      {item.correlation.toFixed(2)}
                    </span>
                    <span
                      className="text-[10px]"
                      style={{ color: style.text }}
                    >
                      {isBase ? 'Active Base' : style.label}
                    </span>
                  </div>

                  <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-[#2E2E2E]/70 text-[11px]">
                    <span className="text-[#DBDBDB]">
                      {item.lastPrice.toFixed(decimals)}
                    </span>
                    <span
                      className={
                        item.changePct >= 0
                          ? 'text-[#089981]'
                          : 'text-[#f23645]'
                      }
                    >
                      {item.changePct >= 0 ? '+' : ''}
                      {item.changePct.toFixed(2)}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#2E2E2E] text-[11px] font-mono-tabular text-[#808080]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-[#089981]/35 border border-[#089981]" />
                Positive (+0.30 to +1.00)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-[#2E2E2E] border border-[#2E2E2E]" />
                Neutral (−0.29 to +0.29)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-[#f23645]/35 border border-[#f23645]" />
                Inverse (−1.00 to −0.30)
              </span>
            </div>
            <span>Click any asset tile to switch the active base symbol</span>
          </div>
        </div>
      </div>
    </div>
  );
};
