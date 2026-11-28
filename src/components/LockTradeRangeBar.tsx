import React, { useCallback, useMemo, useRef } from 'react';
import { Lock, RotateCcw, Unlock } from 'lucide-react';
import { Candle } from '../types/trading';
import { useTradingStore } from '../store/useTradingStore';

interface LockTradeRangeBarProps {
  candles: Candle[];
  variant?: 'topbar' | 'sidebar';
}

function formatRangeTimestamp(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

function findNearestIndex(candles: Candle[], targetTime: number): number {
  if (candles.length === 0) return 0;
  let lo = 0;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time < targetTime) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

export const LockTradeRangeBar: React.FC<LockTradeRangeBarProps> = ({
  candles,
  variant = 'topbar',
}) => {
  const lockedRange = useTradingStore((s) => s.lockedRange);
  const setLockedRange = useTradingStore((s) => s.setLockedRange);
  const resetLockedRange = useTradingStore((s) => s.resetLockedRange);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const maxIdx = Math.max(0, candles.length - 1);
  const minGap = Math.min(8, Math.max(1, Math.floor(candles.length / 20)));

  const { startIdx, endIdx } = useMemo(() => {
    if (candles.length === 0) return { startIdx: 0, endIdx: 0 };
    const rawStart =
      lockedRange.startTime !== null
        ? findNearestIndex(candles, lockedRange.startTime)
        : 0;
    const rawEnd =
      lockedRange.endTime !== null
        ? findNearestIndex(candles, lockedRange.endTime)
        : maxIdx;
    const clampedStart = Math.max(0, Math.min(maxIdx - minGap, rawStart));
    const clampedEnd = Math.max(clampedStart + minGap, Math.min(maxIdx, rawEnd));
    return { startIdx: clampedStart, endIdx: clampedEnd };
  }, [candles, lockedRange.startTime, lockedRange.endTime, maxIdx, minGap]);

  const applyIndices = useCallback(
    (nextStart: number, nextEnd: number, forceEnable = true) => {
      if (candles.length === 0) return;
      const s = Math.max(0, Math.min(maxIdx - minGap, nextStart));
      const e = Math.max(s + minGap, Math.min(maxIdx, nextEnd));
      setLockedRange({
        enabled: forceEnable,
        startTime: candles[s].time,
        endTime: candles[e].time,
      });
    },
    [candles, maxIdx, minGap, setLockedRange]
  );

  const beginDrag = (handle: 'start' | 'end') => (e: React.PointerEvent) => {
    e.preventDefault();
    if (maxIdx <= 0) return;

    const updateFromClientX = (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const idx = Math.round(ratio * maxIdx);
      if (handle === 'start') {
        const clamped = Math.min(idx, endIdx - minGap);
        applyIndices(clamped, endIdx, true);
      } else {
        const clamped = Math.max(idx, startIdx + minGap);
        applyIndices(startIdx, clamped, true);
      }
    };

    updateFromClientX(e.clientX);

    const onMove = (moveEvt: PointerEvent) => updateFromClientX(moveEvt.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (candles.length < 2) return null;

  const startPct = maxIdx > 0 ? (startIdx / maxIdx) * 100 : 0;
  const endPct = maxIdx > 0 ? (endIdx / maxIdx) * 100 : 100;
  const activeBars = endIdx - startIdx + 1;

  const handleToggleLock = () => {
    if (lockedRange.enabled) {
      setLockedRange({
        enabled: false,
        startTime: lockedRange.startTime,
        endTime: lockedRange.endTime,
      });
    } else {
      const defaultStart =
        lockedRange.startTime !== null
          ? startIdx
          : Math.floor(maxIdx * 0.2);
      const defaultEnd =
        lockedRange.endTime !== null ? endIdx : maxIdx;
      applyIndices(defaultStart, defaultEnd, true);
    }
  };

  const renderDualTrack = () => (
    <div
      ref={trackRef}
      className="relative h-7 flex-1 min-w-[160px] flex items-center select-none touch-none px-1"
    >
      {/* Full track */}
      <div className="w-full h-2 rounded-full bg-[#2E2E2E] relative overflow-hidden">
        {/* Dimmed left */}
        {lockedRange.enabled && startPct > 0 && (
          <div
            style={{ width: `${startPct}%` }}
            className="absolute left-0 top-0 bottom-0 bg-[#525252]/40"
          />
        )}
        {/* Active selection */}
        <div
          style={{
            left: `${startPct}%`,
            width: `${Math.max(1, endPct - startPct)}%`,
          }}
          className={`absolute top-0 bottom-0 rounded-full transition-colors ${
            lockedRange.enabled ? 'bg-[#089981]' : 'bg-[#525252]'
          }`}
        />
      </div>

      {/* Start Handle (Large easy-to-grab thumb) */}
      <button
        type="button"
        role="slider"
        aria-label="Lock Trade Range Start"
        aria-valuemin={0}
        aria-valuemax={endIdx - minGap}
        aria-valuenow={startIdx}
        onPointerDown={beginDrag('start')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') applyIndices(startIdx + 1, endIdx, true);
          if (e.key === 'ArrowLeft') applyIndices(startIdx - 1, endIdx, true);
        }}
        style={{ left: `calc(${startPct}% - 10px)` }}
        title={`Start: ${formatRangeTimestamp(candles[startIdx].time)}`}
        className={`absolute w-5 h-5 rounded-full border-2 shadow-lg flex items-center justify-center cursor-ew-resize transition-transform hover:scale-110 active:scale-115 ${
          lockedRange.enabled
            ? 'bg-[#DBDBDB] border-[#089981]'
            : 'bg-[#A3A3A3] border-[#161616]'
        }`}
      >
        <span className="w-0.5 h-2.5 rounded-full bg-[#161616]" />
      </button>

      {/* End Handle (Large easy-to-grab thumb) */}
      <button
        type="button"
        role="slider"
        aria-label="Lock Trade Range End"
        aria-valuemin={startIdx + minGap}
        aria-valuemax={maxIdx}
        aria-valuenow={endIdx}
        onPointerDown={beginDrag('end')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') applyIndices(startIdx, endIdx + 1, true);
          if (e.key === 'ArrowLeft') applyIndices(startIdx, endIdx - 1, true);
        }}
        style={{ left: `calc(${endPct}% - 10px)` }}
        title={`End: ${formatRangeTimestamp(candles[endIdx].time)}`}
        className={`absolute w-5 h-5 rounded-full border-2 shadow-lg flex items-center justify-center cursor-ew-resize transition-transform hover:scale-110 active:scale-115 ${
          lockedRange.enabled
            ? 'bg-[#DBDBDB] border-[#089981]'
            : 'bg-[#A3A3A3] border-[#161616]'
        }`}
      >
        <span className="w-0.5 h-2.5 rounded-full bg-[#161616]" />
      </button>
    </div>
  );

  if (variant === 'sidebar') {
    return (
      <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919] space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleToggleLock}
            className={`flex items-center gap-1.5 font-medium transition-colors ${
              lockedRange.enabled ? 'text-[#089981]' : 'text-[#DBDBDB]'
            }`}
          >
            {lockedRange.enabled ? (
              <Lock className="w-3.5 h-3.5" />
            ) : (
              <Unlock className="w-3.5 h-3.5 text-[#808080]" />
            )}
            <span>Lock Trade Range</span>
          </button>
          <span className="font-mono-tabular text-[11px] text-[#808080]">
            {lockedRange.enabled ? `${activeBars}/${candles.length} bars` : 'Full History'}
          </span>
        </div>

        {renderDualTrack()}

        <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#808080]">
          <span>{formatRangeTimestamp(candles[startIdx].time)}</span>
          <div className="flex items-center gap-2">
            <span>{formatRangeTimestamp(candles[endIdx].time)}</span>
            {lockedRange.enabled && (
              <button
                type="button"
                onClick={resetLockedRange}
                className="text-[#DBDBDB] hover:text-[#089981] underline"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      aria-label="Lock Trade Range Selector"
      className="flex flex-wrap items-center gap-3 px-3 py-1.5 bg-[#181818] border-b border-[#2E2E2E] text-xs shrink-0"
    >
      <button
        type="button"
        onClick={handleToggleLock}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded border font-medium transition-colors whitespace-nowrap shrink-0 ${
          lockedRange.enabled
            ? 'border-[#089981]/70 bg-[#089981]/15 text-[#089981]'
            : 'border-[#2E2E2E] bg-[#1F1F1F] text-[#808080] hover:text-[#DBDBDB]'
        }`}
      >
        {lockedRange.enabled ? (
          <Lock className="w-3.5 h-3.5" />
        ) : (
          <Unlock className="w-3.5 h-3.5" />
        )}
        <span>{lockedRange.enabled ? 'Range Locked' : 'Lock Trade Range'}</span>
      </button>

      <span className="font-mono-tabular text-[11px] text-[#DBDBDB] whitespace-nowrap">
        {formatRangeTimestamp(candles[startIdx].time)}
      </span>

      {renderDualTrack()}

      <span className="font-mono-tabular text-[11px] text-[#DBDBDB] whitespace-nowrap">
        {formatRangeTimestamp(candles[endIdx].time)}
      </span>

      <span className="hidden sm:inline font-mono-tabular text-[11px] text-[#808080] whitespace-nowrap">
        {lockedRange.enabled
          ? `${activeBars} / ${candles.length} bars active`
          : `All ${candles.length} bars`}
      </span>

      {lockedRange.enabled && (
        <button
          type="button"
          onClick={resetLockedRange}
          title="Reset to full chart history"
          className="flex items-center gap-1 px-2 py-0.5 text-[11px] rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#808080] hover:text-[#DBDBDB] transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Full</span>
        </button>
      )}
    </div>
  );
};
