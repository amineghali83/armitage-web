$ErrorActionPreference = "Stop"

$Root = $PSScriptRoot
$BackendDir = Join-Path $Root "backend"
$FrontendDir = Join-Path $Root "frontend"

Write-Host "Starting Armitage backend (port 8000) and frontend (port 3000)..." -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop both services.`n" -ForegroundColor DarkGray

$BackendEnv = Join-Path $BackendDir ".env"
$LogLevel = "error"
if (Test-Path $BackendEnv) {
    $verboseLine = Get-Content $BackendEnv | Where-Object { $_ -match '^BACKEND_VERBOSE\s*=\s*true' }
    if ($verboseLine) { $LogLevel = "info" }
}

$backend = Start-Job -ScriptBlock {
    param($dir, $level)
    "__PID__:$PID"
    Set-Location $dir
    uvicorn app.main:app --reload --port 8000 --log-level $level 2>&1
} -ArgumentList $BackendDir, $LogLevel

$frontend = Start-Job -ScriptBlock {
    param($dir)
    "__PID__:$PID"
    Set-Location $dir
    npm start 2>&1
} -ArgumentList $FrontendDir

$backendPid = $null
$frontendPid = $null

function Flush-JobOutput {
    param($job, $prefix, $color, [ref]$pidRef)
    Receive-Job -Job $job -ErrorAction SilentlyContinue | ForEach-Object {
        $line = "$_"
        if ($line -match '^__PID__:(\d+)$') {
            $pidRef.Value = [int]$matches[1]
        } else {
            Write-Host "$prefix $line" -ForegroundColor $color
        }
    }
}

try {
    while ($backend.State -eq "Running" -or $frontend.State -eq "Running") {
        Flush-JobOutput -job $backend -prefix "[backend] " -color Blue -pidRef ([ref]$backendPid)
        Flush-JobOutput -job $frontend -prefix "[frontend]" -color Green -pidRef ([ref]$frontendPid)
        Start-Sleep -Milliseconds 300
    }
}
finally {
    Write-Host "`nStopping backend and frontend..." -ForegroundColor Yellow

    foreach ($jobPid in @($backendPid, $frontendPid)) {
        if ($jobPid) {
            & taskkill.exe /PID $jobPid /T /F 2>$null | Out-Null
        }
    }

    Remove-Job -Job $backend, $frontend -Force -ErrorAction SilentlyContinue
    Write-Host "Stopped." -ForegroundColor Yellow
}
