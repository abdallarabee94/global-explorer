@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 22 LTS or newer from nodejs.org, then run this file again. & pause & exit /b 1)
start "" cmd /c "timeout /t 3 >nul & start http://localhost:8080"
node --disable-warning=ExperimentalWarning dist\server.mjs
pause
