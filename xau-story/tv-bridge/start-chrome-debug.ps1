# Launch Chrome with remote debugging for tv-bridge CDP reads.
# Close all Chrome windows first, then run this script.

$port = if ($env:CDP_PORT) { $env:CDP_PORT } else { "9222" }
$userData = "$env:LOCALAPPDATA\Chrome-TV-Debug"

$chromePaths = @(
    "${env:ProgramFiles}\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)

$chrome = $chromePaths | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) {
    Write-Error "Google Chrome not found. Install Chrome or set path manually."
    exit 1
}

New-Item -ItemType Directory -Force -Path $userData | Out-Null

Write-Host "Starting Chrome with CDP on port $port"
Write-Host "Profile: $userData"
Write-Host ""
Write-Host "Next steps:"
Write-Host "  1. Log into TradingView"
Write-Host "  2. Connect Tradovate broker"
Write-Host "  3. Open COMEX:MGC1! 3m chart with your -mgc scripts"
Write-Host "  4. Reload MCP in Cursor (xau-tv-bridge)"
Write-Host ""

Start-Process -FilePath $chrome -ArgumentList @(
    "--remote-debugging-port=$port",
    "--user-data-dir=`"$userData`"",
    "https://www.tradingview.com/chart/"
)
