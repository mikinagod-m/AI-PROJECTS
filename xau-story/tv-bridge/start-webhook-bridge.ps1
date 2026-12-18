# Local Miracle / TradingView webhook receiver (port 8787)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$py = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $py)) {
  Write-Host "Creating venv and installing requirements..."
  python -m venv .venv
  & $py -m pip install -q -r requirements.txt
}

Write-Host "tv-bridge webhook: http://127.0.0.1:8787/webhook"
Write-Host "Miracle state API:  http://127.0.0.1:8787/state"
Write-Host "Press Ctrl+C to stop."
$env:HOST = "127.0.0.1"
$env:PORT = "8787"
& $py bridge_app.py