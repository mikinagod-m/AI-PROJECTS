# Verify tv-bridge + tradingview MCP servers start correctly.
$ErrorActionPreference = "Stop"

Write-Host "=== MCP path checks ===" -ForegroundColor Cyan

$tvPy = "C:\Users\Michaelm1\Documents\AI-Projects\tradingview-mcp\.venv\Scripts\python.exe"
$brPy = "C:\Users\Michaelm1\Documents\AI-Projects\xau-story\tv-bridge\.venv\Scripts\python.exe"

foreach ($p in @($tvPy, $brPy)) {
    if (Test-Path $p) { Write-Host "OK  $p" -ForegroundColor Green }
    else { Write-Host "MISSING  $p" -ForegroundColor Red }
}

Write-Host "`n=== Import checks ===" -ForegroundColor Cyan
Push-Location "C:\Users\Michaelm1\Documents\AI-Projects\tradingview-mcp"
& $tvPy -u -c "import tradingview_mcp.server; print('tradingview MCP module OK')"
Pop-Location

Push-Location "C:\Users\Michaelm1\Documents\AI-Projects\xau-story\tv-bridge"
& $brPy -u -c "import mcp_server; print('xau-tv-bridge MCP module OK')"
& $brPy -u -c "from cdp_reader import read_live_chart; r=read_live_chart(); print('CDP:', r.get('connected'), r.get('symbol'))"
Pop-Location

Write-Host "`n=== Chrome CDP (9222) ===" -ForegroundColor Cyan
try {
    $targets = Invoke-RestMethod -Uri "http://127.0.0.1:9222/json/list" -TimeoutSec 3
    $chart = $targets | Where-Object { $_.url -match "tradingview.com/chart" } | Select-Object -First 1
    if ($chart) { Write-Host "OK  Chart tab: $($chart.url)" -ForegroundColor Green }
    else { Write-Host "WARN  Chrome debug on but no TV chart tab" -ForegroundColor Yellow }
} catch {
    Write-Host "FAIL  Chrome CDP not running - run tv-bridge/start-chrome-debug.ps1" -ForegroundColor Red
}

Write-Host "`n=== Cursor MCP config ===" -ForegroundColor Cyan
Write-Host "File: $env:USERPROFILE\.cursor\mcp.json"
Write-Host "Next: Cursor Settings - MCP - Restart both servers (or restart Cursor)" -ForegroundColor Yellow
