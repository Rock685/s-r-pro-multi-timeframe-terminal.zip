import {
  IChartApi,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from 'lightweight-charts';
import {
  BacktestTrade,
  Candle,
  DisplayStyle,
  EntrySignal,
  Level,
  LockedRange,
  PaperTrade,
  PriceAlert,
  RiskRewardOverlay,
} from '../types/trading';

interface PrimitiveData {
  candles: Candle[];
  levels: Level[];
  projectedHtfLevels: Level[];
  displayStyle: DisplayStyle;
  extendUnmitigated: boolean;
  showStatsLabels?: boolean;
  supColor: string;
  resColor: string;
  hoveredLevelKey?: string | null;
  riskRewardOverlay?: RiskRewardOverlay | null;
  backtestTrades?: BacktestTrade[];
  showBacktestTrades?: boolean;
  lockedRange?: LockedRange | null;
  openPaperTrades?: PaperTrade[];
  alerts?: PriceAlert[];
  signals?: EntrySignal[];
  priceDecimals?: number;
}

function resolveTimeToX(
  candles: Candle[],
  timeScale: ReturnType<IChartApi['timeScale']>,
  targetTime: number,
  width: number
): number {
  if (candles.length === 0) return 0;
  const firstT = candles[0].time;
  const lastT = candles[candles.length - 1].time;

  if (targetTime <= firstT) {
    const x0 = timeScale.timeToCoordinate(firstT as Time);
    return x0 !== null ? x0 : 0;
  }
  if (targetTime >= lastT) {
    const xLast = timeScale.timeToCoordinate(lastT as Time);
    return xLast !== null ? xLast : width;
  }

  let lo = 0;
  let hi = candles.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time <= targetTime) lo = mid;
    else hi = mid;
  }
  const t0 = candles[lo].time;
  const t1 = candles[hi].time;
  const x0 = timeScale.timeToCoordinate(t0 as Time);
  const x1 = timeScale.timeToCoordinate(t1 as Time);
  if (x0 !== null && x1 !== null && t1 > t0) {
    const frac = (targetTime - t0) / (t1 - t0);
    return x0 + frac * (x1 - x0);
  }
  if (x0 !== null) return x0;
  if (x1 !== null) return x1;

  // Off-screen fallback relative to visible logical range
  const visible = timeScale.getVisibleRange();
  if (visible) {
    const vFrom = Number(visible.from);
    const vTo = Number(visible.to);
    if (targetTime < vFrom) return 0;
    if (targetTime > vTo) return width;
  }
  return 0;
}

