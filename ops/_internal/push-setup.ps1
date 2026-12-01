$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$keyFile = Join-Path (Split-Path $PSScriptRoot -Parent) 'push.key'

Write-Host '=== 配置微信推送（Server酱） ==='
Write-Host '1. 手机微信扫码登录  https://sct.ftqq.com'
Write-Host '2. 登录后首页显示 SendKey（形如 SCT123456Txxxxx）'
Write-Host '3. 复制 SendKey，粘贴到下面回车'
Write-Host ''
$key = Read-Host '粘贴 SendKey（直接回车=取消）'
$key = $key -replace '\s', ''
if (-not $key) { Write-Host '已取消'; exit 0 }
if ($key -notmatch '^SCT[A-Za-z0-9]+$') {
    Write-Host '格式不对: SendKey 以 SCT 开头, 只含字母数字' -ForegroundColor Red
    exit 1
}
$key | Out-File -FilePath $keyFile -Encoding ascii -NoNewline
Write-Host "已保存: $keyFile" -ForegroundColor Green

$txt = Join-Path ([Environment]::GetFolderPath('Desktop')) '隧道网址.txt'
$web = '（未获取）'
$admin = '（未获取）'
if (Test-Path $txt) {
    $u = @([regex]::Matches((Get-Content -Raw -Encoding UTF8 $txt), 'https://[a-z0-9-]+\.trycloudflare\.com') | ForEach-Object { $_.Value })
    if ($u.Count -ge 1) { $web = $u[0] }
    if ($u.Count -ge 2) { $admin = $u[1] }
}

Write-Host ''
Write-Host '发一条测试消息...'
$desp = "收到这条说明微信推送配置成功。`n`n用户端: $web`n管理端: $admin`n`n以后隧道重启/自动恢复, 新网址会直接推到这里。"
& (Join-Path $PSScriptRoot 'send-push.ps1') -Title 'Interview-pre 推送测试' -Desp $desp

$pushLog = Join-Path $env:TEMP 'interview-tunnels\push.log'
if (Test-Path $pushLog) {
    Write-Host ''
    Write-Host '--- push.log 最后一行 ---'
    Get-Content -Tail 1 $pushLog
}
Write-Host ''
Write-Host '看手机微信「服务通知」有没有收到测试消息；没收到就把上面日志里的报错贴给助手。'