@echo off
schtasks /Create /TN "InterviewPre-TunnelWatchdog" /SC MINUTE /MO 5 /TR "powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File %~dp0_internal\watchdog.ps1" /F
echo.
echo 已注册: InterviewPre-TunnelWatchdog, 每 5 分钟公网探活, 失联自动重启隧道。
echo 日志: %%TEMP%%\interview-tunnels\watchdog.log
echo 暂停: schtasks /Change /TN "InterviewPre-TunnelWatchdog" /DISABLE
echo 恢复: schtasks /Change /TN "InterviewPre-TunnelWatchdog" /ENABLE
echo 卸载: schtasks /Delete /TN "InterviewPre-TunnelWatchdog" /F
pause
