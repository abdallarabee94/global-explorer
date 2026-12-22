@echo off
cd /d "%~dp0"
set HOST=0.0.0.0
node --disable-warning=ExperimentalWarning dist\server.mjs
pause
