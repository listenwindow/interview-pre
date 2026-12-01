$ErrorActionPreference = 'Stop'
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent)

Write-Host '=== Interview-pre 生产栈一键更新 ==='
Write-Host '原理: 重做镜像+换容器; 隧道与网址不变, 数据卷不变, 不碰 down -v'
Write-Host ''

docker ps *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Docker 没在运行: 先启动 Docker Desktop 等鲸鱼图标停转, 再双击本脚本。' -ForegroundColor Red
    exit 1
}

$options = @{
    '1' = @('web')
    '2' = @('admin')
    '3' = @('web', 'admin')
    '4' = @('api')
    '5' = @('web', 'admin', 'api')
}
do {
    $choice = Read-Host '更新哪部分? 1=用户端 2=管理端 3=两前端 4=后端(含自动迁移) 5=全部 6=仅刷新.env  [直接回车=5]'
    if ($choice -eq '') { $choice = '5' }
} while (-not $options.ContainsKey($choice) -and $choice -ne '6')

if ($choice -eq '6') {
    $composeArgs = @('compose', '-f', 'docker-compose.prod.yml', 'up', '-d', '--force-recreate', 'api')
} else {
    $composeArgs = @('compose', '-f', 'docker-compose.prod.yml', 'up', '-d', '--build') + $options[$choice]
}
Write-Host ''
Write-Host "执行: docker $($composeArgs -join ' ')"
Write-Host '构建期间旧容器继续服务; 若构建失败则不换容器, 网站不受影响。'
Write-Host ''
& docker @composeArgs
if ($LASTEXITCODE -ne 0) {
    Write-Host '更新失败: 旧容器仍在跑, 网站不受影响。把上面报错贴给助手排查。' -ForegroundColor Red
    exit 1
}

$healthOk = $false
for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 2
    try {
        $r = Invoke-WebRequest -Uri 'http://localhost/api/health' -UseBasicParsing -TimeoutSec 3
        Write-Host "健康检查: $($r.Content)" -ForegroundColor Green
        $healthOk = $true
        break
    } catch { }
}
if (-not $healthOk) {
    Write-Host '健康检查 30 秒内未通过: 看下面 api 日志或贴给助手。' -ForegroundColor Yellow
}

if ($choice -in @('4', '5', '6')) {
    Write-Host ''
    Write-Host '--- api 最近 15 行日志(看 alembic 迁移与启动) ---'
    & docker compose -f docker-compose.prod.yml logs --tail=15 api
}

Write-Host ''
Write-Host '完成。打开隧道网址强制刷新(电脑 Ctrl+F5 / 手机关页重开)验收; 隧道与网址不变。' -ForegroundColor Green