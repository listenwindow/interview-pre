@echo off
chcp 65001 >nul
cd /d "%~dp0.."
powershell -NoProfile -Command "Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force"
timeout /t 2 /nobreak >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0_internal\start-tunnels.ps1"
echo.
pause