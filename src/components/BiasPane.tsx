import React from 'react';
import { BiasScore, Candle, Config, Level, MarkerEvent } from '../types/trading';
import { BiasGaugePanel } from './BiasGaugePanel';
import { ChartPane } from './ChartPane';

interface BiasPaneProps {
  timeframeLabel: string;
  candles: Candle[];
  visibleLevels: Level[];
  projectedHtfLevels: Level[];
  markers: MarkerEvent[];
  biasScore: BiasScore;
  lastSwingType: 'HH_HL' | 'LH_LL' | 'NEUTRAL';
  config: Config;
}

export const BiasPane: React.FC<BiasPaneProps> = ({
  timeframeLabel,
  candles,
  visibleLevels,
  projectedHtfLevels,
  markers,
  biasScore,
  lastSwingType,
  config,
}) => {
  return (
    <div className="flex flex-col min-w-0 min-h-[460px] lg:min-h-0 h-full border border-[#2E2E2E] rounded-md overflow-hidden bg-[#161616]">
      <div className="flex-1 flex flex-col min-w-0 min-h-0 [&>section]:border-0 [&>section]:rounded-none">
        <ChartPane
          paneId="bias"
          title="Bias Context"
          timeframeLabel={timeframeLabel}
          subtitle="EMA(50) & HTF Zone Alignment"
          candles={candles}
          visibleLevels={visibleLevels}
          projectedHtfLevels={projectedHtfLevels}
          markers={markers}
          biasScore={biasScore}
          lastSwingType={lastSwingType}
          config={config}
        />
      </div>
      <BiasGaugePanel biasScore={biasScore} lastSwingType={lastSwingType} />
    </div>
  );
};
