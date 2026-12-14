$ErrorActionPreference = 'SilentlyContinue'
$ProjectDir = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectDir
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue

# 1. Prefer packaged standalone Windows EXE if built
$BuiltExe = Join-Path $ProjectDir "release\SHBAKH-win32-x64\SHBAKH.exe"
if (Test-Path $BuiltExe) {
    Start-Process -FilePath $BuiltExe -WorkingDirectory (Split-Path $BuiltExe)
    exit 0
}

# 2. Otherwise launch local Electron runtime
$ElectronExe = Join-Path $ProjectDir "node_modules\electron\dist\electron.exe"
if (Test-Path $ElectronExe) {
    Start-Process -FilePath $ElectronExe -ArgumentList "." -WorkingDirectory $ProjectDir
    exit 0
}
