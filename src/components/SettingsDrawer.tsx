import React from 'react';
import { Download, RotateCcw, X } from 'lucide-react';
import { dump } from 'js-yaml';
import { useTradingStore } from '../store/useTradingStore';
import {
  DashboardPosition,
  DashboardSize,
  DataSourceType,
  DetectionMethod,
  DisplayStyle,
  OverlapMode,
} from '../types/trading';

const METHODS: DetectionMethod[] = ['Pivots', 'Donchian', 'CSID', 'ZigZag'];
const DISPLAY_STYLES: DisplayStyle[] = ['Zones', 'Levels'];
const OVERLAP_MODES: OverlapMode[] = [
  'None',
  'Merge Overlapping',
  'Hide Overlapping (Oldest Precedence)',
  'Hide Overlapping (Youngest Precedence)',
];
const DASH_POSITIONS: DashboardPosition[] = [
  'Top Right',
  'Bottom Right',
  'Bottom Left',
];
const DASH_SIZES: DashboardSize[] = ['Tiny', 'Small', 'Normal', 'Large', 'Huge'];
const DATA_SOURCES: DataSourceType[] = ['mock', 'ccxt', 'yfinance'];

export const SettingsDrawer: React.FC = () => {
  const open = useTradingStore((s) => s.settingsOpen);
  const config = useTradingStore((s) => s.config);
  const setConfig = useTradingStore((s) => s.setConfig);
  const resetConfig = useTradingStore((s) => s.resetConfig);
  const setSettingsOpen = useTradingStore((s) => s.setSettingsOpen);

  if (!open) return null;

  const handleDownloadYaml = () => {
    const content = dump(config);
    const blob = new Blob([content], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.yaml';
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputCls =
    'w-full bg-[#1F1F1F] border border-[#2E2E2E] rounded px-2.5 py-1.5 text-xs font-mono-tabular text-[#DBDBDB] focus:outline-none focus:border-[#089981]';
  const labelCls = 'block text-[11px] text-[#808080] mb-1';
  const sectionCls = 'py-3 border-b border-[#2E2E2E] space-y-2.5';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
      <div className="w-full max-w-md bg-[#161616] border-l border-[#2E2E2E] h-full flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#2E2E2E]">
          <h2 className="font-display text-sm font-semibold text-[#DBDBDB]">
            Indicator &amp; Sync Inputs
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadYaml}
              className="flex items-center gap-1 px-2 py-1 text-xs text-[#DBDBDB] bg-[#1F1F1F] border border-[#2E2E2E] rounded hover:bg-[#2E2E2E]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>config.yaml</span>
            </button>
            <button
              type="button"
              onClick={resetConfig}
              className="flex items-center gap-1 px-2 py-1 text-xs text-[#DBDBDB] bg-[#1F1F1F] border border-[#2E2E2E] rounded hover:bg-[#2E2E2E]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
              className="p-1 text-[#808080] hover:text-[#DBDBDB]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-6">
          {/* Market & Data Adapter */}
          <div className={sectionCls}>
            <h3 className="text-xs font-semibold text-[#DBDBDB]">
              Data Adapter
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Source Adapter</label>
                <select
                  value={config.market.dataSource}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      market: {
                        ...c.market,
                        dataSource: e.target.value as DataSourceType,
                      },
                    }))
                  }
                  className={inputCls}
                >
                  {DATA_SOURCES.map((ds) => (
                    <option key={ds} value={ds}>
                      {ds}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Bars Per Pane</label>
                <input
                  type="number"
                  min={60}
                  max={1000}
                  value={config.market.barsPerPane}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      market: {
                        ...c.market,
                        barsPerPane: Math.max(60, Number(e.target.value) || 260),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* G1: Detection Settings */}
          <div className={sectionCls}>
            <h3 className="text-xs font-semibold text-[#DBDBDB]">
              Detection Settings
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Detection Method</label>
                <select
                  value={config.detection.method}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      detection: {
                        ...c.detection,
                        method: e.target.value as DetectionMethod,
                      },
                    }))
                  }
                  className={inputCls}
                >
                  {METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Swing Sensitivity</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.1}
                  value={config.detection.sensitivity}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      detection: {
                        ...c.detection,
                        sensitivity: Math.max(0.1, Number(e.target.value) || 10),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* G2: Zone & Level Sizing */}
          <div className={sectionCls}>
            <h3 className="text-xs font-semibold text-[#DBDBDB]">
              Zone &amp; Level Sizing
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Display Style</label>
                <select
                  value={config.sizing.displayStyle}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      sizing: {
                        ...c.sizing,
                        displayStyle: e.target.value as DisplayStyle,
                      },
                    }))
                  }
                  className={inputCls}
                >
                  {DISPLAY_STYLES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>ATR Period</label>
                <input
                  type="number"
                  min={1}
                  value={config.sizing.atrPeriod}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      sizing: {
                        ...c.sizing,
                        atrPeriod: Math.max(1, Number(e.target.value) || 200),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Zone Depth (ATR Mult)</label>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={config.sizing.atrMult}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      sizing: {
                        ...c.sizing,
                        atrMult: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Breakout Buffer (ATR Mult)</label>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={config.sizing.securityMult}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      sizing: {
                        ...c.sizing,
                        securityMult: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* G3: Filtering & Visibility */}
          <div className={sectionCls}>
            <h3 className="text-xs font-semibold text-[#DBDBDB]">
              Filtering &amp; Visibility
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className={labelCls}>Overlap Handling</label>
                <select
                  value={config.filtering.overlapMode}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      filtering: {
                        ...c.filtering,
                        overlapMode: e.target.value as OverlapMode,
                      },
                    }))
                  }
                  className={inputCls}
                >
                  {OVERLAP_MODES.map((om) => (
                    <option key={om} value={om}>
                      {om}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Max Active (Unmitigated)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={config.filtering.maxLevels}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      filtering: {
                        ...c.filtering,
                        maxLevels: Math.max(1, Math.min(50, Number(e.target.value) || 5)),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div className="flex flex-col justify-end gap-1.5 text-xs">
                <label className="flex items-center gap-2 text-[#DBDBDB]">
                  <input
                    type="checkbox"
                    checked={config.filtering.showBrokenSR}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        filtering: { ...c.filtering, showBrokenSR: e.target.checked },
                      }))
                    }
                  />
                  <span>Show Broken S&amp;R</span>
                </label>
                <label className="flex items-center gap-2 text-[#DBDBDB]">
                  <input
                    type="checkbox"
                    checked={config.filtering.extendUnmitigated}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        filtering: {
                          ...c.filtering,
                          extendUnmitigated: e.target.checked,
                        },
                      }))
                    }
                  />
                  <span>Extend Active S&amp;R</span>
                </label>
              </div>
            </div>
          </div>

          {/* G4: Minimum Requirements */}
          <div className={sectionCls}>
            <h3 className="text-xs font-semibold text-[#DBDBDB]">
              Minimum Requirements
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Min Price Entries</label>
                <input
                  type="number"
                  min={0}
                  value={config.minimumRequirements.minEntries}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      minimumRequirements: {
                        ...c.minimumRequirements,
                        minEntries: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Min Overall Strength</label>
                <input
                  type="number"
                  min={0}
                  value={config.minimumRequirements.minStrength}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      minimumRequirements: {
                        ...c.minimumRequirements,
                        minStrength: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Min Sweeps</label>
                <input
                  type="number"
                  min={0}
                  value={config.minimumRequirements.minSweeps}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      minimumRequirements: {
                        ...c.minimumRequirements,
                        minSweeps: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Min Traded Volume</label>
                <input
                  type="number"
                  min={0}
                  value={config.minimumRequirements.minVolume}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      minimumRequirements: {
                        ...c.minimumRequirements,
                        minVolume: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Min Duration (Bars)</label>
                <input
                  type="number"
                  min={0}
                  value={config.minimumRequirements.minDuration}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      minimumRequirements: {
                        ...c.minimumRequirements,
                        minDuration: Math.max(0, Number(e.target.value) || 0),
                      },
                    }))
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          {/* G5: Visuals & Styles */}
          <div className={sectionCls}>
            <h3 className="text-xs font-semibold text-[#DBDBDB]">
              Visuals &amp; Styles
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Support Color</label>
                <input
                  type="color"
                  value={config.visuals.supColor}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      visuals: { ...c.visuals, supColor: e.target.value },
                    }))
                  }
                  className="h-8 w-full bg-[#1F1F1F] border border-[#2E2E2E] rounded p-0.5 cursor-pointer"
                />
              </div>
              <div>
                <label className={labelCls}>Resistance Color</label>
                <input
                  type="color"
                  value={config.visuals.resColor}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      visuals: { ...c.visuals, resColor: e.target.value },
                    }))
                  }
                  className="h-8 w-full bg-[#1F1F1F] border border-[#2E2E2E] rounded p-0.5 cursor-pointer"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#DBDBDB]">
                <input
                  type="checkbox"
                  checked={config.visuals.sweepHighlight}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      visuals: { ...c.visuals, sweepHighlight: e.target.checked },
                    }))
                  }
                />
                <span>Highlight Sweeps (●)</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[#DBDBDB]">
                <input
                  type="checkbox"
                  checked={config.visuals.breakHighlight}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      visuals: { ...c.visuals, breakHighlight: e.target.checked },
                    }))
                  }
                />
                <span>Highlight Breakouts (✖)</span>
              </label>
            </div>
          </div>

          {/* Dashboard */}
          <div className="py-3 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#DBDBDB]">Statistics Sidebar</h3>
            <label className="flex items-center gap-2 text-xs text-[#DBDBDB]">
              <input
                type="checkbox"
                checked={config.dashboard.enabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  useTradingStore.getState().setStatsSidebarOpen(checked);
                  setConfig((c) => ({
                    ...c,
                    dashboard: { ...c.dashboard, enabled: checked },
                  }));
                }}
              />
              <span>Show Statistics Right Sidebar</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Position</label>
                <select
                  value={config.dashboard.position}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      dashboard: {
                        ...c.dashboard,
                        position: e.target.value as DashboardPosition,
                      },
                    }))
                  }
                  className={inputCls}
                >
                  {DASH_POSITIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Size</label>
                <select
                  value={config.dashboard.size}
                  onChange={(e) =>
                    setConfig((c) => ({
                      ...c,
                      dashboard: {
                        ...c.dashboard,
                        size: e.target.value as DashboardSize,
                      },
                    }))
                  }
                  className={inputCls}
                >
                  {DASH_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
