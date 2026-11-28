import React, { useRef, useState } from 'react';
import { Download, Trash2, Upload, X } from 'lucide-react';
import { getSymbolDecimals } from '../engine/defaultConfig';
import { useTradingStore } from '../store/useTradingStore';
import { JournalTrade, TradeDirection, TradeStatus } from '../types/trading';

const STATUS_OPTIONS: TradeStatus[] = ['WIN', 'LOSS', 'BE'];
const CSV_HEADERS = [
  'id',
  'symbol',
  'direction',
  'entry',
  'stop',
  'takeProfit',
  'rMultiple',
  'status',
  'timestamp',
  'notes',
] as const;

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeJournalToCsv(trades: JournalTrade[]): string {
  const rows = [CSV_HEADERS.join(',')];
  for (const t of trades) {
    rows.push(
      [
        escapeCsvCell(t.id),
        escapeCsvCell(t.symbol),
        escapeCsvCell(t.direction),
        escapeCsvCell(t.entry),
        escapeCsvCell(t.stop),
        escapeCsvCell(t.takeProfit),
        escapeCsvCell(t.rMultiple),
        escapeCsvCell(t.status),
        escapeCsvCell(t.timestamp),
        escapeCsvCell(t.notes ?? ''),
      ].join(',')
    );
  }
  return rows.join('\n');
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseCsvToJournalTrades(csvText: string): {
  trades: JournalTrade[];
  skipped: number;
} {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { trades: [], skipped: 0 };
  }

  const headerCells = parseCsvRow(lines[0]).map((h) => h.toLowerCase());
  const hasHeader =
    headerCells.includes('symbol') &&
    headerCells.includes('direction') &&
    headerCells.includes('entry');

  const colIndex = (name: string, fallback: number): number => {
    if (!hasHeader) return fallback;
    const idx = headerCells.indexOf(name.toLowerCase());
    return idx >= 0 ? idx : -1;
  };

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const trades: JournalTrade[] = [];
  let skipped = 0;

  for (let idx = 0; idx < dataLines.length; idx += 1) {
    const cells = parseCsvRow(dataLines[idx]);
    const get = (name: string, fallbackIdx: number): string => {
      const cIdx = colIndex(name, fallbackIdx);
      return cIdx >= 0 && cIdx < cells.length ? cells[cIdx] : '';
    };

    const rawSymbol = get('symbol', 1);
    const rawDir = get('direction', 2).toUpperCase();
    const entry = Number(get('entry', 3));
    const stop = Number(get('stop', 4));
    const takeProfit = Number(get('takeprofit', 5));
    const rawR = Number(get('rmultiple', 6));
    const rawStatus = get('status', 7).toUpperCase();
    const rawTimestamp = get('timestamp', 8);
    const notes = get('notes', 9);

    if (
      !rawSymbol ||
      (rawDir !== 'LONG' && rawDir !== 'SHORT') ||
      !Number.isFinite(entry) ||
      !Number.isFinite(stop) ||
      !Number.isFinite(takeProfit)
    ) {
      skipped += 1;
      continue;
    }

    const status: TradeStatus =
      rawStatus === 'WIN' || rawStatus === 'LOSS' || rawStatus === 'BE'
        ? rawStatus
        : Number.isFinite(rawR)
          ? rawR > 0
            ? 'WIN'
            : rawR < 0
              ? 'LOSS'
              : 'BE'
          : 'BE';

    const rMultiple = Number.isFinite(rawR)
      ? Number(rawR.toFixed(2))
      : status === 'LOSS'
        ? -1
        : status === 'BE'
          ? 0
          : 2;

    let timestamp = Number(rawTimestamp);
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      const parsedDate = Date.parse(rawTimestamp);
      timestamp = Number.isFinite(parsedDate)
        ? Math.floor(parsedDate / 1000)
        : Math.floor(Date.now() / 1000) - idx;
    } else if (timestamp > 1e12) {
      timestamp = Math.floor(timestamp / 1000);
    }

    const id =
      get('id', 0) ||
      `csv-${rawSymbol}-${rawDir}-${timestamp}-${idx}`;

    trades.push({
      id,
      symbol: rawSymbol,
      direction: rawDir as TradeDirection,
      entry,
      stop,
      takeProfit,
      rMultiple,
      status,
      timestamp,
      notes: notes || undefined,
    });
  }

  return { trades, skipped };
}

