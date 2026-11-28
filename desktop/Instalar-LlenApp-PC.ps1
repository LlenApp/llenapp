param(
  [string]$AppUrl = "https://agua-erp.pages.dev"
)

$ErrorActionPreference = "Stop"
$AppDir = Join-Path $env:LOCALAPPDATA "LlenApp"
New-Item -ItemType Directory -Force -Path $AppDir | Out-Null

$IconSrc = Join-Path $PSScriptRoot "llenapp.ico"
$IconDst = Join-Path $AppDir "llenapp.ico"
if (Test-Path $IconSrc) {
  Copy-Item -Path $IconSrc -Destination $IconDst -Force
}

$BrowserCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
)
$Browser = $BrowserCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $Browser) {
  Write-Error "No se encontro Microsoft Edge ni Google Chrome en este equipo."
  exit 1
}

$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [Environment]::GetFolderPath("Desktop")
$StartMenuPath = Join-Path ([Environment]::GetFolderPath("Programs")) "LlenApp"
New-Item -ItemType Directory -Force -Path $StartMenuPath | Out-Null

foreach ($Target in @(
  @{ Path = (Join-Path $DesktopPath "LlenApp.lnk"); Args = "--app=$AppUrl" },
  @{ Path = (Join-Path $StartMenuPath "LlenApp.lnk"); Args = "--app=$AppUrl" },
  @{ Path = (Join-Path $StartMenuPath "LlenApp POS (Planta).lnk"); Args = "--app=$AppUrl/pos" }
)) {
  $Shortcut = $WshShell.CreateShortcut($Target.Path)
  $Shortcut.TargetPath = $Browser
  $Shortcut.Arguments = $Target.Args
  $Shortcut.WorkingDirectory = $AppDir
  if (Test-Path $IconDst) {
    $Shortcut.IconLocation = "$IconDst,0"
  }
  $Shortcut.Description = "LlenApp - ERP para plantas embotelladoras"
  $Shortcut.Save()
}

Write-Host "LlenApp instalado en tu Escritorio y Menu Inicio." -ForegroundColor Green
Start-Process -FilePath $Browser -ArgumentList "--app=$AppUrl"
