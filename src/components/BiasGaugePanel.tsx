import React from 'react';
import { BiasScore, PINE_COLORS } from '../types/trading';

interface BiasGaugePanelProps {
  biasScore: BiasScore;
  lastSwingType: 'HH_HL' | 'LH_LL' | 'NEUTRAL';
}

export const BiasGaugePanel: React.FC<BiasGaugePanelProps> = ({
  biasScore,
  lastSwingType,
}) => {
  const pct = ((biasScore.score + 100) / 200) * 100;
  const arrow =
    biasScore.score >= 30 ? '▲' : biasScore.score <= -30 ? '▼' : '◆';

  const swingLabel =
    lastSwingType === 'HH_HL'
      ? 'HH & HL'
      : lastSwingType === 'LH_LL'
        ? 'LH & LL'
        : 'Range';

  return (
    <div className="bg-[#191919] border-t border-[#2E2E2E] px-3 py-2.5 flex flex-col gap-2.5">
      {/* Top row: Arrow + Gauge + Numeric Score */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className="text-2xl leading-none font-bold"
            style={{ color: biasScore.color }}
            aria-label={`Bias trend ${biasScore.direction}`}
          >
            {arrow}
          </span>
          <div className="flex flex-col">
            <span
              className="text-xs font-semibold tracking-wide"
              style={{ color: biasScore.color }}
            >
              {biasScore.direction}
            </span>
            <span className="text-[11px] font-mono-tabular text-[#808080]">
              Score{' '}
              <span className="text-[#DBDBDB] font-semibold">
                {biasScore.score > 0 ? `+${biasScore.score}` : biasScore.score}
              </span>
            </span>
          </div>
        </div>

        {/* Horizontal Gauge (-100 .. +100) */}
        <div className="flex-1 flex flex-col gap-1">
          <div className="relative h-2.5 w-full bg-[#242424] border border-[#2E2E2E] rounded-sm overflow-hidden">
            {/* Threshold markers at -30 and +30 */}
            <div
              className="absolute top-0 bottom-0 w-px bg-[#444]"
              style={{ left: '35%' }}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-[#555]"
              style={{ left: '50%' }}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-[#444]"
              style={{ left: '65%' }}
            />
            {/* Active fill from center (50%) */}
            {biasScore.score >= 0 ? (
              <div
                className="absolute top-0 bottom-0 transition-all duration-200"
                style={{
                  left: '50%',
                  width: `${(biasScore.score / 100) * 50}%`,
                  backgroundColor: biasScore.color,
                }}
              />
            ) : (
              <div
                className="absolute top-0 bottom-0 transition-all duration-200"
                style={{
                  left: `${pct}%`,
                  width: `${(Math.abs(biasScore.score) / 100) * 50}%`,
                  backgroundColor: biasScore.color,
                }}
              />
            )}
          </div>
          <div className="flex justify-between text-[10px] font-mono-tabular text-[#808080]">
            <span>-100</span>
            <span>-30</span>
            <span>0</span>
            <span>+30</span>
            <span>+100</span>
          </div>
        </div>
      </div>

      {/* Deterministic Breakdown & Nearest HTF Zone Proximity */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1.5 border-t border-[#2E2E2E]/70 text-[11px] font-mono-tabular">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[#808080]">EMA(50)</span>
          <span
            style={{
              color:
                biasScore.emaDelta > 0
                  ? PINE_COLORS.BULL_COLOR
                  : PINE_COLORS.BEAR_COLOR,
            }}
          >
            {biasScore.emaDelta > 0 ? '+25' : '-25'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="text-[#808080]">{swingLabel}</span>
          <span
            style={{
              color:
                biasScore.swingDelta > 0
                  ? PINE_COLORS.BULL_COLOR
                  : biasScore.swingDelta < 0
                    ? PINE_COLORS.BEAR_COLOR
                    : PINE_COLORS.HEADERS,
            }}
          >
            {biasScore.swingDelta > 0
              ? `+${biasScore.swingDelta}`
              : biasScore.swingDelta}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="text-[#808080]">HTF Prox</span>
          <span
            style={{
              color:
                biasScore.proximityDelta > 0
                  ? PINE_COLORS.BULL_COLOR
                  : biasScore.proximityDelta < 0
                    ? PINE_COLORS.BEAR_COLOR
                    : PINE_COLORS.HEADERS,
            }}
          >
            {biasScore.proximityDelta > 0
              ? `+${biasScore.proximityDelta}`
              : biasScore.proximityDelta}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <span className="text-[#808080]">LTF Sweep</span>
          <span
            style={{
              color:
                biasScore.sweepDelta > 0
                  ? PINE_COLORS.BULL_COLOR
                  : biasScore.sweepDelta < 0
                    ? PINE_COLORS.BEAR_COLOR
                    : PINE_COLORS.HEADERS,
            }}
          >
            {biasScore.sweepDelta > 0
              ? `+${biasScore.sweepDelta}`
              : biasScore.sweepDelta}
          </span>
        </div>
      </div>

      {/* Nearest HTF Zone Proximity Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#808080]">
        <span>
          HTF Sup:{' '}
          {biasScore.nearestSupport ? (
            <span className="text-[#089981]">
              {biasScore.nearestSupport.basePrice} ({biasScore.nearestSupport.distanceAtr} ATR)
            </span>
          ) : (
            <span className="text-[#DBDBDB]">None</span>
          )}
        </span>
        <span>
          HTF Res:{' '}
          {biasScore.nearestResistance ? (
            <span className="text-[#f23645]">
              {biasScore.nearestResistance.basePrice} ({biasScore.nearestResistance.distanceAtr} ATR)
            </span>
          ) : (
            <span className="text-[#DBDBDB]">None</span>
          )}
        </span>
      </div>
    </div>
  );
};