export function getLevelKey(level: Level): string {
  return `${level.startBar}-${level.isSupport ? 'S' : 'R'}`;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length < 6) return `rgba(128,128,128,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

class SRZonesRenderer implements IPrimitivePaneRenderer {
  private data: PrimitiveData;
  private chart: IChartApi;
  private series: ISeriesApi<SeriesType>;

  constructor(
    data: PrimitiveData,
    chart: IChartApi,
    series: ISeriesApi<SeriesType>
  ) {
    this.data = data;
    this.chart = chart;
    this.series = series;
  }

  draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]): void {
    const {
      candles,
      levels,
      projectedHtfLevels,
      displayStyle,
      extendUnmitigated,
      showStatsLabels = true,
      hoveredLevelKey,
      riskRewardOverlay,
      backtestTrades = [],
      showBacktestTrades = false,
      lockedRange = null,
      openPaperTrades = [],
      alerts = [],
      signals = [],
      priceDecimals = 2,
    } = this.data;

    if (candles.length === 0) return;

    const activeAlertKeys = new Set<string>(
      alerts.filter((a) => a.active && !a.triggered).map((a) => a.zoneKey)
    );

    const timeScale = this.chart.timeScale();
    const lastBarIndex = candles.length - 1;
    const lastTime = candles[lastBarIndex].time;
    const lastX = timeScale.timeToCoordinate(lastTime as Time);

    // Compute pixel spacing per bar so +25 bar extensions work reliably
    let barSpacingPx = 6;
    if (candles.length >= 2) {
      const prevX = timeScale.timeToCoordinate(
        candles[lastBarIndex - 1].time as Time
      );
      if (lastX !== null && prevX !== null && lastX > prevX) {
        barSpacingPx = lastX - prevX;
      }
    }

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width;
      const height = mediaSize.height;

      // 0. Dim regions outside the Locked Trade Range window
      if (
        lockedRange?.enabled &&
        lockedRange.startTime !== null &&
        lockedRange.endTime !== null
      ) {
        const sTime = Math.min(lockedRange.startTime, lockedRange.endTime);
        const eTime = Math.max(lockedRange.startTime, lockedRange.endTime);
        const xStart = Math.max(0, Math.min(width, resolveTimeToX(candles, timeScale, sTime, width)));
        const xEnd = Math.max(0, Math.min(width, resolveTimeToX(candles, timeScale, eTime, width)));

        ctx.fillStyle = 'rgba(110, 110, 110, 0.28)';
        if (xStart > 0) {
          ctx.fillRect(0, 0, xStart, height);
        }
        if (xEnd < width) {
          ctx.fillRect(xEnd, 0, width - xEnd, height);
        }

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(219, 219, 219, 0.55)';
        ctx.lineWidth = 1;
        if (xStart > 1 && xStart < width - 1) {
          ctx.beginPath();
          ctx.moveTo(xStart, 0);
          ctx.lineTo(xStart, height);
          ctx.stroke();
        }
        if (xEnd > 1 && xEnd < width - 1) {
          ctx.beginPath();
          ctx.moveTo(xEnd, 0);
          ctx.lineTo(xEnd, height);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 1. Render projected HTF zones as subtle dashed background guides on Bias & LTF
      for (const htfLvl of projectedHtfLevels) {
        if (htfLvl.isMitigated || htfLvl.isUserHidden) continue;
        const yTop = this.series.priceToCoordinate(htfLvl.top);
        const yBtm = this.series.priceToCoordinate(htfLvl.btm);
        const yBase = this.series.priceToCoordinate(htfLvl.basePrice);
        if (yTop === null || yBtm === null || yBase === null) continue;

        const c = htfLvl.isSupport ? this.data.supColor : this.data.resColor;
        const topPx = Math.min(yTop, yBtm);
        const hPx = Math.max(2, Math.abs(yBtm - yTop));

        if (displayStyle === 'Zones') {
          ctx.fillStyle = hexToRgba(c, 0.06);
          ctx.fillRect(0, topPx, width, hPx);
        }

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = hexToRgba(c, 0.42);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, yBase);
        ctx.lineTo(width, yBase);
        ctx.stroke();
        ctx.restore();

        // Compact HTF label on left margin
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.fillStyle = hexToRgba(c, 0.72);
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `HTF ${htfLvl.isSupport ? 'SUP' : 'RES'}`,
          8,
          yBase - 7
        );
      }

      // 2. Render current pane S&R levels/zones
      for (const l of levels) {
        if (!l.lineId) continue;

        const lvlKey = getLevelKey(l);
        const isHovered = hoveredLevelKey === lvlKey;
        const hasActiveAlert = activeAlertKeys.has(lvlKey);
        const c = l.lineId.color;
        const yTop = this.series.priceToCoordinate(l.top);
        const yBtm = this.series.priceToCoordinate(l.btm);
        const yBase = this.series.priceToCoordinate(l.basePrice);
        if (yTop === null || yBtm === null || yBase === null) continue;

        const startXRaw = timeScale.timeToCoordinate(l.startTime as Time);
        const endTRaw = timeScale.timeToCoordinate(
          (l.isMitigated ? l.mitigationTime : lastTime) as Time
        );

        const x1 = startXRaw !== null ? startXRaw : 0;
        const x2 =
          endTRaw !== null
            ? endTRaw
            : lastX !== null
              ? lastX
              : width * 0.8;

        const topPx = Math.min(yTop, yBtm);
        const boxHeight = Math.max(1.5, Math.abs(yBtm - yTop));
        const boxWidth = Math.max(2, x2 - x1);

        // Primary zone box (15% opacity matching Pine color.new(c, 85), boosted on hover)
        if (displayStyle === 'Zones' && l.boxId) {
          const fillAlpha = isHovered
            ? l.isMitigated
              ? 0.16
              : 0.25
            : l.isMitigated
              ? 0.07
              : 0.15;
          ctx.fillStyle = hexToRgba(c, fillAlpha);
          ctx.fillRect(x1, topPx, boxWidth, boxHeight);

          if (isHovered || hasActiveAlert) {
            ctx.save();
            if (hasActiveAlert && !isHovered) {
              ctx.setLineDash([4, 3]);
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
            } else {
              ctx.strokeStyle = hexToRgba(c, 0.85);
            }
            ctx.lineWidth = 1;
            ctx.strokeRect(x1, topPx, boxWidth, boxHeight);
            ctx.restore();
          }
        }

        // Primary basePrice line
        ctx.save();
        if (l.isMitigated) {
          ctx.setLineDash([3, 3]);
        }
        ctx.strokeStyle =
          l.isMitigated && !isHovered ? hexToRgba(c, 0.45) : c;
        ctx.lineWidth = isHovered ? 2 : l.isMitigated ? 1 : 1.5;
        ctx.beginPath();
        ctx.moveTo(x1, yBase);
        ctx.lineTo(x2, yBase);
        ctx.stroke();
        ctx.restore();

        // Extension (+25 bars) & stats label for unmitigated levels
        if (!l.isMitigated && extendUnmitigated && l.extLineId && lastX !== null) {
          const extPx = Math.min(width - 4, lastX + 25 * barSpacingPx);
          if (extPx > lastX) {
            if (displayStyle === 'Zones' && l.extBoxId) {
              ctx.fillStyle = hexToRgba(c, isHovered ? 0.25 : 0.15);
              ctx.fillRect(lastX, topPx, extPx - lastX, boxHeight);
            }
            ctx.strokeStyle = c;
            ctx.lineWidth = isHovered ? 2 : 1.5;
            ctx.beginPath();
            ctx.moveTo(lastX, yBase);
            ctx.lineTo(extPx, yBase);
            ctx.stroke();
          }

          if (hasActiveAlert) {
            const bellX = Math.max(8, Math.min(extPx - 32, width - 46));
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
            ctx.textBaseline = 'middle';
            ctx.fillText('BELL', bellX, yBase - 8);
          }

          if (showStatsLabels && l.statsLabel) {
            const avgY = (yTop + yBtm) / 2;
            ctx.font = '500 10px "JetBrains Mono", monospace';
            const textWidth = ctx.measureText(l.statsLabel).width;
            const labelX = Math.min(extPx + 4, Math.max(4, width - textWidth - 6));

            ctx.fillStyle = isHovered
              ? 'rgba(32, 32, 32, 0.96)'
              : 'rgba(22, 22, 22, 0.82)';
            ctx.fillRect(labelX - 3, avgY - 7, textWidth + 6, 14);

            ctx.fillStyle = c;
            ctx.textBaseline = 'middle';
            ctx.fillText(l.statsLabel, labelX, avgY);
          }
        }
      }

      // 3. Render Visual Risk/Reward Position Tool on the Entry pane
      if (riskRewardOverlay) {
        const yEntry = this.series.priceToCoordinate(riskRewardOverlay.entry);
        const yStop = this.series.priceToCoordinate(riskRewardOverlay.stop);
        const yTarget = this.series.priceToCoordinate(riskRewardOverlay.target);

        if (yEntry !== null && yStop !== null && yTarget !== null) {
          const rawStartX = timeScale.timeToCoordinate(
            riskRewardOverlay.startTime as Time
          );
          const anchorEnd =
            lastX !== null
              ? Math.min(width - 8, lastX + 22 * barSpacingPx)
              : width - 16;
          const xStart =
            rawStartX !== null
              ? Math.max(8, Math.min(anchorEnd - 72, rawStartX))
              : Math.max(8, anchorEnd - 140);
          const boxW = Math.max(72, anchorEnd - xStart);

          const rewardTop = Math.min(yEntry, yTarget);
          const rewardH = Math.max(2, Math.abs(yTarget - yEntry));
          const riskTop = Math.min(yEntry, yStop);
          const riskH = Math.max(2, Math.abs(yStop - yEntry));

          // Reward shaded rectangle (Entry -> Target)
          ctx.fillStyle = riskRewardOverlay.isConfirmed
            ? 'rgba(8, 153, 129, 0.18)'
            : 'rgba(8, 153, 129, 0.11)';
          ctx.fillRect(xStart, rewardTop, boxW, rewardH);

          // Risk shaded rectangle (Entry -> Stop)
          ctx.fillStyle = riskRewardOverlay.isConfirmed
            ? 'rgba(242, 54, 69, 0.18)'
            : 'rgba(242, 54, 69, 0.11)';
          ctx.fillRect(xStart, riskTop, boxW, riskH);

          // Borders & horizontal reference lines
          ctx.save();
          if (!riskRewardOverlay.isConfirmed) {
            ctx.setLineDash([5, 3]);
          }
          ctx.strokeStyle = 'rgba(8, 153, 129, 0.85)';
          ctx.lineWidth = 1;
          ctx.strokeRect(xStart, rewardTop, boxW, rewardH);

          ctx.strokeStyle = 'rgba(242, 54, 69, 0.85)';
          ctx.strokeRect(xStart, riskTop, boxW, riskH);
          ctx.restore();

          // Entry divider line
          ctx.save();
          ctx.strokeStyle = '#DBDBDB';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(xStart, yEntry);
          ctx.lineTo(xStart + boxW, yEntry);
          ctx.stroke();
          ctx.restore();

          // Compact monospace tags for TP, Entry, SL
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textBaseline = 'middle';

          const tpTag = `TP ${riskRewardOverlay.target.toFixed(priceDecimals)} (+${riskRewardOverlay.rr}R)`;
          const slTag = `SL ${riskRewardOverlay.stop.toFixed(priceDecimals)} (-1.0R)`;
          const entryTag = `${riskRewardOverlay.isConfirmed ? riskRewardOverlay.side : `PLAN ${riskRewardOverlay.side}`} ${riskRewardOverlay.entry.toFixed(priceDecimals)}`;

          const drawTag = (
            text: string,
            y: number,
            fg: string,
            border: string
          ) => {
            const tw = ctx.measureText(text).width;
            const tagX = Math.max(8, Math.min(xStart + 6, width - tw - 14));
            ctx.fillStyle = 'rgba(22, 22, 22, 0.92)';
            ctx.fillRect(tagX - 4, y - 8, tw + 8, 16);
            ctx.strokeStyle = border;
            ctx.lineWidth = 1;
            ctx.strokeRect(tagX - 4, y - 8, tw + 8, 16);
            ctx.fillStyle = fg;
            ctx.fillText(text, tagX, y);
          };

          const isBuy = riskRewardOverlay.side === 'BUY';
          drawTag(tpTag, isBuy ? yTarget + 10 : yTarget - 10, '#089981', 'rgba(8,153,129,0.55)');
          drawTag(entryTag, yEntry, '#DBDBDB', 'rgba(219,219,219,0.45)');
          drawTag(slTag, isBuy ? yStop - 10 : yStop + 10, '#f23645', 'rgba(242,54,69,0.55)');
        }
      }

      // 4. Render Backtest Trade TP/SL dashed levels & entry-to-exit connectors
      if (showBacktestTrades && backtestTrades.length > 0) {
        const firstTime = candles[0].time;
        for (const bt of backtestTrades) {
          if (bt.exitTime < firstTime || bt.entryTime > lastTime) continue;

          const xEntryRaw = timeScale.timeToCoordinate(bt.entryTime as Time);
          const xExitRaw = timeScale.timeToCoordinate(bt.exitTime as Time);
          if (xEntryRaw === null && xExitRaw === null) {
            if (!(bt.entryTime <= firstTime && bt.exitTime >= lastTime)) {
              continue;
            }
          }

          const x1 = xEntryRaw !== null ? xEntryRaw : 0;
          const rawX2 = xExitRaw !== null ? xExitRaw : width;
          const x2 = Math.max(x1 + 4, rawX2);

          const yEntry = this.series.priceToCoordinate(bt.entryPrice);
          const yExit = this.series.priceToCoordinate(bt.exitPrice);
          const yTp = this.series.priceToCoordinate(bt.tpPrice);
          const ySl = this.series.priceToCoordinate(bt.stopPrice);

          if (yTp !== null) {
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(8, 153, 129, 0.72)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x1, yTp);
            ctx.lineTo(x2, yTp);
            ctx.stroke();
            ctx.restore();
          }

          if (ySl !== null) {
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(242, 54, 69, 0.72)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x1, ySl);
            ctx.lineTo(x2, ySl);
            ctx.stroke();
            ctx.restore();
          }

          if (yEntry !== null && yExit !== null) {
            ctx.save();
            ctx.setLineDash([2, 3]);
            ctx.strokeStyle = 'rgba(59, 130, 246, 0.9)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x1, yEntry);
            ctx.lineTo(x2, yExit);
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = '#3B82F6';
            ctx.beginPath();
            ctx.arc(x1, yEntry, 3, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle =
              bt.status === 'WIN'
                ? '#089981'
                : bt.status === 'LOSS'
                  ? '#f23645'
                  : '#808080';
            ctx.beginPath();
            ctx.arc(x2, yExit, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 5. Render Open Paper Trades (dashed Entry, SL, and TP lines + compact tags)
      for (const trade of openPaperTrades) {
        if (trade.status !== 'OPEN') continue;

        const yEntry = this.series.priceToCoordinate(trade.entry);
        const yTp = this.series.priceToCoordinate(trade.takeProfit);
        const ySl = this.series.priceToCoordinate(trade.stop);
        const xStart = Math.max(
          8,
          lastX !== null ? lastX - 18 * barSpacingPx : width * 0.35
        );
        const xEnd = width - 4;

        const drawPaperLine = (
          y: number | null,
          color: string,
          label: string
        ) => {
          if (y === null) return;
          ctx.save();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(xStart, y);
          ctx.lineTo(xEnd, y);
          ctx.stroke();
          ctx.restore();

          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textBaseline = 'middle';
          const tw = ctx.measureText(label).width;
          const tagX = Math.max(8, xEnd - tw - 12);
          ctx.fillStyle = 'rgba(22, 22, 22, 0.94)';
          ctx.fillRect(tagX - 4, y - 8, tw + 8, 16);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.strokeRect(tagX - 4, y - 8, tw + 8, 16);
          ctx.fillStyle = color;
          ctx.fillText(label, tagX, y);
        };

        drawPaperLine(
          yTp,
          '#089981',
          `PAPER TP ${trade.takeProfit.toFixed(priceDecimals)} (+${trade.plannedRR}R)`
        );
        drawPaperLine(
          yEntry,
          '#3B82F6',
          `${trade.direction} ENTRY ${trade.entry.toFixed(priceDecimals)} · ${trade.qty}`
        );
        drawPaperLine(
          ySl,
          '#f23645',
          `PAPER SL ${trade.stop.toFixed(priceDecimals)} (-1R)`
        );
      }

      // 6. Render Persistent Signal Boxes (LONG READY / SHORT READY with Entry, SL, TP)
      if (signals.length > 0) {
        const barMap = new Map<number, Candle>();
        for (const c of candles) {
          barMap.set(c.time, c);
        }
        const firstT = candles[0].time;
        const lastT = candles[candles.length - 1].time;

        for (const sig of signals) {
          if (sig.time < firstT || sig.time > lastT) continue;
          const xCenter = timeScale.timeToCoordinate(sig.time as Time);
          if (xCenter === null || xCenter < -40 || xCenter > width + 40) continue;

          const candle = barMap.get(sig.time);
          const isLong = sig.side === 'BUY';
          const anchorPrice = candle
            ? isLong
              ? candle.low
              : candle.high
            : sig.entry;
          const yAnchor = this.series.priceToCoordinate(anchorPrice);
          if (yAnchor === null) continue;

          const accent = isLong ? this.data.supColor : this.data.resColor;
          const headerTitle = isLong
            ? `▲ LONG READY · ${sig.rr}R`
            : `▼ SHORT READY · ${sig.rr}R`;
          const entryLine = `Entry ${sig.entry.toFixed(priceDecimals)}`;
          const slLine = `SL    ${sig.stop.toFixed(priceDecimals)}`;
          const tpLine = `TP    ${sig.tp1.toFixed(priceDecimals)}`;

          ctx.font = '700 10px "JetBrains Mono", monospace';
          const headerW = ctx.measureText(headerTitle).width;
          ctx.font = '500 9.5px "JetBrains Mono", monospace';
          const maxBodyW = Math.max(
            ctx.measureText(entryLine).width,
            ctx.measureText(slLine).width,
            ctx.measureText(tpLine).width
          );
          const boxW = Math.ceil(Math.max(headerW, maxBodyW) + 14);
          const headerH = 16;
          const bodyH = 40;
          const boxH = headerH + bodyH;
          const stemLen = 14;

          const rawBoxY = isLong
            ? yAnchor + stemLen
            : yAnchor - stemLen - boxH;
          const boxY = Math.max(6, Math.min(height - boxH - 6, rawBoxY));
          const boxX = Math.max(6, Math.min(width - boxW - 6, xCenter - boxW / 2));

          // Connector stem from candle wick to signal label box
          ctx.save();
          ctx.strokeStyle = hexToRgba(accent, 0.85);
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(xCenter, yAnchor);
          ctx.lineTo(xCenter, isLong ? boxY : boxY + boxH);
          ctx.stroke();
          ctx.restore();

          // Card background
          ctx.fillStyle = 'rgba(22, 22, 22, 0.94)';
          ctx.fillRect(boxX, boxY, boxW, boxH);

          // Colored header strip
          ctx.fillStyle = accent;
          ctx.fillRect(boxX, boxY, boxW, headerH);

          // Outer border
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1;
          ctx.strokeRect(boxX, boxY, boxW, boxH);

          // Header text
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.fillStyle = isLong ? '#161616' : '#FFFFFF';
          ctx.textBaseline = 'middle';
          ctx.fillText(headerTitle, boxX + 6, boxY + headerH / 2);

          // Entry / SL / TP rows inside box
          ctx.font = '500 9.5px "JetBrains Mono", monospace';
          ctx.fillStyle = '#DBDBDB';
          ctx.fillText(entryLine, boxX + 6, boxY + headerH + 8);
          ctx.fillStyle = '#f23645';
          ctx.fillText(slLine, boxX + 6, boxY + headerH + 20);
          ctx.fillStyle = '#089981';
          ctx.fillText(tpLine, boxX + 6, boxY + headerH + 32);
        }
      }
    });
  }
}

class SRZonesPaneView implements IPrimitivePaneView {
  private primitive: SRZonesPrimitive;

  constructor(primitive: SRZonesPrimitive) {
    this.primitive = primitive;
  }

  renderer(): IPrimitivePaneRenderer | null {
    const chart = this.primitive.getChart();
    const series = this.primitive.getSeries();
    if (!chart || !series) return null;
    return new SRZonesRenderer(this.primitive.getData(), chart, series);
  }
}

export class SRZonesPrimitive implements ISeriesPrimitive<Time> {
  private data: PrimitiveData;
  private chart: IChartApi | null = null;
  private series: ISeriesApi<SeriesType> | null = null;
  private requestUpdate?: () => void;
  private views: SRZonesPaneView[];

  constructor(initialData: PrimitiveData) {
    this.data = initialData;
    this.views = [new SRZonesPaneView(this)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = undefined;
  }

  updateData(nextData: PrimitiveData): void {
    this.data = nextData;
    if (this.requestUpdate) {
      this.requestUpdate();
    }
  }

  getData(): PrimitiveData {
    return this.data;
  }

  getChart(): IChartApi | null {
    return this.chart;
  }

  getSeries(): ISeriesApi<SeriesType> | null {
    return this.series;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.views;
  }
}
