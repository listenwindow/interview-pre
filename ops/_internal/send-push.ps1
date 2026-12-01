param(
    [Parameter(Mandatory = $true)][string]$Title,
    [string]$Desp = ''
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$logDir = Join-Path $env:TEMP 'interview-tunnels'
$pushLog = Join-Path $logDir 'push.log'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

function LogPush($msg) {
    "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg" | Out-File -Append -Encoding utf8 $pushLog
}

try {
    $keyFile = Join-Path (Split-Path $PSScriptRoot -Parent) 'push.key'
    if (-not (Test-Path $keyFile)) { LogPush '未配置 push.key，跳过推送'; exit 0 }
    $key = ((Get-Content -Raw $keyFile) -replace '\s', '')
    if (-not $key) { LogPush 'push.key 为空，跳过推送'; exit 0 }

    $body = "title=$([uri]::EscapeDataString($Title))&desp=$([uri]::EscapeDataString($Desp))"
    $bytes = [Text.Encoding]::UTF8.GetBytes($body)
    $r = Invoke-RestMethod -Uri "https://sctapi.ftqq.com/${key}.send" -Method Post `
        -ContentType 'application/x-www-form-urlencoded; charset=utf-8' -Body $bytes -TimeoutSec 15
    LogPush "推送成功 code=$($r.code) msg=$($r.message)"
} catch {
    LogPush "推送失败: $($_.Exception.Message)"
}
exit 0