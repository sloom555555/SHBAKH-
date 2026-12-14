@echo off
set ELECTRON_RUN_AS_NODE=
powershell -NoProfile -ExecutionPolicy Bypass -Command "$root = Split-Path -Parent $MyInvocation.MyCommand.Definition; if (-not $root) { $root = (Get-Location).Path }; $exe = Join-Path $root 'release\SHBAKH-win32-x64\SHBAKH.exe'; Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe)"
exit /b

