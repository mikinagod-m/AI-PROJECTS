# Local Miracle only (webhook desk on Railway — set TV_BRIDGE_URL in .env).
$ErrorActionPreference = "Stop"
$avatarRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $avatarRoot
Write-Host "Miracle desk UI — webhook should be on Railway (TV_BRIDGE_URL in .env)."
Write-Host "Open http://127.0.0.1:5173 after Vite starts."
Write-Host ""
corepack pnpm dev