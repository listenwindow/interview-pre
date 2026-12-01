@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0_internal\start-tunnels.ps1"
echo.
pause