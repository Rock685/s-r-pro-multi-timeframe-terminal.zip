import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  IChartApi,
  ISeriesApi,
  ISeriesMarkersPluginApi,
  LineStyle,
  SeriesMarker,
  Time,
} from 'lightweight-charts';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  X,
} from 'lucide-react';
import {
  BacktestTrade,
  BiasScore,
  Candle,
  ChecklistState,
  Config,
  EntrySignal,
  Level,
  MarkerEvent,
  PaperTrade,
  PINE_COLORS,
  RiskRewardOverlay,
} from '../types/trading';
import { getSymbolDecimals } from '../engine/defaultConfig';
import { formatVolume } from '../engine/srEngine';
import { PaneId, useTradingStore } from '../store/useTradingStore';
import { getLevelKey, SRZonesPrimitive } from './SRZonesPrimitive';

interface ChartPaneProps {
  paneId: PaneId;
  title: string;
  timeframeLabel: string;
  subtitle: string;
  candles: Candle[];
  visibleLevels: Level[];
  projectedHtfLevels?: Level[];
  markers: MarkerEvent[];
  signals?: EntrySignal[];
  checklist?: ChecklistState;
  currentAtr?: number;
  openPaperTrades?: PaperTrade[];
  biasScore?: BiasScore;
  lastSwingType?: 'HH_HL' | 'LH_LL' | 'NEUTRAL';
  riskRewardOverlay?: RiskRewardOverlay | null;
  backtestTrades?: BacktestTrade[];
  showBacktestTrades?: boolean;
  config: Config;
  headerActions?: React.ReactNode;
}

interface HoveredZoneState {
  level: Level;
  durationBars: number;
  x: number;
  y: number;
}

function findBarAtOrBefore(candles: Candle[], targetTime: number): Candle | null {
  if (candles.length === 0) return null;
  if (targetTime <= candles[0].time) return candles[0];
  if (targetTime >= candles[candles.length - 1].time) {
    return candles[candles.length - 1];
  }

  let lo = 0;
  let hi = candles.length - 1;
  let ans = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time <= targetTime) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return candles[ans];
}

