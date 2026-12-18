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

if (Test-Path $pidFile) {
    $existingPid = [int](Get-Content $pidFile -ErrorAction SilentlyContinue)
    if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
        Write-Host "Miracle is already running (host PID $existingPid). Open http://127.0.0.1:5173"
        exit 0
    }
    if (Test-MiracleListening) {
        Write-Host "Port 5173 is in use. Stop Miracle first (Stop Miracle Desk.vbs) or close the other dev server."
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

Start-Sleep -Seconds 2
if (Test-MiracleListening) {
    Write-Host "Miracle started in the background (PID $($proc.Id)). Open http://127.0.0.1:5173"
    Write-Host "Logs: $outLog"
} else {
    Write-Host "Miracle may still be starting. Check $errLog if http://127.0.0.1:5173 does not load."
}