import React from 'react';
import {
  DashboardPosition,
  DashboardSize,
  DashboardStats,
  PINE_COLORS,
} from '../types/trading';

interface HTFDashboardOverlayProps {
  stats: DashboardStats;
  enabled: boolean;
  position: DashboardPosition;
  size: DashboardSize;
}

const POSITION_CLASSES: Record<DashboardPosition, string> = {
  'Top Right': 'top-2.5 right-14',
  'Bottom Right': 'bottom-8 right-14',
  'Bottom Left': 'bottom-8 left-2.5',
};

const SIZE_CLASSES: Record<DashboardSize, string> = {
  Tiny: 'text-[9px] px-1.5 py-0.5',
  Small: 'text-[10px] px-2 py-1',
  Normal: 'text-[11px] px-2.5 py-1.5',
  Large: 'text-xs px-3 py-1.5',
  Huge: 'text-[13px] px-3.5 py-2',
};

export const HTFDashboardOverlay: React.FC<HTFDashboardOverlayProps> = ({
  stats,
  enabled,
  position,
  size,
}) => {
  if (!enabled) return null;

  const cellCls = `${SIZE_CLASSES[size]} border border-[#2E2E2E] font-mono-tabular whitespace-nowrap`;

  return (
    <div
      className={`pointer-events-auto absolute z-10 ${POSITION_CLASSES[position]} shadow-md`}
      style={{ backgroundColor: PINE_COLORS.BACKGROUND }}
    >
      <table className="border-collapse border border-[#2E2E2E]">
        <thead>
          <tr>
            <th
              colSpan={4}
              className={`${cellCls} text-center font-semibold`}
              style={{ color: PINE_COLORS.DATA }}
            >
              Support &amp; Resistance Pro Statistics
            </th>
          </tr>
          <tr>
            <th className={`${cellCls} text-left`} style={{ color: PINE_COLORS.HEADERS }} />
            <th className={`${cellCls} text-center`} style={{ color: PINE_COLORS.HEADERS }}>
              Support
            </th>
            <th className={`${cellCls} text-center`} style={{ color: PINE_COLORS.HEADERS }}>
              Resistance
            </th>
            <th className={`${cellCls} text-center`} style={{ color: PINE_COLORS.HEADERS }}>
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className={`${cellCls} text-left`} style={{ color: PINE_COLORS.HEADERS }}>
              Active / Total
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.supActive} / {stats.supTotal}
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.resActive} / {stats.resTotal}
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.activeTotal} / {stats.grandTotal}
            </td>
          </tr>
          <tr>
            <td className={`${cellCls} text-left`} style={{ color: PINE_COLORS.HEADERS }}>
              Mitigated %
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.supMitigatedPct}%
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.resMitigatedPct}%
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.totalMitigatedPct}%
            </td>
          </tr>
          <tr>
            <td className={`${cellCls} text-left`} style={{ color: PINE_COLORS.HEADERS }}>
              Avg Duration
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.supAvgDuration}b
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.resAvgDuration}b
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.totalAvgDuration}b
            </td>
          </tr>
          <tr>
            <td className={`${cellCls} text-left`} style={{ color: PINE_COLORS.HEADERS }}>
              Avg Volume
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.supAvgVolume}
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.resAvgVolume}
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.totalAvgVolume}
            </td>
          </tr>
          <tr>
            <td className={`${cellCls} text-left`} style={{ color: PINE_COLORS.HEADERS }}>
              Total Sweeps
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.supSweeps}
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.resSweeps}
            </td>
            <td className={`${cellCls} text-right`} style={{ color: PINE_COLORS.DATA }}>
              {stats.totalSweeps}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};
