import React from 'react';
import { RotateCcw, Settings, SlidersHorizontal, X } from 'lucide-react';
import { PINE_COLORS } from '../types/trading';
import { useTradingStore } from '../store/useTradingStore';

export const SettingsModal: React.FC = () => {
  const open = useTradingStore((s) => s.settingsModalOpen);
  const setSettingsModalOpen = useTradingStore((s) => s.setSettingsModalOpen);
  const setSettingsOpen = useTradingStore((s) => s.setSettingsOpen);
  const config = useTradingStore((s) => s.config);
  const projectHtfZones = useTradingStore((s) => s.projectHtfZones);
  const setConfig = useTradingStore((s) => s.setConfig);
  const toggleProjectHtfZones = useTradingStore((s) => s.toggleProjectHtfZones);

  if (!open) return null;

  const handleResetVisuals = () => {
    setConfig((c) => ({
      ...c,
      visuals: {
        ...c.visuals,
        supColor: PINE_COLORS.BULL_COLOR,
        resColor: PINE_COLORS.BEAR_COLOR,
        showStatsLabels: true,
        alertOnSetupReady: true,
      },
    }));
    if (!projectHtfZones) {
      toggleProjectHtfZones();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        role="dialog"
        aria-label="Chart Aesthetics & Display Settings"
        className="w-full max-w-md bg-[#161616] border border-[#2E2E2E] rounded-md shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#2E2E2E] bg-[#191919]">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#089981]" />
            <h2 className="font-display text-sm font-semibold text-[#DBDBDB]">
              Chart Aesthetics &amp; Visual Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            aria-label="Close chart settings modal"
            className="p-1 text-[#808080] hover:text-[#DBDBDB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-5 text-xs">
          {/* Support & Resistance Zone Colors */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#808080]">
              Zone &amp; Candle Palette
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919] space-y-1.5">
                <label
                  htmlFor="sm-sup-color"
                  className="block text-[11px] text-[#808080]"
                >
                  Support Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="sm-sup-color"
                    type="color"
                    value={config.visuals.supColor}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        visuals: { ...c.visuals, supColor: e.target.value },
                      }))
                    }
                    className="h-7 w-10 bg-transparent border border-[#2E2E2E] rounded cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[#DBDBDB]">
                    {config.visuals.supColor.toUpperCase()}
                  </span>
                </div>
              </div>

              <div className="p-2.5 rounded border border-[#2E2E2E] bg-[#191919] space-y-1.5">
                <label
                  htmlFor="sm-res-color"
                  className="block text-[11px] text-[#808080]"
                >
                  Resistance Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="sm-res-color"
                    type="color"
                    value={config.visuals.resColor}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        visuals: { ...c.visuals, resColor: e.target.value },
                      }))
                    }
                    className="h-7 w-10 bg-transparent border border-[#2E2E2E] rounded cursor-pointer"
                  />
                  <span className="font-mono-tabular text-[#DBDBDB]">
                    {config.visuals.resColor.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Overlays & Labels Toggles */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#808080]">
              Overlays &amp; Zone Labels
            </div>

            <label className="flex items-center justify-between gap-3 p-3 rounded border border-[#2E2E2E] bg-[#191919] cursor-pointer hover:border-[#3E3E3E]">
              <div>
                <div className="font-medium text-[#DBDBDB]">
                  Zone Stats Labels
                </div>
                <div className="text-[11px] text-[#808080] font-mono-tabular">
                  Show E: | S: | SW: | V: | D: tags on the right side of zones
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.visuals.showStatsLabels}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    visuals: {
                      ...c.visuals,
                      showStatsLabels: e.target.checked,
                    },
                  }))
                }
                className="w-4 h-4 accent-[#089981]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded border border-[#2E2E2E] bg-[#191919] cursor-pointer hover:border-[#3E3E3E]">
              <div>
                <div className="font-medium text-[#DBDBDB]">
                  HTF Projection Lines
                </div>
                <div className="text-[11px] text-[#808080]">
                  Project HTF Support &amp; Resistance zones onto Bias and LTF panes
                </div>
              </div>
              <input
                type="checkbox"
                checked={projectHtfZones}
                onChange={toggleProjectHtfZones}
                className="w-4 h-4 accent-[#089981]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded border border-[#2E2E2E] bg-[#191919] cursor-pointer hover:border-[#3E3E3E]">
              <div>
                <div className="font-medium text-[#DBDBDB]">
                  Alert me when a Setup is READY
                </div>
                <div className="text-[11px] text-[#808080]">
                  Play ping chime &amp; send browser notification when the Entry Checklist turns READY
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.visuals.alertOnSetupReady}
                onChange={(e) =>
                  setConfig((c) => ({
                    ...c,
                    visuals: {
                      ...c.visuals,
                      alertOnSetupReady: e.target.checked,
                    },
                  }))
                }
                className="w-4 h-4 accent-[#089981]"
              />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[#2E2E2E] bg-[#191919]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetVisuals}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E]"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#808080]" />
              <span>Reset Defaults</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsModalOpen(false);
                setSettingsOpen(true);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E]"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#089981]" />
              <span>Full Indicator Inputs</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            className="px-3.5 py-1.5 text-xs font-medium rounded bg-[#089981] text-[#161616] hover:bg-[#0aa88e]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
