$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

if (-not (Test-Path ".venv")) {
    Write-Host "Creating Python virtual environment..."
    python -m venv .venv
}

$Python = Join-Path $Root ".venv\Scripts\python.exe"
$Pip = Join-Path $Root ".venv\Scripts\pip.exe"

Write-Host "Installing Python dependencies..."
& $Pip install -q -r requirements.txt

Write-Host "Installing and building frontend..."
Push-Location (Join-Path $Root "frontend")
try {
    npm install --silent
    npm run build
} finally {
    Pop-Location
}

$Port = & $Python -c "from backend.common.config import load_config; print(load_config()['api']['port'])"
$ReleaseUrl = & $Python -c "from backend.common.config import load_config; print(load_config()['mobile']['cloudflared_release_url'])"
$TunnelEnvName = & $Python -c "from backend.common.config import load_config; print(load_config()['mobile']['tunnel_url_env'])"

$Cloudflared = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
$LocalCloudflared = Join-Path $Root ".venv\Scripts\cloudflared.exe"
if (-not $Cloudflared -and (Test-Path $LocalCloudflared)) {
    $Cloudflared = $LocalCloudflared
}

if (-not $Cloudflared) {
    $Answer = Read-Host "cloudflared is not installed. Download from official GitHub releases ($ReleaseUrl)? [Y/n]"
    if ($Answer -eq "" -or $Answer -match "^[Yy]") {
        Write-Host "Downloading cloudflared..."
        Invoke-WebRequest -Uri $ReleaseUrl -OutFile $LocalCloudflared
        $Cloudflared = $LocalCloudflared
    } else {
        Write-Host "Skipping cloudflared. Starting in LAN mode."
    }
}

$TunnelProc = $null
$TunnelLog = Join-Path $env:TEMP "worker_safety_cloudflared.log"
if ($Cloudflared) {
    if (Test-Path $TunnelLog) { Remove-Item $TunnelLog -Force }
    Write-Host "Starting Cloudflare quick tunnel..."
    $TunnelProc = Start-Process -FilePath $Cloudflared -ArgumentList "tunnel", "--protocol", "http2", "--url", "http://127.0.0.1:$Port", "--logfile", $TunnelLog -NoNewWindow -PassThru
    $Deadline = (Get-Date).AddSeconds(15)
    $TunnelUrl = ""
    while ((Get-Date) -lt $Deadline) {
        if (Test-Path $TunnelLog) {
            $Content = Get-Content $TunnelLog -Raw -ErrorAction SilentlyContinue
            if ($Content -match "(https://[a-zA-Z0-9-]+\.trycloudflare\.com)") {
                $TunnelUrl = $Matches[1]
                break
            }
        }
        Start-Sleep -Milliseconds 500
    }
    if ($TunnelUrl) {
        Write-Host "Cloudflare Tunnel URL: $TunnelUrl"
        [Environment]::SetEnvironmentVariable($TunnelEnvName, $TunnelUrl, "Process")
    } else {
        Write-Host "Cloudflare Tunnel did not return a URL within 15s; continuing in LAN mode."
    }
}

$SupervisorKey = & $Python -c "import secrets; print(secrets.token_urlsafe(24))"
[Environment]::SetEnvironmentVariable("WORKER_SAFETY_SUPERVISOR_KEY", $SupervisorKey, "Process")

$OpenUrl = "http://localhost:${Port}/?key=${SupervisorKey}"
Write-Host "Opening supervisor dashboard: $OpenUrl"
Start-Job -ScriptBlock {
    param($Url)
    Start-Sleep -Seconds 2
    Start-Process $Url
} -ArgumentList $OpenUrl | Out-Null

try {
    & $Python -m uvicorn backend.main:app --host 0.0.0.0 --port $Port
} finally {
    if ($TunnelProc -and -not $TunnelProc.HasExited) {
        Stop-Process -Id $TunnelProc.Id -Force -ErrorAction SilentlyContinue
    }
}
