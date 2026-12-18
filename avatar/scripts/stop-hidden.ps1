# Stops Miracle started by start-hidden.ps1 (or anything listening on 5173).

$avatarRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$pidFile = Join-Path $avatarRoot ".runtime\miracle.pid"

function Stop-ListenerOn5173 {
    try {
        $conns = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
        foreach ($c in $conns) {
            $owning = $c.OwningProcess
            if ($owning) {
                Stop-Process -Id $owning -Force -ErrorAction SilentlyContinue
                Write-Host "Stopped process on port 5173 (PID $owning)."
            }
        }
    } catch {
        # Older Windows without Get-NetTCPConnection admin rights — skip
    }
}

$stopped = $false
if (Test-Path $pidFile) {
    $targetPid = [int](Get-Content $pidFile -ErrorAction SilentlyContinue)
    if ($targetPid -and (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {
        try {
            Stop-Process -Id $targetPid -Force -ErrorAction Stop
            Write-Host "Stopped Miracle host (PID $targetPid)."
            $stopped = $true
        } catch {
            Write-Host "Could not stop PID $targetPid : $($_.Exception.Message)"
        }
    }
    Remove-Item $pidFile -ErrorAction SilentlyContinue
}

Stop-ListenerOn5173

if (-not $stopped) {
    Write-Host "Miracle desk stopped (or was not running)."
}