export const JournalPanel: React.FC = () => {
  const open = useTradingStore((s) => s.journalOpen);
  const journal = useTradingStore((s) => s.journal);
  const setJournalOpen = useTradingStore((s) => s.setJournalOpen);
  const updateJournalTradeStatus = useTradingStore(
    (s) => s.updateJournalTradeStatus
  );
  const removeJournalTrade = useTradingStore((s) => s.removeJournalTrade);
  const importJournalTrades = useTradingStore((s) => s.importJournalTrades);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!open) return null;

  const handleExportCsv = () => {
    if (journal.length === 0) return;
    const csv = serializeJournalToCsv(journal);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `sr-pro-journal-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setNotice({
      kind: 'success',
      text: `Exported ${journal.length} trade${journal.length === 1 ? '' : 's'} to CSV.`,
    });
  };

  const handleImportFile = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const { trades, skipped } = parseCsvToJournalTrades(text);
      if (trades.length === 0) {
        setNotice({
          kind: 'error',
          text: 'No valid trades found. Expected columns: id,symbol,direction,entry,stop,takeProfit,rMultiple,status,timestamp,notes',
        });
        return;
      }
      importJournalTrades(trades);
      setNotice({
        kind: 'success',
        text:
          skipped > 0
            ? `Imported ${trades.length} trade(s) (${skipped} invalid row(s) skipped).`
            : `Imported ${trades.length} trade(s) into journal.`,
      });
    } catch {
      setNotice({
        kind: 'error',
        text: 'Failed to read CSV file. Ensure it is a valid UTF-8 CSV export.',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-4xl bg-[#161616] border border-[#2E2E2E] rounded-md overflow-hidden shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#2E2E2E]">
          <h2 className="font-display text-sm font-semibold text-[#DBDBDB]">
            Execution Signal Journal
          </h2>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#089981]" />
              <span>Import CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={journal.length === 0}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-[#2E2E2E] bg-[#1F1F1F] text-[#DBDBDB] hover:bg-[#2E2E2E] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#089981]" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setJournalOpen(false)}
              aria-label="Close journal"
              className="p-1 text-[#808080] hover:text-[#DBDBDB]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`flex items-center justify-between px-4 py-2 text-xs border-b border-[#2E2E2E] ${
              notice.kind === 'success'
                ? 'bg-[#089981]/10 text-[#089981]'
                : 'bg-[#f23645]/10 text-[#f23645]'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-current opacity-80 hover:opacity-100"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="max-h-[440px] overflow-y-auto">
          {journal.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#808080]">
              No signals logged yet. Log a trade from an active setup in the Confirmation/Entry pane or import an existing CSV backup.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs font-mono-tabular">
              <thead>
                <tr className="border-b border-[#2E2E2E] text-[#808080] bg-[#191919]">
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Symbol</th>
                  <th className="px-3 py-2">Dir</th>
                  <th className="px-3 py-2 text-right">Entry</th>
                  <th className="px-3 py-2 text-right">Stop</th>
                  <th className="px-3 py-2 text-right">TP</th>
                  <th className="px-3 py-2 text-right">R Multiple</th>
                  <th className="px-3 py-2 text-center">Outcome</th>
                  <th className="px-3 py-2 text-right" />
                </tr>
              </thead>
              <tbody>
                {journal.map((item) => {
                  const decimals = getSymbolDecimals(item.symbol);
                  return (
                    <tr
                      key={item.id}
                      className="border-b border-[#2E2E2E]/60 hover:bg-[#1E1E1E]"
                    >
                      <td className="px-3 py-2 text-[#808080] whitespace-nowrap">
                        {new Date(item.timestamp * 1000).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-[#DBDBDB] whitespace-nowrap">
                        {item.symbol}
                      </td>
                      <td
                        className={`px-3 py-2 font-semibold whitespace-nowrap ${
                          item.direction === 'LONG'
                            ? 'text-[#089981]'
                            : 'text-[#f23645]'
                        }`}
                      >
                        {item.direction}
                      </td>
                      <td className="px-3 py-2 text-right text-[#DBDBDB]">
                        {item.entry.toFixed(decimals)}
                      </td>
                      <td className="px-3 py-2 text-right text-[#f23645]">
                        {item.stop.toFixed(decimals)}
                      </td>
                      <td className="px-3 py-2 text-right text-[#089981]">
                        {item.takeProfit.toFixed(decimals)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-semibold ${
                          item.rMultiple > 0
                            ? 'text-[#089981]'
                            : item.rMultiple < 0
                              ? 'text-[#f23645]'
                              : 'text-[#808080]'
                        }`}
                      >
                        {item.rMultiple > 0
                          ? `+${item.rMultiple}`
                          : item.rMultiple}
                        R
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-1">
                          {item.status === 'OPEN' && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded border border-[#3B82F6] text-[#3B82F6] bg-[#3B82F6]/10 font-semibold">
                              OPEN
                            </span>
                          )}
                          {STATUS_OPTIONS.map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                updateJournalTradeStatus(item.id, st)
                              }
                              className={`px-1.5 py-0.5 text-[10px] rounded border transition-colors ${
                                item.status === st
                                  ? st === 'WIN'
                                    ? 'border-[#089981] text-[#089981] bg-[#089981]/10'
                                    : st === 'LOSS'
                                      ? 'border-[#f23645] text-[#f23645] bg-[#f23645]/10'
                                      : 'border-[#808080] text-[#DBDBDB] bg-[#2E2E2E]'
                                  : 'border-[#2E2E2E] text-[#808080] hover:text-[#DBDBDB]'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeJournalTrade(item.id)}
                          aria-label={`Remove trade ${item.id}`}
                          className="p-1 text-[#808080] hover:text-[#f23645]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
