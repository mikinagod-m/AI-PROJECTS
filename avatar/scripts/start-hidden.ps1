# Starts Miracle desk (Vite on http://127.0.0.1:5173) with no visible console.
# Webhooks use Railway when TV_BRIDGE_URL is set in .env — no local tv:bridge needed.

$ErrorActionPreference = "Stop"
$avatarRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $avatarRoot

$runtime = Join-Path $avatarRoot ".runtime"
if (-not (Test-Path $runtime)) {
    New-Item -ItemType Directory -Path $runtime | Out-Null
}

$pidFile = Join-Path $runtime "miracle.pid"
$outLog  = Join-Path $runtime "miracle.out.log"
$errLog  = Join-Path $runtime "miracle.err.log"

function Test-MiracleListening {
    try {
        $c = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
        return [bool]$c
    } catch {
        return $false
    }
}

function Test-MiracleHealthy {
    try {
        $response = Invoke-WebRequest -Uri "http://127.0.0.1:5173/api/health" -UseBasicParsing -TimeoutSec 12
        if ($response.StatusCode -ne 200) { return $false }
        $payload = $response.Content | ConvertFrom-Json
        return $payload.ok -eq $true
    } catch {
        return $false
    }
}

if (Test-Path $pidFile) {
    $existingPid = [int](Get-Content $pidFile -ErrorAction SilentlyContinue)
    if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue) -and (Test-MiracleHealthy)) {
        Write-Host "Miracle is already running (host PID $existingPid). Open http://127.0.0.1:5173"
        exit 0
    }
    if (Test-MiracleListening -and -not (Test-MiracleHealthy)) {
        Write-Host "Port 5173 is in use but Miracle API is not healthy — stopping stale listener."
        try {
            $conns = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
            foreach ($c in $conns) {
                if ($c.OwningProcess) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }
            }
        } catch { }
    } elseif (Test-MiracleListening) {
        Write-Host "Port 5173 is in use by another app. Stop it first (Stop Miracle Desk.vbs)."
        exit 1
    }
    Remove-Item $pidFile -ErrorAction SilentlyContinue
}

$runner = Join-Path $avatarRoot "scripts\run-vite-background.ps1"
$proc = Start-Process -FilePath "powershell.exe" `
    -ArgumentList @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $runner) `
    -WorkingDirectory $avatarRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog `
    -PassThru

$proc.Id | Out-File -FilePath $pidFile -Encoding ascii

$ready = $false
foreach ($wait in 1..15) {
    Start-Sleep -Seconds 1
    if (Test-MiracleHealthy) { $ready = $true; break }
}
if ($ready) {
    Write-Host "Miracle started in the background (PID $($proc.Id)). Open http://127.0.0.1:5173"
    Write-Host "Logs: $outLog"
} else {
    Write-Host "Miracle did not pass /api/health on http://127.0.0.1:5173 — check $errLog"
    Write-Host "Try: corepack pnpm stop:desk then Start Miracle Desk again."
    exit 1
}