$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting MT4 Trading Dashboard..." -ForegroundColor Cyan

# Start FastAPI backend in a new PowerShell window
$backendCmd = "cd '$root\backend'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd

# Start Vite frontend in a new PowerShell window
$frontendCmd = "cd '$root\frontend'; npm run dev -- --host 127.0.0.1 --port 5173"
Start-Process powershell -ArgumentList "-NoExit", "-Command", $frontendCmd

Start-Sleep -Seconds 2
Write-Host "Dashboard URL : http://127.0.0.1:5173" -ForegroundColor Green
Write-Host "Backend API   : http://127.0.0.1:8010/api/v1/health" -ForegroundColor Green
Write-Host "Attach MT4_Dashboard_Bridge.ex4 to a separate chart in MT4 to begin live streaming." -ForegroundColor Yellow
