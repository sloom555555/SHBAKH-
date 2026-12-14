@echo off
set ELECTRON_RUN_AS_NODE=
powershell -NoProfile -ExecutionPolicy Bypass -Command "$root = (Get-Location).Path; $exe = Join-Path $root 'release\SHBAKH-win32-x64\SHBAKH.exe'; if (Test-Path -LiteralPath $exe) { Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) } else { & Join-Path $root 'node_modules\electron\dist\electron.exe' $root }"
exit /b
