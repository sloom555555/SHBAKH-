@echo off
set ELECTRON_RUN_AS_NODE=
powershell -NoProfile -ExecutionPolicy Bypass -Command "$root = (Get-Location).Path; $exe = Join-Path $root 'release\SHBAKH-win32-x64\SHBAKH.exe'; $ico = Join-Path $root 'desktop\app.ico'; $ws = New-Object -ComObject WScript.Shell; $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'SHBAKH Network Manager.lnk'; $s = $ws.CreateShortcut($lnk); $s.TargetPath = $exe; $s.WorkingDirectory = (Split-Path $exe); if (Test-Path -LiteralPath $ico) { $s.IconLocation = $ico }; $s.Description = 'SHBAKH Router and Network Control'; $s.Save(); Write-Host 'Desktop shortcut created:' $lnk"
pause