function formatHudTimestamp(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

interface ZoneContextMenuState {
  level: Level;
  zoneKey: string;
  x: number;
  y: number;
}

interface ForceConfirmState {
  side: 'BUY' | 'SELL';
  entry: number;
  stop: number;
  takeProfit: number;
  rr: number;
}

function computePaperOrderLevels(
  side: 'BUY' | 'SELL',
  candles: Candle[],
  levels: Level[],
  signals: EntrySignal[],
  atr: number
): { entry: number; stop: number; takeProfit: number; rr: number } | null {
  if (candles.length === 0) return null;
  const lastBar = candles[candles.length - 1];
  const entry = lastBar.close;
  const fallbackDist = Math.max(atr * 1.2, entry * 0.002);

  const latestSignal =
    signals.length > 0 && signals[signals.length - 1].side === side
      ? signals[signals.length - 1]
      : null;

  const activeZones = levels.filter((l) => !l.isMitigated && !l.isUserHidden);

  let stop: number;
  let takeProfit: number;

  if (side === 'BUY') {
    const validSup = activeZones
      .filter((l) => l.isSupport && l.btm < entry)
      .sort((a, b) => b.btm - a.btm)[0];
    stop =
      latestSignal && latestSignal.stop < entry
        ? latestSignal.stop
        : validSup
          ? validSup.btm
          : entry - fallbackDist;

    const unitRisk = Math.max(entry - stop, entry * 0.0005);
    const validRes = activeZones
      .filter((l) => !l.isSupport && l.top > entry + unitRisk * 0.5)
      .sort((a, b) => a.top - b.top)[0];
    takeProfit =
      latestSignal && latestSignal.tp1 > entry
        ? latestSignal.tp1
        : validRes
          ? validRes.top
          : entry + unitRisk * 2;
  } else {
    const validRes = activeZones
      .filter((l) => !l.isSupport && l.top > entry)
      .sort((a, b) => a.top - b.top)[0];
    stop =
      latestSignal && latestSignal.stop > entry
        ? latestSignal.stop
        : validRes
          ? validRes.top
          : entry + fallbackDist;

    const unitRisk = Math.max(stop - entry, entry * 0.0005);
    const validSup = activeZones
      .filter((l) => l.isSupport && l.btm < entry - unitRisk * 0.5)
      .sort((a, b) => b.btm - a.btm)[0];
    takeProfit =
      latestSignal && latestSignal.tp1 < entry
        ? latestSignal.tp1
        : validSup
          ? validSup.btm
          : entry - unitRisk * 2;
  }

  const risk = Math.max(Math.abs(entry - stop), entry * 0.0001);
  const rr = Number(Math.max(0.2, Math.abs(takeProfit - entry) / risk).toFixed(2));
  return { entry, stop, takeProfit, rr };
}

const EMPTY_LEVELS: Level[] = [];
const EMPTY_SIGNALS: EntrySignal[] = [];
const EMPTY_BT_TRADES: BacktestTrade[] = [];
const EMPTY_PAPER_TRADES: PaperTrade[] = [];

export const ChartPane: React.FC<ChartPaneProps> = ({
  paneId,
  title,
  timeframeLabel,
  subtitle,
  candles,
  visibleLevels,
  projectedHtfLevels = EMPTY_LEVELS,
  markers,
  signals = EMPTY_SIGNALS,
  checklist,
  currentAtr = 0,
  openPaperTrades = EMPTY_PAPER_TRADES,
  biasScore,
  lastSwingType,
  riskRewardOverlay = null,
  backtestTrades = EMPTY_BT_TRADES,
  showBacktestTrades = false,
  config,
  headerActions,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const markersPluginRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const primitiveRef = useRef<SRZonesPrimitive | null>(null);
  const hitTestRef = useRef<((px: number, py: number) => HoveredZoneState | null) | null>(
    null
  );

  const candlesRef = useRef<Candle[]>(candles);
  const signalsRef = useRef<EntrySignal[]>(signals);
  const visibleLevelsRef = useRef<Level[]>(visibleLevels);
  const configRef = useRef<Config>(config);

  const isSyncingCrosshairRef = useRef(false);
  const isSyncingRangeRef = useRef(false);
  const isPointerInsideRef = useRef(false);
  const lastProgrammaticRangeAtRef = useRef(0);
  const hasFittedRef = useRef(false);

  const crosshairSync = useTradingStore((s) => s.crosshairSync);
  const zoomSync = useTradingStore((s) => s.zoomSync);
  const hoveredTime = useTradingStore((s) => s.hoveredTime);
  const hoverSourcePane = useTradingStore((s) => s.hoverSourcePane);
  const visibleTimeRange = useTradingStore((s) => s.visibleTimeRange);
  const rangeSourcePane = useTradingStore((s) => s.rangeSourcePane);
  const lockedRange = useTradingStore((s) => s.lockedRange);
  const alerts = useTradingStore((s) => s.alerts);
  const paperBalance = useTradingStore((s) => s.paperBalance);
  const setCrosshair = useTradingStore((s) => s.setCrosshair);
  const setVisibleTimeRange = useTradingStore((s) => s.setVisibleTimeRange);
  const executePaperTrade = useTradingStore((s) => s.executePaperTrade);
  const closePaperTrade = useTradingStore((s) => s.closePaperTrade);
  const addAlert = useTradingStore((s) => s.addAlert);
  const removeAlert = useTradingStore((s) => s.removeAlert);

  const [localHoveredBar, setLocalHoveredBar] = useState<Candle | null>(null);
  const [hoveredSignal, setHoveredSignal] = useState<EntrySignal | null>(null);
  const [hoveredZone, setHoveredZone] = useState<HoveredZoneState | null>(null);
  const [contextMenu, setContextMenu] = useState<ZoneContextMenuState | null>(null);
  const [forceConfirm, setForceConfirm] = useState<ForceConfirmState | null>(null);

  const symbolAlerts = useMemo(
    () => alerts.filter((a) => a.symbol === config.market.symbol),
    [alerts, config.market.symbol]
  );

  candlesRef.current = candles;
  signalsRef.current = signals;
  visibleLevelsRef.current = visibleLevels;
  configRef.current = config;

  // Crosshair HUD: resolves hovered timestamp across all 3 panes in real time
  const activeBar = useMemo(() => {
    if (hoverSourcePane === paneId && localHoveredBar) {
      return localHoveredBar;
    }
    if (hoveredTime !== null) {
      return findBarAtOrBefore(candles, hoveredTime);
    }
    return candles[candles.length - 1] ?? null;
  }, [hoverSourcePane, paneId, localHoveredBar, hoveredTime, candles]);

  const isHudLiveHover = hoveredTime !== null;
  const priceDecimals = getSymbolDecimals(config.market.symbol);

  // Initialize Lightweight Charts instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: PINE_COLORS.BACKGROUND },
        textColor: PINE_COLORS.DATA,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#222222', style: LineStyle.Dotted },
        horzLines: { color: '#222222', style: LineStyle.Dotted },
      },
      crosshair: {
        mode: 1,
        vertLine: {
          color: '#525252',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#2E2E2E',
        },
        horzLine: {
          color: '#525252',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#2E2E2E',
        },
      },
      rightPriceScale: {
        borderColor: PINE_COLORS.BORDERS,
        scaleMargins: { top: 0.08, bottom: 0.18 },
      },
      timeScale: {
        borderColor: PINE_COLORS.BORDERS,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 28,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: config.visuals.supColor,
      downColor: config.visuals.resColor,
      borderUpColor: config.visuals.supColor,
      borderDownColor: config.visuals.resColor,
      wickUpColor: config.visuals.supColor,
      wickDownColor: config.visuals.resColor,
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
    });

    const primitive = new SRZonesPrimitive({
      candles: [],
      levels: [],
      projectedHtfLevels: [],
      displayStyle: config.sizing.displayStyle,
      extendUnmitigated: config.filtering.extendUnmitigated,
      showStatsLabels: config.visuals.showStatsLabels,
      supColor: config.visuals.supColor,
      resColor: config.visuals.resColor,
      hoveredLevelKey: null,
      riskRewardOverlay: null,
      backtestTrades: EMPTY_BT_TRADES,
      showBacktestTrades: false,
      lockedRange: null,
      openPaperTrades: EMPTY_PAPER_TRADES,
      alerts: [],
      signals: EMPTY_SIGNALS,
      priceDecimals,
    });
    candleSeries.attachPrimitive(primitive);

    const markersPlugin = createSeriesMarkers(candleSeries, []);

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    primitiveRef.current = primitive;
    markersPluginRef.current = markersPlugin;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    ro.observe(el);

    const hitTestZone = (px: number, py: number): HoveredZoneState | null => {
      const curCandles = candlesRef.current;
      const curLevels = visibleLevelsRef.current;
      const curConfig = configRef.current;
      if (curCandles.length === 0 || curLevels.length === 0) return null;

      const timeScale = chart.timeScale();
      const lastIdx = curCandles.length - 1;
      const lastTime = curCandles[lastIdx].time;
      const lastX = timeScale.timeToCoordinate(lastTime as Time);
      const width = el.clientWidth;

      let barSpacingPx = 6;
      if (curCandles.length >= 2) {
        const prevX = timeScale.timeToCoordinate(curCandles[lastIdx - 1].time as Time);
        if (lastX !== null && prevX !== null && lastX > prevX) {
          barSpacingPx = lastX - prevX;
        }
      }

      let bestMatch: {
        level: Level;
        dist: number;
        activePriority: number;
        durationBars: number;
      } | null = null;

      for (const l of curLevels) {
        if (!l.lineId) continue;

        const yTop = candleSeries.priceToCoordinate(l.top);
        const yBtm = candleSeries.priceToCoordinate(l.btm);
        const yBase = candleSeries.priceToCoordinate(l.basePrice);
        if (yTop === null || yBtm === null || yBase === null) continue;

        const yPad = curConfig.sizing.displayStyle === 'Levels' ? 7 : 4;
        const minY = Math.min(yTop, yBtm) - yPad;
        const maxY = Math.max(yTop, yBtm) + yPad;
        if (py < minY || py > maxY) continue;

        const startXRaw = timeScale.timeToCoordinate(l.startTime as Time);
        const endTRaw = timeScale.timeToCoordinate(
          (l.isMitigated ? l.mitigationTime : lastTime) as Time
        );

        const x1 = startXRaw !== null ? startXRaw : 0;
        let x2 =
          endTRaw !== null
            ? endTRaw
            : lastX !== null
              ? lastX
              : width * 0.8;

        if (!l.isMitigated && curConfig.filtering.extendUnmitigated && lastX !== null) {
          const extPx = Math.min(width - 4, lastX + 25 * barSpacingPx);
          x2 = Math.max(x2, extPx);
          if (l.statsLabel) {
            x2 = Math.min(width, x2 + 170);
          }
        }

        if (px < x1 - 4 || px > x2 + 4) continue;

        const centerDist = Math.abs(py - yBase);
        const activePriority = l.isMitigated ? 1 : 0;
        const durationBars = l.isMitigated
          ? Math.max(0, l.mitigationBar - l.startBar)
          : Math.max(0, lastIdx - l.startBar);

        if (
          !bestMatch ||
          activePriority < bestMatch.activePriority ||
          (activePriority === bestMatch.activePriority && centerDist < bestMatch.dist)
        ) {
          bestMatch = {
            level: l,
            dist: centerDist,
            activePriority,
            durationBars,
          };
        }
      }

      if (!bestMatch) return null;
      return {
        level: bestMatch.level,
        durationBars: bestMatch.durationBars,
        x: px,
        y: py,
      };
    };
    hitTestRef.current = hitTestZone;

    const syncCrosshairState = (nextTime: number | null) => {
      const state = useTradingStore.getState();
      const nextSource = nextTime === null ? null : paneId;
      if (
        state.hoveredTime !== nextTime ||
        state.hoverSourcePane !== nextSource
      ) {
        setCrosshair(nextTime, paneId);
      }
    };

    const updateHoveredZone = (next: HoveredZoneState | null) => {
      setHoveredZone((prev) => {
        if (prev === null && next === null) return prev;
        if (
          prev !== null &&
          next !== null &&
          getLevelKey(prev.level) === getLevelKey(next.level) &&
          Math.round(prev.x) === Math.round(next.x) &&
          Math.round(prev.y) === Math.round(next.y) &&
          prev.durationBars === next.durationBars
        ) {
          return prev;
        }
        return next;
      });
    };

    const updateHoveredBar = (next: Candle | null) => {
      setLocalHoveredBar((prev) =>
        prev?.time === next?.time ? prev : next
      );
    };

    const updateHoveredSignal = (next: EntrySignal | null) => {
      setHoveredSignal((prev) =>
        prev?.id === next?.id ? prev : next
      );
    };

    chart.subscribeCrosshairMove((param) => {
      if (isSyncingCrosshairRef.current || !isPointerInsideRef.current) return;

      if (!param.point) {
        updateHoveredBar(null);
        updateHoveredSignal(null);
        updateHoveredZone(null);
        syncCrosshairState(null);
        return;
      }

      const zoneHit = hitTestZone(param.point.x, param.point.y);
      updateHoveredZone(zoneHit);

      const curCandles = candlesRef.current;
      if (curCandles.length === 0) return;

      let t: number | null = null;
      if (param.time !== undefined) {
        t = Number(param.time);
      } else {
        const coordTime = chart.timeScale().coordinateToTime(param.point.x);
        if (coordTime !== null) {
          t = Number(coordTime);
        }
      }

      if (t === null || !Number.isFinite(t)) {
        // Cursor is in right-offset margin: keep zone tooltip, fallback HUD to latest bar
        const latest = curCandles[curCandles.length - 1];
        updateHoveredBar(latest);
        updateHoveredSignal(null);
        syncCrosshairState(latest.time);
        return;
      }

      const bar = findBarAtOrBefore(curCandles, t);
      updateHoveredBar(bar);
      const sig = bar
        ? signalsRef.current.find((s) => s.time === bar.time) ?? null
        : null;
      updateHoveredSignal(sig);
      syncCrosshairState(bar ? bar.time : t);
    });

    chart.timeScale().subscribeVisibleTimeRangeChange((range) => {
      if (
        isSyncingRangeRef.current ||
        !isPointerInsideRef.current ||
        performance.now() - lastProgrammaticRangeAtRef.current < 100 ||
        !range
      ) {
        return;
      }
      const from = Number(range.from);
      const to = Number(range.to);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        const cur = useTradingStore.getState().visibleTimeRange;
        if (cur && cur.from === from && cur.to === to) return;
        setVisibleTimeRange({ from, to }, paneId);
      }
    });

    const handlePointerEnter = () => {
      isPointerInsideRef.current = true;
    };
    const handleMouseLeave = () => {
      isPointerInsideRef.current = false;
      updateHoveredBar(null);
      updateHoveredSignal(null);
      updateHoveredZone(null);
      syncCrosshairState(null);
    };
    el.addEventListener('pointerenter', handlePointerEnter);
    el.addEventListener('pointermove', handlePointerEnter);
    el.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      el.removeEventListener('pointerenter', handlePointerEnter);
      el.removeEventListener('pointermove', handlePointerEnter);
      el.removeEventListener('mouseleave', handleMouseLeave);
      ro.disconnect();
      markersPlugin.detach();
      candleSeries.detachPrimitive(primitive);
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
      primitiveRef.current = null;
      markersPluginRef.current = null;
      hitTestRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paneId]);

  // Update candle colors, decimal precision & rightOffset when config changes
  useEffect(() => {
    if (!candleSeriesRef.current || !chartRef.current) return;
    const minMove = Number((1 / Math.pow(10, priceDecimals)).toFixed(priceDecimals));
    candleSeriesRef.current.applyOptions({
      upColor: config.visuals.supColor,
      downColor: config.visuals.resColor,
      borderUpColor: config.visuals.supColor,
      borderDownColor: config.visuals.resColor,
      wickUpColor: config.visuals.supColor,
      wickDownColor: config.visuals.resColor,
      priceFormat: {
        type: 'price',
        precision: priceDecimals,
        minMove,
      },
    });
    chartRef.current.timeScale().applyOptions({
      rightOffset: config.filtering.extendUnmitigated ? 28 : 4,
    });
  }, [
    priceDecimals,
    config.visuals.supColor,
    config.visuals.resColor,
    config.filtering.extendUnmitigated,
  ]);

  // Format pivot, sweep, breakout, and entry markers
  const formattedMarkers = useMemo<SeriesMarker<Time>[]>(() => {
    const baseMarkers: SeriesMarker<Time>[] = markers.map((m) => {
      let shape: SeriesMarker<Time>['shape'] = 'circle';
      if (m.kind === 'pivot_low') shape = 'arrowUp';
      else if (m.kind === 'pivot_high') shape = 'arrowDown';

      return {
        time: m.time as Time,
        position: m.position,
        color: m.color,
        shape,
        text:
          m.kind === 'sweep_sup' || m.kind === 'sweep_res'
            ? '●'
            : m.kind.startsWith('break')
              ? '✖'
              : '',
        size: m.kind.startsWith('break') ? 0.8 : 1,
      };
    });

    const entryMarkers: SeriesMarker<Time>[] = signals.map((s) => ({
      time: s.time as Time,
      position: s.side === 'BUY' ? 'belowBar' : 'aboveBar',
      color: s.side === 'BUY' ? config.visuals.supColor : config.visuals.resColor,
      shape: s.side === 'BUY' ? 'arrowUp' : 'arrowDown',
      text: `${s.side === 'BUY' ? 'BUY' : 'SELL'} ${s.rr}R`,
      size: 1.4,
    }));

    const btMarkers: SeriesMarker<Time>[] =
      showBacktestTrades && backtestTrades.length > 0
        ? backtestTrades.flatMap((bt) => [
            {
              time: bt.entryTime as Time,
              position: bt.type === 'LONG' ? 'belowBar' : 'aboveBar',
              color: '#3B82F6',
              shape: bt.type === 'LONG' ? 'arrowUp' : 'arrowDown',
              text: `BT ${bt.type}`,
              size: 1.2,
            },
            {
              time: bt.exitTime as Time,
              position: bt.type === 'LONG' ? 'aboveBar' : 'belowBar',
              color:
                bt.rMultiple > 0
                  ? '#089981'
                  : bt.rMultiple < 0
                    ? '#f23645'
                    : '#808080',
              shape: 'circle',
              text: `EXIT ${bt.rMultiple > 0 ? `+${bt.rMultiple}` : bt.rMultiple}R`,
              size: 0.9,
            },
          ])
        : [];

    return [...baseMarkers, ...entryMarkers, ...btMarkers].sort(
      (a, b) => Number(a.time) - Number(b.time)
    );
  }, [
    markers,
    signals,
    backtestTrades,
    showBacktestTrades,
    config.visuals.supColor,
    config.visuals.resColor,
  ]);

  const hoveredLevelKey = hoveredZone ? getLevelKey(hoveredZone.level) : null;

  // Update candle series, volume series, and markers without re-triggering on hover state
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const markersPlugin = markersPluginRef.current;
    const chart = chartRef.current;

    if (
      !candleSeries ||
      !volumeSeries ||
      !markersPlugin ||
      !chart ||
      candles.length === 0
    ) {
      return;
    }

    isSyncingCrosshairRef.current = true;
    isSyncingRangeRef.current = true;
    try {
      candleSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );

      volumeSeries.setData(
        candles.map((c) => ({
          time: c.time as Time,
          value: Number.isFinite(c.volume)
            ? Math.max(0, Math.min(90000000000000, c.volume))
            : 0,
          color:
            c.close >= c.open
              ? `${config.visuals.supColor}44`
              : `${config.visuals.resColor}44`,
        }))
      );

      markersPlugin.setMarkers(formattedMarkers);

      if (!hasFittedRef.current) {
        hasFittedRef.current = true;
        const visibleCount = Math.min(candles.length, 110);
        const fromIdx = Math.max(0, candles.length - visibleCount);
        chart.timeScale().setVisibleLogicalRange({
          from: fromIdx,
          to: candles.length + (config.filtering.extendUnmitigated ? 26 : 3),
        });
      }
    } finally {
      isSyncingCrosshairRef.current = false;
      isSyncingRangeRef.current = false;
    }
  }, [
    candles,
    formattedMarkers,
    config.filtering.extendUnmitigated,
    config.visuals.supColor,
    config.visuals.resColor,
  ]);

  // Update S&R primitive overlays, zone hover highlight, paper trades, alerts, and Risk/Reward tool
  useEffect(() => {
    const primitive = primitiveRef.current;
    if (!primitive || candles.length === 0) return;

    primitive.updateData({
      candles,
      levels: visibleLevels,
      projectedHtfLevels,
      displayStyle: config.sizing.displayStyle,
      extendUnmitigated: config.filtering.extendUnmitigated,
      showStatsLabels: config.visuals.showStatsLabels,
      supColor: config.visuals.supColor,
      resColor: config.visuals.resColor,
      hoveredLevelKey,
      riskRewardOverlay,
      backtestTrades,
      showBacktestTrades,
      lockedRange,
      openPaperTrades,
      alerts: symbolAlerts,
      signals: paneId === 'ltf' ? signals : EMPTY_SIGNALS,
      priceDecimals,
    });
  }, [
    paneId,
    candles,
    visibleLevels,
    projectedHtfLevels,
    hoveredLevelKey,
    riskRewardOverlay,
    backtestTrades,
    showBacktestTrades,
    lockedRange,
    openPaperTrades,
    symbolAlerts,
    signals,
    priceDecimals,
    config.sizing.displayStyle,
    config.filtering.extendUnmitigated,
    config.visuals.showStatsLabels,
    config.visuals.supColor,
    config.visuals.resColor,
  ]);

  // Close zone context menu on click-away or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const handleDismiss = () => setContextMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', handleDismiss);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleDismiss);
      window.removeEventListener('keydown', handleKey);
    };
  }, [contextMenu]);

  // Apply crosshair position sync from sibling panes
  useEffect(() => {
    const chart = chartRef.current;
    const series = candleSeriesRef.current;
    if (!chart || !series || !crosshairSync) return;
    if (hoverSourcePane === paneId) return;

    isSyncingCrosshairRef.current = true;
    try {
      if (hoveredTime === null) {
        chart.clearCrosshairPosition();
      } else if (candles.length > 0) {
        const match = findBarAtOrBefore(candles, hoveredTime);
        if (match) {
          chart.setCrosshairPosition(match.close, match.time as Time, series);
        }
      }
    } finally {
      isSyncingCrosshairRef.current = false;
    }
  }, [hoveredTime, hoverSourcePane, crosshairSync, paneId, candles]);

  // Apply zoom/scroll sync from sibling panes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !zoomSync || !visibleTimeRange) return;
    if (rangeSourcePane === paneId || candles.length < 2) return;

    const minT = candles[0].time;
    const maxT = candles[candles.length - 1].time;
    const clampedFrom = Math.max(minT, Math.min(maxT, visibleTimeRange.from));
    const clampedTo = Math.max(clampedFrom + 1, Math.min(maxT, visibleTimeRange.to));

    if (clampedTo <= clampedFrom) return;

    isSyncingRangeRef.current = true;
    lastProgrammaticRangeAtRef.current = performance.now();
    try {
      chart.timeScale().setVisibleRange({
        from: clampedFrom as Time,
        to: clampedTo as Time,
      });
    } catch {
      // Ignore transient range bounds mismatch during symbol switch
    } finally {
      isSyncingRangeRef.current = false;
    }
  }, [visibleTimeRange, rangeSourcePane, zoomSync, paneId, candles]);

  const barChangePct =
    activeBar && activeBar.open > 0
      ? ((activeBar.close - activeBar.open) / activeBar.open) * 100
      : 0;

  // Clamp floating zone tooltip inside canvas viewport
  const containerW = containerRef.current?.clientWidth ?? 420;
  const containerH = containerRef.current?.clientHeight ?? 300;
  const tooltipLeft = hoveredZone
    ? Math.max(8, Math.min(containerW - 210, hoveredZone.x + 14))
    : 0;
  const tooltipTop = hoveredZone
    ? Math.max(8, Math.min(containerH - 148, hoveredZone.y - 12))
    : 0;

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (!el || !hitTestRef.current) return;
    const rect = el.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const hit = hitTestRef.current(px, py);
    if (!hit) {
      setContextMenu(null);
      return;
    }
    e.preventDefault();
    setContextMenu({
      level: hit.level,
      zoneKey: getLevelKey(hit.level),
      x: px,
      y: py,
    });
  };

  const handlePaperClick = (side: 'BUY' | 'SELL') => {
    const levelsPlan = computePaperOrderLevels(
      side,
      candles,
      visibleLevels,
      signals,
      currentAtr
    );
    if (!levelsPlan) return;

    const isSetupReady = Boolean(checklist?.ready);
    const setupAligned =
      isSetupReady &&
      ((side === 'BUY' && checklist?.side === 'LONG') ||
        (side === 'SELL' && checklist?.side === 'SHORT'));

    if (setupAligned) {
      void executePaperTrade({
        side,
        entry: levelsPlan.entry,
        stop: levelsPlan.stop,
        takeProfit: levelsPlan.takeProfit,
        isForced: false,
      });
      setForceConfirm(null);
    } else {
      setForceConfirm({
        side,
        entry: levelsPlan.entry,
        stop: levelsPlan.stop,
        takeProfit: levelsPlan.takeProfit,
        rr: levelsPlan.rr,
      });
    }
  };

  const latestClose = candles[candles.length - 1]?.close ?? 0;
  const ctxLeft = contextMenu
    ? Math.max(8, Math.min(containerW - 208, contextMenu.x))
    : 0;
  const ctxTop = contextMenu
    ? Math.max(8, Math.min(containerH - 96, contextMenu.y))
    : 0;
  const existingCtxAlert = contextMenu
    ? symbolAlerts.find(
        (a) => a.zoneKey === contextMenu.zoneKey && a.active && !a.triggered
      )
    : undefined;

  return (
    <section className="relative flex flex-col min-w-0 min-h-[340px] bg-[#161616] border border-[#2E2E2E] rounded-md overflow-hidden">
      {/* Pane Header Strip & Live Crosshair HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#2E2E2E] bg-[#191919] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display text-xs font-semibold tracking-wide text-[#DBDBDB] whitespace-nowrap">
            {title}
          </span>
          <span className="text-[#808080]">·</span>
          <span className="font-mono-tabular text-xs font-semibold text-[#089981] whitespace-nowrap">
            {timeframeLabel}
          </span>
          <span className="hidden 2xl:inline text-[11px] text-[#808080] truncate">
            {subtitle}
          </span>
          {headerActions}
        </div>

        {activeBar && (
          <div
            aria-label={`${title} OHLCV Crosshair HUD`}
            className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#808080] whitespace-nowrap overflow-hidden"
          >
            {isHudLiveHover && (
              <span className="text-[10px] text-[#DBDBDB]/80 pr-0.5">
                {formatHudTimestamp(activeBar.time)}
              </span>
            )}
            <span>
              O{' '}
              <span className="text-[#DBDBDB]">
                {activeBar.open.toFixed(priceDecimals)}
              </span>
            </span>
            <span>
              H{' '}
              <span className="text-[#DBDBDB]">
                {activeBar.high.toFixed(priceDecimals)}
              </span>
            </span>
            <span>
              L{' '}
              <span className="text-[#DBDBDB]">
                {activeBar.low.toFixed(priceDecimals)}
              </span>
            </span>
            <span>
              C{' '}
              <span
                className={
                  activeBar.close >= activeBar.open
                    ? 'text-[#089981]'
                    : 'text-[#f23645]'
                }
              >
                {activeBar.close.toFixed(priceDecimals)}
              </span>
            </span>
            <span
              className={
                barChangePct >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
              }
            >
              {barChangePct >= 0 ? '+' : ''}
              {barChangePct.toFixed(2)}%
            </span>
            <span className="hidden sm:inline">
              V{' '}
              <span className="text-[#DBDBDB]">
                {formatVolume(activeBar.volume)}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Chart Canvas Area */}
      <div
        onContextMenu={handleCanvasContextMenu}
        className="relative flex-1 min-h-[260px] min-w-0"
      >
        <div ref={containerRef} className="absolute inset-0" />

        {/* Bias Context Reason Codes HUD Overlay */}
        {paneId === 'bias' && biasScore && (
          <div
            aria-label="Bias Score Breakdown HUD"
            className="pointer-events-none absolute top-2 left-2 z-20 flex flex-wrap items-center gap-1.5 bg-[#161616]/90 border border-[#2E2E2E] rounded px-2.5 py-1.5 text-[10px] font-mono-tabular shadow-lg max-w-[calc(100%-70px)]"
          >
            <span
              className={`font-bold pr-1 border-r border-[#2E2E2E] ${
                biasScore.score >= 30
                  ? 'text-[#089981]'
                  : biasScore.score <= -30
                    ? 'text-[#f23645]'
                    : 'text-[#808080]'
              }`}
            >
              Bias {biasScore.score > 0 ? `+${biasScore.score}` : biasScore.score}
            </span>
            {[
              { label: 'EMA50', delta: biasScore.emaDelta },
              { label: 'HTF Prox', delta: biasScore.proximityDelta },
              {
                label:
                  lastSwingType === 'HH_HL'
                    ? 'HH/HL'
                    : lastSwingType === 'LH_LL'
                      ? 'LL/HL'
                      : 'LL/HL',
                delta: biasScore.swingDelta,
              },
              { label: 'Sweep', delta: biasScore.sweepDelta },
            ].map((item) => {
              const colorCls =
                item.delta > 0
                  ? 'text-[#089981] border-[#089981]/35 bg-[#089981]/10'
                  : item.delta < 0
                    ? 'text-[#f23645] border-[#f23645]/35 bg-[#f23645]/10'
                    : 'text-[#808080] border-[#2E2E2E] bg-[#1C1C1C]';
              const signed =
                item.delta > 0
                  ? `+${item.delta}`
                  : item.delta < 0
                    ? `${item.delta}`
                    : '0';
              return (
                <span
                  key={item.label}
                  className={`px-1.5 py-0.5 rounded border font-semibold whitespace-nowrap ${colorCls}`}
                >
                  [{signed} {item.label}]
                </span>
              );
            })}
          </div>
        )}

        {/* Paper Trading Execution Floating Bar (Confirmation & Entry pane) */}
        {paneId === 'ltf' && (
          <div className="absolute bottom-2 left-2 z-20 flex flex-col items-start gap-1.5 max-w-[calc(100%-70px)]">
            {forceConfirm && (
              <div
                role="alertdialog"
                aria-label="Manual Trade Override Confirmation"
                className="bg-[#161616]/95 border border-[#f59e0b]/70 rounded px-2.5 py-2 text-[11px] shadow-xl space-y-1.5"
              >
                <div className="flex items-center gap-1.5 font-semibold text-[#f59e0b]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Warning: No active setup. Force execute?</span>
                </div>
                <div className="font-mono-tabular text-[10px] text-[#808080]">
                  {forceConfirm.side} @ {forceConfirm.entry.toFixed(priceDecimals)} · SL{' '}
                  {forceConfirm.stop.toFixed(priceDecimals)} · TP{' '}
                  {forceConfirm.takeProfit.toFixed(priceDecimals)} ({forceConfirm.rr}R) · 1% Risk ($
                  {(paperBalance * 0.01).toFixed(0)})
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void executePaperTrade({
                        side: forceConfirm.side,
                        entry: forceConfirm.entry,
                        stop: forceConfirm.stop,
                        takeProfit: forceConfirm.takeProfit,
                        isForced: true,
                      });
                      setForceConfirm(null);
                    }}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold text-[#161616] ${
                      forceConfirm.side === 'BUY'
                        ? 'bg-[#089981] hover:bg-[#0aa88e]'
                        : 'bg-[#f23645] hover:bg-[#ff4b5a] text-white'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    <span>Confirm {forceConfirm.side}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setForceConfirm(null)}
                    className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E]"
                  >
                    <X className="w-3 h-3" />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 bg-[#161616]/90 border border-[#2E2E2E] rounded px-2 py-1 shadow-lg">
              <button
                type="button"
                onClick={() => handlePaperClick('BUY')}
                className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular font-bold transition-colors whitespace-nowrap ${
                  checklist?.ready && checklist.side === 'LONG'
                    ? 'bg-[#089981] text-[#161616] ring-1 ring-[#089981] shadow-[0_0_10px_rgba(8,153,129,0.35)]'
                    : 'bg-[#089981]/20 text-[#089981] border border-[#089981]/50 hover:bg-[#089981]/30'
                }`}
              >
                BUY
              </button>
              <button
                type="button"
                onClick={() => handlePaperClick('SELL')}
                className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular font-bold transition-colors whitespace-nowrap ${
                  checklist?.ready && checklist.side === 'SHORT'
                    ? 'bg-[#f23645] text-white ring-1 ring-[#f23645] shadow-[0_0_10px_rgba(242,54,69,0.35)]'
                    : 'bg-[#f23645]/20 text-[#f23645] border border-[#f23645]/50 hover:bg-[#f23645]/30'
                }`}
              >
                SELL
              </button>

              {checklist?.ready && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-tabular font-semibold bg-[#089981]/15 text-[#089981] border border-[#089981]/40">
                  SETUP READY ({checklist.side})
                </span>
              )}

              <span className="text-[10px] font-mono-tabular text-[#808080] px-1">
                Bal ${paperBalance.toFixed(0)}
              </span>

              {openPaperTrades
                .filter((t) => t.status === 'OPEN')
                .map((trade) => {
                  const risk = Math.max(
                    Math.abs(trade.entry - trade.stop),
                    trade.entry * 0.0001
                  );
                  const liveDiff =
                    trade.direction === 'LONG'
                      ? latestClose - trade.entry
                      : trade.entry - latestClose;
                  const liveR = Number((liveDiff / risk).toFixed(2));
                  return (
                    <div
                      key={trade.id}
                      className="flex items-center gap-1.5 pl-1.5 border-l border-[#2E2E2E] text-[10px] font-mono-tabular"
                    >
                      <span
                        className={
                          trade.direction === 'LONG'
                            ? 'text-[#089981] font-semibold'
                            : 'text-[#f23645] font-semibold'
                        }
                      >
                        {trade.direction}
                      </span>
                      <span
                        className={
                          liveR >= 0 ? 'text-[#089981]' : 'text-[#f23645]'
                        }
                      >
                        {liveR >= 0 ? `+${liveR}` : liveR}R
                      </span>
                      <button
                        type="button"
                        onClick={() => closePaperTrade(trade.id, latestClose)}
                        title="Close open paper trade at market"
                        className="px-1.5 py-0.5 rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E]"
                      >
                        Close
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* Right-Click Zone Context Menu */}
        {contextMenu && (
          <div
            role="menu"
            aria-label="Zone Actions"
            onMouseDown={(e) => e.stopPropagation()}
            style={{ left: `${ctxLeft}px`, top: `${ctxTop}px` }}
            className="absolute z-40 w-48 bg-[#161616] border border-[#2E2E2E] rounded-md shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-3 py-1.5 border-b border-[#2E2E2E] bg-[#191919] flex items-center justify-between font-mono-tabular text-[10px]">
              <span
                className={
                  contextMenu.level.isSupport
                    ? 'text-[#089981] font-semibold'
                    : 'text-[#f23645] font-semibold'
                }
              >
                {contextMenu.level.isSupport ? 'Support Zone' : 'Resistance Zone'}
              </span>
              <span className="text-[#DBDBDB]">
                {contextMenu.level.basePrice.toFixed(priceDecimals)}
              </span>
            </div>
            {existingCtxAlert ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  removeAlert(existingCtxAlert.id);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-[#f23645] hover:bg-[#222222]"
              >
                <BellOff className="w-3.5 h-3.5" />
                <span>Remove Zone Alert</span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  addAlert({
                    symbol: config.market.symbol,
                    zoneKey: contextMenu.zoneKey,
                    paneLabel:
                      paneId === 'htf'
                        ? 'HTF'
                        : paneId === 'bias'
                          ? 'Bias'
                          : 'LTF',
                    isSupport: contextMenu.level.isSupport,
                    top: contextMenu.level.top,
                    btm: contextMenu.level.btm,
                    basePrice: contextMenu.level.basePrice,
                  });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-[#DBDBDB] hover:bg-[#222222]"
              >
                <Bell className="w-3.5 h-3.5 text-[#089981]" />
                <span>Set Alert Here</span>
              </button>
            )}
          </div>
        )}

        {/* Interactive Zone Hover Tooltip */}
        {hoveredZone && !contextMenu && (
          <div
            role="tooltip"
            style={{ left: `${tooltipLeft}px`, top: `${tooltipTop}px` }}
            className="pointer-events-none absolute z-30 w-[196px] bg-[#161616]/95 border border-[#2E2E2E] rounded px-3 py-2 text-[11px] font-mono-tabular shadow-xl"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[#2E2E2E]">
              <span
                className={`font-semibold ${
                  hoveredZone.level.isSupport
                    ? 'text-[#089981]'
                    : 'text-[#f23645]'
                }`}
              >
                {hoveredZone.level.isSupport ? 'Support Zone' : 'Resistance Zone'}
              </span>
              <span className="text-[#DBDBDB]">
                {hoveredZone.level.basePrice.toFixed(priceDecimals)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-y-1 gap-x-2">
              <span className="text-[#808080]">Entries:</span>
              <span className="text-right text-[#DBDBDB]">
                {hoveredZone.level.entries}
              </span>

              <span className="text-[#808080]">Sweeps:</span>
              <span className="text-right text-[#DBDBDB]">
                {hoveredZone.level.sweeps}
              </span>

              <span className="text-[#808080]">Traded Vol:</span>
              <span className="text-right text-[#DBDBDB]">
                {formatVolume(hoveredZone.level.tradedVolume)}
              </span>

              <span className="text-[#808080]">Duration:</span>
              <span className="text-right text-[#DBDBDB]">
                {hoveredZone.durationBars} bars
              </span>

              <span className="text-[#808080]">Status:</span>
              <span
                className={`text-right font-semibold ${
                  hoveredZone.level.isMitigated
                    ? 'text-[#808080]'
                    : 'text-[#089981]'
                }`}
              >
                {hoveredZone.level.isMitigated ? 'Mitigated' : 'Active'}
              </span>
            </div>
          </div>
        )}

        {/* Hovered Entry Signal Tooltip */}
        {hoveredSignal && (
          <div className="pointer-events-none absolute left-3 top-3 z-20 bg-[#161616]/95 border border-[#2E2E2E] rounded px-3 py-2 text-xs font-mono-tabular shadow-lg">
            <div className="flex items-center gap-2 mb-1">
              <span
                className={
                  hoveredSignal.side === 'BUY'
                    ? 'text-[#089981] font-semibold'
                    : 'text-[#f23645] font-semibold'
                }
              >
                {hoveredSignal.side === 'BUY' ? '▲ BUY' : '▼ SELL'} SIGNAL
              </span>
              <span className="text-[#808080]">·</span>
              <span className="text-[#DBDBDB]">{hoveredSignal.rr}R</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px]">
              <span className="text-[#808080]">Entry</span>
              <span className="text-right text-[#DBDBDB]">
                {hoveredSignal.entry.toFixed(priceDecimals)}
              </span>
              <span className="text-[#808080]">Stop</span>
              <span className="text-right text-[#f23645]">
                {hoveredSignal.stop.toFixed(priceDecimals)}
              </span>
              <span className="text-[#808080]">TP1</span>
              <span className="text-right text-[#089981]">
                {hoveredSignal.tp1.toFixed(priceDecimals)}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
