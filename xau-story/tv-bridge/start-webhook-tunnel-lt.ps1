# Fallback tunnel via localtunnel (when cloudflared edge is blocked on your network).
$ErrorActionPreference = "Stop"
Write-Host "Tunnel http://127.0.0.1:8787 via localtunnel (needs Node/npx)."
Write-Host "Keep tv:bridge running. Use the printed https URL + /webhook in TradingView."
Write-Host ""
Set-Location (Split-Path -Parent $MyInvocation.MyCommand.Path)
npx --yes localtunnel --port 8787