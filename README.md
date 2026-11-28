# Support & Resistance Pro Multi-Timeframe Terminal

A full-stack trading terminal (**Python 3.11 + FastAPI** backend and **React + TypeScript + Lightweight-Charts + Zustand** frontend) that faithfully ports the **Support & Resistance Pro Toolkit** Pine Script logic across three synchronized chart panes:

1. **HTF (Structure & Major S&R)** — S&R Pro zones/levels, swing markers (`▼`/`▲`), +25 bar unmitigated extensions with live zone stats (`E | S | SW | V | D`), and the 4×7 **Support & Resistance Pro Statistics** dashboard.
2. **Bias (Directional Context)** — Deterministic `-100..+100` bias gauge, directional trend arrow (`▲`/`▼`/`◆`), 4-factor breakdown (`EMA(50)`, `HH&HL / LH&LL`, `HTF Proximity`, `LTF Sweep`), projected HTF S&R zones, and nearest HTF zone distance in ATR multiples.
3. **Confirmation / Entry (Execution)** — LTF S&R zones + projected HTF zones, sweep dots (`●`), breakout crosses (`✖`), `▲ BUY` / `▼ SELL` markers with Entry / Stop / TP1 / R:R tooltips, and a live 4-rule Trade Checklist (`READY` / `WAIT`) with SQLite trade journal logging.

---

## 3-Window Layout Mockup

```text
+---------------------------------------------------------------------------------------------------+
| S&R Pro Toolkit | [BTC/USDT v] [LTF 5m] Biasx[8] HTFx[8] | [Donchian|Pivots|CSID|ZigZag] | Inputs |
+---------------------------------+---------------------------------+-------------------------------+
| HTF Structure · 320m   OHLCV    | Bias Context · 40m     OHLCV    | Confirmation & Entry · 5m     |
|---------------------------------|---------------------------------|-------------------------------|
|  +---------------------------+  |                                 |                               |
|  | S&R Pro Statistics (4x7)  |  |  --- Projected HTF Res (dashed) |  --- Projected HTF Res        |
|  | Sup / Res / Total         |  |                                 |       ● (Sweep)               |
|  +---------------------------+  |       ▼ (Pivot High)            |  ▼ SELL (1.9R)                |
|  [======= Res Zone =======]     |  [==== Bias Res Zone ====]      |  [=== LTF Res Zone ===]       |
|       ▲ (Pivot Low)             |                                 |       ▲ BUY (2.4R)            |
|  [======= Sup Zone =======] +25 |  --- Projected HTF Sup (dashed) |  [=== LTF Sup Zone ===]   ✖   |
|  E:4 | S:9 | SW:1 | V:1.2M      |                                 |                               |
+---------------------------------+---------------------------------+-------------------------------+
|                                 | Bias Gauge:  ▲ BULLISH (+75)    | Entry Checklist: READY        |
|                                 | [-100 ====|====[####]+100]      | [x] Bias  [x] Sweep           |
|                                 | EMA +25 | HH&HL +25 | Prox +25  | [x] Close [x] Vol > SMA(20)   |
+---------------------------------+---------------------------------+-------------------------------+
```

---

## Project Tree

```text
.
├── config.yaml
├── package.json
├── vite.config.ts
├── index.html
├── README.md
├── backend/
│   ├── __init__.py
│   ├── app.py
│   ├── bias_entry.py
│   ├── config_loader.py
│   ├── data_adapter.py
│   ├── db.py
│   ├── mock_data.py
│   ├── requirements.txt
│   ├── sr_engine.py
│   └── tests/
│       └── test_sr_engine.py
└── src/
    ├── App.tsx
    ├── index.css
    ├── main.tsx
    ├── types/
    │   └── trading.ts
    ├── store/
    │   └── useTradingStore.ts
    ├── engine/
    │   ├── biasEntry.ts
    │   ├── defaultConfig.ts
    │   ├── mockData.ts
    │   ├── srEngine.ts
    │   └── __tests__/
    │       └── srEngine.test.ts
    └── components/
        ├── BiasGaugePanel.tsx
        ├── ChartPane.tsx
        ├── HTFDashboardOverlay.tsx
        ├── JournalPanel.tsx
        ├── SRZonesPrimitive.ts
        ├── SettingsDrawer.tsx
        ├── TopBar.tsx
        └── TradeChecklistPanel.tsx
```

---

## Strength Formula

