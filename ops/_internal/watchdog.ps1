$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$cf = Join-Path $env:USERPROFILE 'cloudflared.exe'
$logDir = Join-Path $env:TEMP 'interview-tunnels'
$txt = Join-Path ([Environment]::GetFolderPath('Desktop')) '隧道网址.txt'
$wlog = Join-Path $logDir 'watchdog.log'
$stateFile = Join-Path $logDir 'watchdog-state.json'

New-Item -ItemType Directory -Path $logDir -Force | Out-Null

function Log($msg) {
    "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg" | Out-File -Append -Encoding utf8 $wlog
}

function Probe($base) {
    if (-not $base) { return 0 }
    try { return [int](Invoke-WebRequest -Uri "$base/api/health" -UseBasicParsing -TimeoutSec 10).StatusCode } catch { return 0 }
}

function Get-UrlFromLog($log) {
    if (-not (Test-Path $log)) { return $null }
    $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
    if ($m) { return $m.Matches[0].Value }
    return $null
}

function Get-UrlsFromTxt {
    if (-not (Test-Path $txt)) { return @() }
    return @([regex]::Matches((Get-Content -Raw -Encoding UTF8 $txt), 'https://[a-z0-9-]+\.trycloudflare\.com') | ForEach-Object { $_.Value } | Select-Object -First 2)
}

function Start-Tunnels {
    $webLog = Join-Path $logDir 'web.log'
    $adminLog = Join-Path $logDir 'admin.log'
    # 归档旧日志而不是删除，保留断连现场
    Get-ChildItem $logDir -Filter '*.log' -ErrorAction SilentlyContinue |
        Where-Object { $_.BaseName -in @('web', 'admin') } |
        ForEach-Object { Move-Item $_.FullName (Join-Path $logDir ("{0}-{1}.log" -f $_.BaseName, (Get-Date -Format 'yyyyMMdd-HHmmss'))) -Force }
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Seconds 2
    Start-Process -FilePath $cf -ArgumentList "tunnel --url http://localhost:80 --logfile `"$webLog`"" -WindowStyle Minimized
    Start-Process -FilePath $cf -ArgumentList "tunnel --url http://localhost:8080 --logfile `"$adminLog`"" -WindowStyle Minimized
    $webUrl = $null
    $adminUrl = $null
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline -and (-not $webUrl -or -not $adminUrl)) {
        Start-Sleep -Seconds 2
        if (-not $webUrl) { $webUrl = Get-UrlFromLog $webLog }
        if (-not $adminUrl) { $adminUrl = Get-UrlFromLog $adminLog }
    }
    $lines = @(
        "Interview-pre 外网网址  生成时间: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')（watchdog 自动恢复）",
        '',
        "用户端:  $(if ($webUrl) { $webUrl } else { "未获取到, 见 $webLog" })",
        "管理端:  $(if ($adminUrl) { $adminUrl } else { "未获取到, 见 $adminLog" })",
        '',
        '说明:',
        '- 电脑重启或重跑脚本后网址会变，以本文件最新内容为准',
        '- 任务栏里两个最小化的 cloudflared 窗口就是隧道，别关（关窗=网站下线）',
        '- 想停隧道: 先禁用 watchdog 计划任务（见 ops/README.md），再结束 cloudflared.exe',
        '- 页面打不开先跑 ops\status-check.bat'
    )
    $lines | Out-File -FilePath $txt -Encoding utf8
    return @{ web = $webUrl; admin = $adminUrl }
}

if (-not (Test-Path $cf)) {
    Log 'cloudflared.exe 不存在，跳过'
    exit 1
}

$state = @{ webFail = 0; adminFail = 0; lastRestart = $null; nextRestartAfter = $null }
if (Test-Path $stateFile) {
    try {
        $j = Get-Content $stateFile -Raw | ConvertFrom-Json
        if ($null -ne $j.webFail) { $state.webFail = [int]$j.webFail }
        if ($null -ne $j.adminFail) { $state.adminFail = [int]$j.adminFail }
        if ($null -ne $j.lastRestart) { $state.lastRestart = [string]$j.lastRestart }
        if ($null -ne $j.nextRestartAfter) { $state.nextRestartAfter = [string]$j.nextRestartAfter }
    } catch { Log "状态文件损坏，已重置: $($_.Exception.Message)" }
}

$localCode = Probe 'http://localhost'
if ($localCode -ne 200) {
    Log "本机栈 /api/health=$localCode（Docker 或容器没起），本周期不重启隧道"
    exit 0
}

$urls = Get-UrlsFromTxt
$web = if ($urls.Count -ge 1) { $urls[0] } else { $null }
$admin = if ($urls.Count -ge 2) { $urls[1] } else { $null }
$webCode = Probe $web
$adminCode = Probe $admin

if ($webCode -eq 200) { $state.webFail = 0 } else { $state.webFail++ }
if ($adminCode -eq 200) { $state.adminFail = 0 } else { $state.adminFail++ }

$procCount = @(Get-Process cloudflared -ErrorAction SilentlyContinue).Count
$cooldown = $false
if ($state.nextRestartAfter) {
    try { $cooldown = (Get-Date) -lt [datetime]$state.nextRestartAfter } catch { }
}

$needRestart = $false
$reason = ''
if ($cooldown) {
    # 冷却期内只记录，避免 Cloudflare 整体不可用时每 5 分钟反复重启
} elseif ($procCount -lt 2) {
    $needRestart = $true
    $reason = "cloudflared 进程数=$procCount"
} elseif ($state.webFail -ge 2 -or $state.adminFail -ge 2) {
    $needRestart = $true
    $reason = "公网连续探活失败 web=$($state.webFail) admin=$($state.adminFail)"
}

Log "探活 web=$webCode(连败$($state.webFail)) admin=$adminCode(连败$($state.adminFail)) 进程=$procCount 冷却=$cooldown"

if ($needRestart) {
    Log "触发自动恢复: $reason"
    $result = Start-Tunnels
    $state.webFail = 0
    $state.adminFail = 0
    $state.lastRestart = (Get-Date).ToString('s')
    $state.nextRestartAfter = (Get-Date).AddMinutes(15).ToString('s')
    Log "恢复完成 web=$($result.web) admin=$($result.admin)"
    try {
        $desp = "原因: $reason`n`n用户端: $($result.web)`n管理端: $($result.admin)`n`nwatchdog 已自动重启隧道并更新桌面 txt, 手机书签请更新。"
        & (Join-Path $PSScriptRoot 'send-push.ps1') -Title 'Interview-pre 隧道已自动恢复' -Desp $desp
    } catch { }
}

$state | ConvertTo-Json | Out-File -Encoding utf8 $stateFile