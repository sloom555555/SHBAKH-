@echo off
cd /d "%~dp0"
node -e "require('./server/networkOptimizer').optimizeWindowsNetwork(false, '192.168.8.3', '192.168.8.1').then(r => { console.log(JSON.stringify(r, null, 2)); })"
exit /b

