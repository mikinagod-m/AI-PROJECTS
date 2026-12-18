# Expose local tv-bridge (8787) as HTTPS for TradingView webhooks.
$ErrorActionPreference = "Stop"
$BundledDir = Join-Path $env:LOCALAPPDATA "cloudflared"
$BundledExe = Join-Path $BundledDir "cloudflared.exe"
$DownloadUrl = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"

function Find-Cloudflared {
  $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  if (Test-Path $BundledExe) { return $BundledExe }
  $wingetRoot = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
  if (Test-Path $wingetRoot) {
    $hit = Get-ChildItem $wingetRoot -Recurse -Filter cloudflared.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($hit) { return $hit.FullName }
  }
  return $null
}

function Ensure-Cloudflared {
  $found = Find-Cloudflared
  if ($found) { return $found }
  Write-Host "Downloading cloudflared to $BundledExe (one-time)..."
  New-Item -ItemType Directory -Force -Path $BundledDir | Out-Null
  Invoke-WebRequest -Uri $DownloadUrl -OutFile $BundledExe -UseBasicParsing
  return $BundledExe
}

$cf = Ensure-Cloudflared
$proto = if ($env:CLOUDFLARED_PROTOCOL) { $env:CLOUDFLARED_PROTOCOL } else { "http2" }

Write-Host "Using: $cf"
Write-Host "Protocol: $proto (set CLOUDFLARED_PROTOCOL=quic if your network allows QUIC)"
Write-Host ""
Write-Host "Tunnel http://127.0.0.1:8787 -> HTTPS (keep corepack pnpm tv:bridge running)."
Write-Host "TradingView webhook:  <printed-https-url>/webhook"
Write-Host "If this keeps failing, run:  corepack pnpm tv:tunnel:lt"
Write-Host ""
& $cf tunnel --protocol $proto --url http://127.0.0.1:8787