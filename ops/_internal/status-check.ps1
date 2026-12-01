$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$txt = Join-Path ([Environment]::GetFolderPath('Desktop')) '隧道网址.txt'

function Probe($base) {
    if (-not $base) { return 0 }
    try { return [int](Invoke-WebRequest -Uri "$base/api/health" -UseBasicParsing -TimeoutSec 10).StatusCode } catch { return 0 }
}

$urls = @()
if (Test-Path $txt) {
    $urls = @([regex]::Matches((Get-Content -Raw -Encoding UTF8 $txt), 'https://[a-z0-9-]+\.trycloudflare\.com') | ForEach-Object { $_.Value } | Select-Object -First 2)
}
$web = if ($urls.Count -ge 1) { $urls[0] } else { $null }
$admin = if ($urls.Count -ge 2) { $urls[1] } else { $null }

$procCount = @(Get-Process cloudflared -ErrorAction SilentlyContinue).Count
$localCode = Probe 'http://localhost'
$webCode = Probe $web
$adminCode = Probe $admin

Write-Host ''
Write-Host '=== 外网访问体检 ===' -ForegroundColor Cyan
if (Test-Path $txt) {
    Write-Host ("网址文件        : 有, 生成于 " + (Get-Item $txt).LastWriteTime.ToString('MM-dd HH:mm'))
} else {
    Write-Host '网址文件        : 没有, 先双击 start-tunnels.bat'
}
Write-Host ("cloudflared 进程 : $procCount (正常=2)")
Write-Host ("本机栈 health    : $localCode")
Write-Host ("用户端 health    : $webCode   $web")
Write-Host ("管理端 health    : $adminCode   $admin")
Write-Host ''

if ($localCode -ne 200) {
    Write-Host '结论: Docker 或容器没起（不是隧道问题）。' -ForegroundColor Yellow
    Write-Host '处置: 开 Docker Desktop 等鲸鱼停转; 项目根目录跑 docker compose -f docker-compose.prod.yml up -d'
} elseif ($webCode -ne 200 -or $adminCode -ne 200) {
    Write-Host '结论: 隧道断了（本机后端正常，是 Cloudflare 这条线的问题）。' -ForegroundColor Yellow
    Write-Host '处置: 重开隧道会换新网址（watchdog 也会在几分钟内自动处理）。'
    $ans = Read-Host '现在立即强制重开? 输 y 回车, 其他键退出'
    if ($ans -eq 'y' -or $ans -eq 'Y') {
        & (Join-Path (Split-Path $PSScriptRoot -Parent) 'restart-tunnels.bat')
    }
} else {
    Write-Host '结论: 环境正常。若浏览器仍报错 = 缓存或旧网址:' -ForegroundColor Green
    Write-Host '强刷(Ctrl+F5 / 手机关页重开), 或用上面 txt 里的最新网址'
}