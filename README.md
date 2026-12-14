# MT4 Institutional Trading Dashboard

Real-time MetaTrader 4 (MT4) monitoring terminal for **`GOLD_MT4.ex4`** and Exness / MT4 trading accounts.

## Architecture

```text
MT4 Terminal (GOLD_MT4.ex4 + GOLD.set)
   └── Companion EA (MT4_Dashboard_Bridge.ex4 — read-only, separate chart)
          ├── Transport A: Zero-Config Atomic File Bridge (Common/Files & MQL4/Files)
          └── Transport B: Authenticated HTTP Push (X-Bridge-Token -> FastAPI)
                 ↓
       Python FastAPI Backend + SQLite / PostgreSQL + MT4 Log Watcher
                 ↓
       WebSocket (/ws/live) + REST API (/api/v1/*)
                 ↓
       React + TypeScript + Tailwind + TradingView Lightweight Charts
```

## Phase 1 Inspection Findings (`GOLD_MT4.ex4` & `GOLD.set`)
- `GOLD_MT4.ex4` is a compiled binary MQL4 Expert Advisor (159,542 bytes) whose source code cannot be modified.
- `GOLD.set` and MT4 logs show a dual-engine grid/hedge architecture (`InpMagic=7799`, `InpMagic2=9977`) using Moving Average + HILO filters, grid scaling, and Equity Guardian limits.
- `MT4_Dashboard_Bridge.mq4` (compiled to `MT4_Dashboard_Bridge.ex4`) runs **read-only** on a separate MT4 chart so it never interferes with `GOLD_MT4.ex4` order execution.

## Quick Start

### 1. Attach the Companion Bridge in MT4 (Exness or MetaTrader 4)
`MT4_Dashboard_Bridge.ex4` has already been compiled and placed in:
- `mt4_bridge/MT4_Dashboard_Bridge.ex4`
- `C:\Users\Piyush\AppData\Roaming\MetaQuotes\Terminal\50CA3DFB510CC5A8F28B48D1BF2A5702\MQL4\Experts\MT4_Dashboard_Bridge.ex4`

If you use a separate **Exness MT4** terminal:
1. Open Exness MT4 → **File → Open Data Folder → `MQL4\Experts\`**.
2. Copy `mt4_bridge\MT4_Dashboard_Bridge.ex4` into `MQL4\Experts\`.
3. Restart MT4 (or right-click **Expert Advisors → Refresh** in Navigator).
4. Keep `GOLD_MT4` running on your trading chart.
5. Open a **second chart** (any symbol, e.g., `XAUUSDm`), drag **`MT4_Dashboard_Bridge`** onto it, and make sure **AutoTrading** is enabled.
6. *(Optional)* For sub-second HTTP push in addition to the automatic File Bridge, go to **Tools → Options → Expert Advisors**, check **Allow WebRequest for listed URL**, and add `http://127.0.0.1:8010`.

### 2. Launch Backend + Dashboard
Run from PowerShell:
```powershell
.\start_dashboard.ps1
```
Or manually in two terminals:
```powershell
# Terminal 1 — Backend
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010

# Terminal 2 — Frontend
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173
```
Open `http://127.0.0.1:5173` in your browser.

## Security & Production Configuration
- Account numbers are automatically masked (`#****XXXX`) in all backend responses; MT4 passwords are never requested, stored, or sent to the frontend.
- Set a custom bridge token via environment variable before running in production:
  - `MT4_BRIDGE_TOKEN="your-strong-random-token"` (match `InpBridgeToken` in `MT4_Dashboard_Bridge`)
- For PostgreSQL in production:
  - `MT4_DASH_DATABASE_URL="postgresql+asyncpg://user:pass@localhost:5432/mt4_dashboard"`
- Bind behind an HTTPS/WSS reverse proxy (e.g., Nginx/Caddy) if accessing remotely; never expose an unauthenticated MT4 terminal directly to the public internet.

## Running Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
