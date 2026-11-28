import React, { useEffect, useRef } from 'react';
import { Bell, BellRing, RotateCcw, Trash2, X } from 'lucide-react';
import { getSymbolDecimals } from '../engine/defaultConfig';
import { useTradingStore } from '../store/useTradingStore';

export const AlertManager: React.FC = () => {
  const alerts = useTradingStore((s) => s.alerts);
  const alertsOpen = useTradingStore((s) => s.alertsOpen);
  const lastAlertNotice = useTradingStore((s) => s.lastAlertNotice);
  const hasUnreadAlert = useTradingStore((s) => s.hasUnreadAlert);
  const setAlertsOpen = useTradingStore((s) => s.setAlertsOpen);
  const removeAlert = useTradingStore((s) => s.removeAlert);
  const rearmAlert = useTradingStore((s) => s.rearmAlert);
  const clearTriggeredAlerts = useTradingStore((s) => s.clearTriggeredAlerts);
  const dismissAlertNotice = useTradingStore((s) => s.dismissAlertNotice);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const activeCount = alerts.filter((a) => a.active && !a.triggered).length;
  const triggeredCount = alerts.filter((a) => a.triggered).length;
  const isFlashing = hasUnreadAlert || lastAlertNotice !== null;

  useEffect(() => {
    if (!alertsOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [alertsOpen, setAlertsOpen]);

  return (
    <>
      <div ref={wrapperRef} className="relative">
        <button
          type="button"
          onClick={() => setAlertsOpen(!alertsOpen)}
          aria-label="Open Alert Manager"
          title="Manage Zone Price Alerts"
          className={`relative flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 ${
            isFlashing
              ? 'border-[#f59e0b] text-[#f59e0b] bg-[#f59e0b]/15 animate-pulse shadow-[0_0_10px_rgba(245,158,11,0.35)]'
              : alertsOpen
                ? 'border-[#089981]/70 text-[#089981] bg-[#089981]/10'
                : 'border-[#2E2E2E] text-[#DBDBDB] bg-[#1F1F1F] hover:bg-[#2E2E2E]'
          }`}
        >
          {isFlashing ? (
            <BellRing className="w-3.5 h-3.5 text-[#f59e0b]" />
          ) : activeCount > 0 ? (
            <BellRing className="w-3.5 h-3.5 text-[#089981]" />
          ) : (
            <Bell className="w-3.5 h-3.5 text-[#808080]" />
          )}
          <span>Alerts</span>
          {activeCount > 0 && (
            <span
              className={`px-1.5 py-0.2 text-[10px] font-mono-tabular font-bold rounded-full ${
                isFlashing
                  ? 'bg-[#f59e0b] text-[#161616]'
                  : 'bg-[#089981] text-[#161616]'
              }`}
            >
              {activeCount}
            </span>
          )}
        </button>

        {alertsOpen && (
          <div
            role="dialog"
            aria-label="Alert Manager"
            className="absolute right-0 mt-2 w-80 sm:w-96 z-50 bg-[#161616] border border-[#2E2E2E] rounded-md shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#2E2E2E] bg-[#191919]">
              <div className="flex items-center gap-2">
                <Bell className="w-3.5 h-3.5 text-[#089981]" />
                <span className="font-display text-xs font-semibold text-[#DBDBDB]">
                  Zone Alert Manager ({activeCount} active)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {triggeredCount > 0 && (
                  <button
                    type="button"
                    onClick={clearTriggeredAlerts}
                    className="text-[10px] text-[#808080] hover:text-[#DBDBDB] underline"
                  >
                    Clear Triggered
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAlertsOpen(false)}
                  aria-label="Close alert manager"
                  className="text-[#808080] hover:text-[#DBDBDB]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#2E2E2E]/70">
              {alerts.length === 0 ? (
                <div className="p-5 text-center text-xs text-[#808080] space-y-1">
                  <p>No active price alerts.</p>
                  <p className="text-[11px]">
                    Right-click any S&amp;R zone on a chart and choose{' '}
                    <span className="text-[#089981] font-medium">
                      &ldquo;Set Alert Here&rdquo;
                    </span>
                    .
                  </p>
                </div>
              ) : (
                alerts.map((alert) => {
                  const decimals = getSymbolDecimals(alert.symbol);
                  return (
                    <div
                      key={alert.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#1C1C1C]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-mono-tabular">
                          <span className="font-semibold text-[#DBDBDB]">
                            {alert.symbol}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              alert.isSupport
                                ? 'bg-[#089981]/15 text-[#089981]'
                                : 'bg-[#f23645]/15 text-[#f23645]'
                            }`}
                          >
                            {alert.isSupport ? 'SUP' : 'RES'}
                          </span>
                          <span
                            className={`text-[10px] ${
                              alert.triggered
                                ? 'text-[#f59e0b]'
                                : 'text-[#089981]'
                            }`}
                          >
                            {alert.triggered ? 'TRIGGERED' : 'ARMED'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono-tabular text-[#808080] mt-0.5">
                          Zone: {alert.btm.toFixed(decimals)} –{' '}
                          {alert.top.toFixed(decimals)}
                          {alert.triggeredPrice !== undefined && (
                            <span className="text-[#DBDBDB] ml-1.5">
                              @ {alert.triggeredPrice.toFixed(decimals)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {alert.triggered && (
                          <button
                            type="button"
                            onClick={() => rearmAlert(alert.id)}
                            title="Re-arm alert"
                            className="p-1 rounded border border-[#2E2E2E] text-[#808080] hover:text-[#089981]"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeAlert(alert.id)}
                          title="Delete alert"
                          aria-label={`Delete alert ${alert.id}`}
                          className="p-1 rounded border border-[#2E2E2E] text-[#808080] hover:text-[#f23645]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Live Triggered Alert Toast */}
      {lastAlertNotice && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm bg-[#191919] border border-[#089981] rounded-md shadow-2xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs"
        >
          <BellRing
            className={`w-4 h-4 mt-0.5 shrink-0 ${
              lastAlertNotice.isSupport ? 'text-[#089981]' : 'text-[#f23645]'
            }`}
          />
          <div className="flex-1 min-w-0">
            <div className="font-display font-semibold text-[#DBDBDB]">
              Zone Alert Triggered
            </div>
            <div className="font-mono-tabular text-[11px] text-[#808080] mt-0.5">
              {lastAlertNotice.message}
            </div>
          </div>
          <button
            type="button"
            onClick={dismissAlertNotice}
            aria-label="Dismiss alert notification"
            className="text-[#808080] hover:text-[#DBDBDB]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
};
