@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0_internal\push-setup.ps1"
echo.
pause