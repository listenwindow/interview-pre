$ErrorActionPreference = 'Stop'
$cf = Join-Path $env:USERPROFILE 'cloudflared.exe'
$logDir = Join-Path $env:TEMP 'interview-tunnels'
$txt = Join-Path ([Environment]::GetFolderPath('Desktop')) '隧道网址.txt'

if (-not (Test-Path $cf)) {
    Write-Host "找不到 $cf" -ForegroundColor Red
    Write-Host '先下载: curl -L -o ~/cloudflared.exe https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'
    exit 1
}

# 防重复：已有隧道在跑时不再起第二条，避免一份站点出现多组网址
if (Get-Process cloudflared -ErrorAction SilentlyContinue) {
    Write-Host '隧道已在运行，未重复启动。' -ForegroundColor Yellow
    Write-Host '想换新网址：先关掉任务栏里两个 cloudflared 窗口（或任务管理器结束 cloudflared.exe），再双击本脚本。'
    if (Test-Path $txt) { Invoke-Item $txt }
    exit 0
}

$stackOk = $true
try { Invoke-WebRequest -Uri 'http://localhost/api/health' -UseBasicParsing -TimeoutSec 3 | Out-Null } catch { $stackOk = $false }
if (-not $stackOk) {
    Write-Host '警告: localhost/api/health 不通，Docker Desktop 或生产容器可能没起；隧道照建，但容器起来前页面会 502。' -ForegroundColor Yellow
}

New-Item -ItemType Directory -Path $logDir -Force | Out-Null
# 归档旧日志而非删除：避免把上次旧网址当成本次结果，同时保留上次断连的现场
Get-ChildItem $logDir -Filter '*.log' -ErrorAction SilentlyContinue |
    Where-Object { $_.BaseName -in @('web', 'admin') } |
    ForEach-Object { Move-Item $_.FullName (Join-Path $logDir ("{0}-{1}.log" -f $_.BaseName, (Get-Date -Format 'yyyyMMdd-HHmmss'))) -Force }
$webLog = Join-Path $logDir 'web.log'
$adminLog = Join-Path $logDir 'admin.log'

Start-Process -FilePath $cf -ArgumentList "tunnel --url http://localhost:80 --protocol http2 --logfile `"$webLog`"" -WindowStyle Minimized
Start-Process -FilePath $cf -ArgumentList "tunnel --url http://localhost:8080 --protocol http2 --logfile `"$adminLog`"" -WindowStyle Minimized

function Get-TunnelUrl($log) {
    if (-not (Test-Path $log)) { return $null }
    $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
    if ($m) { return $m.Matches[0].Value }
    return $null
}

$webUrl = $null
$adminUrl = $null
$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline -and (-not $webUrl -or -not $adminUrl)) {
    Start-Sleep -Seconds 2
    if (-not $webUrl) { $webUrl = Get-TunnelUrl $webLog }
    if (-not $adminUrl) { $adminUrl = Get-TunnelUrl $adminLog }
}

$lines = @(
    "Interview-pre 外网网址  生成时间: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
    '',
    "用户端:  $(if ($webUrl) { $webUrl } else { "未获取到, 见 $webLog" })",
    "管理端:  $(if ($adminUrl) { $adminUrl } else { "未获取到, 见 $adminLog" })",
    '',
    '说明:',
    '- 电脑重启或重跑脚本后网址会变，以本文件最新内容为准',
    '- 任务栏里两个最小化的 cloudflared 窗口就是隧道，别关（关窗=网站下线）',
    '- 想停隧道: 任务管理器结束 cloudflared.exe，或直接重启电脑',
    '- 页面打不开先确认: Docker Desktop 在运行，docker ps 里四个 interview-pre-* 容器 Up',
    "- 跑脚本时生产栈健康检查: $(if ($stackOk) { '正常' } else { '不通, 请检查 Docker' })"
)
$lines | Out-File -FilePath $txt -Encoding utf8
Invoke-Item $txt

# 推微信（未配置 push.key 时静默跳过；推送失败不影响隧道）
try {
    $desp = "时间: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')`n`n用户端: $(if ($webUrl) { $webUrl } else { '未获取到' })`n管理端: $(if ($adminUrl) { $adminUrl } else { '未获取到' })`n`n桌面「隧道网址.txt」已同步, 手机书签请更新为新网址。"
    & (Join-Path $PSScriptRoot 'send-push.ps1') -Title 'Interview-pre 隧道网址已更新' -Desp $desp
} catch { }

Write-Host "用户端:  $webUrl"
Write-Host "管理端:  $adminUrl"
Write-Host "已写入并打开: $txt" -ForegroundColor Green
if (-not $webUrl -or -not $adminUrl) {
    Write-Host '警告: 60 秒内有网址未获取到，请检查对应最小化窗口或日志文件。' -ForegroundColor Yellow
    exit 1
}