While the Pine source defines `strength` on `type level` and leaves the exact scoring weight open, this implementation uses a transparent, deterministic integer score updated on every unmitigated bar:

```text
strength = round( entries + (2 * sweeps) + (tradedVolume / max(avgBarVolume, 1e-9)) )
```

- **`entries`**: Number of bars that wicked or traded inside the zone without closing beyond its invalidation boundary.
- **`2 * sweeps`**: Liquidity sweeps (`low < btm` with body above `btm` for support; `high > top` with body below `top` for resistance) carry double weight because stop-runs strongly validate institutional interest.
- **`tradedVolume / avgBarVolume`**: Normalized cumulative volume traded inside `[btm, top]` relative to the running average bar volume.

---

## Configuration Reference (`config.yaml`)

| Section | Key | Default | Description |
| --- | --- | --- | --- |
| `market` | `symbol` | `BTC/USDT` | Active trading pair (`BTC/USDT`, `ETH/USDT`, `SOL/USDT`, `AAPL`, `SPY`, `NVDA`) |
| `market` | `dataSource` | `mock` | Data adapter: `mock` (offline), `ccxt` (crypto), or `yfinance` (equities) |
| `market` | `baseLtfTimeframe` | `5m` | Base Execution pane timeframe |
| `market` | `biasMultiplier` | `8` | Bias TF = `biasMultiplier × LTF` |
| `market` | `htfMultiplier` | `8` | HTF = `htfMultiplier × Bias TF` |
| `detection` | `method` | `Donchian` | `Donchian` \| `Pivots` \| `CSID` \| `ZigZag` |
| `detection` | `sensitivity` | `10.0` | Lookback bars (`Pivots`/`Donchian`/`CSID`) or % deviation (`ZigZag`) |
| `sizing` | `displayStyle` | `Zones` | `Zones` (shaded box + center line) or `Levels` (line only) |
| `sizing` | `atrPeriod` | `200` | Wilder RMA ATR period with `cumRange / (bar_index + 1)` NaN fallback |
| `sizing` | `atrMult` | `0.5` | Inner zone depth multiplier |
| `sizing` | `securityMult` | `0.0` | Outer breakout buffer multiplier |
| `filtering` | `overlapMode` | `Hide Overlapping (Oldest Precedence)` | `None` \| `Merge Overlapping` \| `Hide Overlapping (Oldest Precedence)` \| `Hide Overlapping (Youngest Precedence)` |
| `filtering` | `maxLevels` | `5` | Max simultaneous active unmitigated zones (1..50) |
| `filtering` | `showBrokenSR` | `true` | Keep mitigated zones rendered historically |
| `filtering` | `extendUnmitigated` | `true` | Extend active zones +25 bars with live stats label |
| `minimumRequirements` | `minEntries`, `minStrength`, `minSweeps`, `minVolume`, `minDuration` | `0` | Per-level visibility thresholds |
| `visuals` | `supColor` / `resColor` | `#089981` / `#f23645` | Exact Pine Script bull/bear palette |
| `visuals` | `sweepHighlight` / `breakHighlight` | `true` | Render `●` sweep and `✖` breakout markers |
| `dashboard` | `enabled`, `position`, `size` | `true`, `Top Right`, `Small` | 4×7 HTF S&R Pro Statistics overlay |

---

## Installation & Running

### Backend (Python 3.11 + FastAPI)
```bash
pip install -r backend/requirements.txt
uvicorn backend.app:app --reload --port 8000
```

### Frontend (React + Vite)
```bash
npm install
npm run dev
```

### Running Unit Tests
```bash
# Python tests (7 suites)
pytest backend/tests/test_sr_engine.py -v

# TypeScript tests (7 suites)
npm test
```

---

## How to Run in 60 Seconds

1. **Install dependencies**:
   ```bash
   pip install -r backend/requirements.txt && npm install
   ```
2. **Start the FastAPI WebSocket backend** (Terminal 1):
   ```bash
   uvicorn backend.app:app --reload --port 8000
   ```
3. **Start the React UI** (Terminal 2):
   ```bash
   npm run dev
   ```
4. **Open** `http://localhost:3000` in your browser. The app immediately streams synchronized **HTF**, **Bias**, and **Confirmation/Entry** charts offline using `mock_data.py` with zero API keys required (and falls back cleanly to the in-browser TypeScript engine if the Python server is stopped).
