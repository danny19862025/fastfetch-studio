#!/usr/bin/env pwsh
# Fastfetch Studio — Windows Start Menu & Dependency Installer

param(
    [switch]$InstallDeps,
    [switch]$DesktopShortcut,
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$StartShortcut = Join-Path $StartMenuDir "Fastfetch Studio.lnk"
$DesktopLink = Join-Path ([Environment]::GetFolderPath("Desktop")) "Fastfetch Studio.lnk"

if ($Uninstall) {
    foreach ($lnk in @($StartShortcut, $DesktopLink)) {
        if (Test-Path $lnk) {
            Remove-Item -Force $lnk
            Write-Host "Removed shortcut: $lnk" -ForegroundColor Yellow
        }
    }
    Write-Host "Fastfetch Studio shortcuts uninstalled." -ForegroundColor Green
    exit 0
}

function Find-RealPythonW {
    $localPyRoot = Join-Path $env:LOCALAPPDATA "Programs\Python"
    if (Test-Path $localPyRoot) {
        $dirs = Get-ChildItem -Path $localPyRoot -Directory -Filter "Python3*" -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending
        foreach ($d in $dirs) {
            $py = Join-Path $d.FullName "python.exe"
            $pyw = Join-Path $d.FullName "pythonw.exe"
            if ((Test-Path $py) -and (Test-Path $pyw)) {
                & $py -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" 2>$null
                if ($LASTEXITCODE -eq 0) {
                    return $pyw
                }
            }
        }
    }

    $cmd = Get-Command "pythonw" -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source -notlike "*\Microsoft\WindowsApps\*") {
        return $cmd.Source
    }
    return $null
}

function Test-HasPython310 {
    if (Find-RealPythonW) { return $true }
    if (Get-Command "py" -ErrorAction SilentlyContinue) {
        & py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" 2>$null
        if ($LASTEXITCODE -eq 0) { return $true }
    }
    return $false
}

$missing = @()
if (-not (Get-Command "fastfetch" -ErrorAction SilentlyContinue)) {
    $missing += @{ Name = "Fastfetch"; WingetId = "Fastfetch-cli.Fastfetch" }
}
if (-not (Get-Command "git" -ErrorAction SilentlyContinue)) {
    $missing += @{ Name = "Git"; WingetId = "Git.Git" }
}
if (-not (Test-HasPython310)) {
    $missing += @{ Name = "Python 3.12"; WingetId = "Python.Python.3.12" }
}

if ($missing.Count -gt 0) {
    $names = ($missing | ForEach-Object { $_.Name }) -join ", "
    Write-Host "Missing recommended prerequisites: $names" -ForegroundColor Yellow

    if ($InstallDeps) {
        if (-not (Get-Command "winget" -ErrorAction SilentlyContinue)) {
            Write-Host "winget is not available. Please install $names manually." -ForegroundColor Red
            exit 1
        }
        foreach ($dep in $missing) {
            Write-Host "Installing $($dep.Name) via winget..." -ForegroundColor Cyan
            & winget install --id $dep.WingetId -e --accept-package-agreements --accept-source-agreements
        }
    } else {
        Write-Host "Tip: Run with -InstallDeps to install automatically via Winget:" -ForegroundColor DarkGray
        Write-Host "  .\install-windows.ps1 -InstallDeps" -ForegroundColor Cyan
    }
}

$IconPath = Join-Path $Dir "assets\icon.ico"
$AppScript = Join-Path $Dir "desktop_app.py"
$LaunchBat = Join-Path $Dir "launch.bat"
$PyW = Find-RealPythonW

$WshShell = New-Object -ComObject WScript.Shell

function New-StudioShortcut([string]$Path) {
    $shortcut = $WshShell.CreateShortcut($Path)
    if ($PyW) {
        $shortcut.TargetPath = $PyW
        $shortcut.Arguments = "`"$AppScript`""
    } else {
        $shortcut.TargetPath = $LaunchBat
        $shortcut.WindowStyle = 7
    }
    $shortcut.WorkingDirectory = $Dir
    $shortcut.Description = "One-click Fastfetch config previewer and switcher"
    if (Test-Path $IconPath) {
        $shortcut.IconLocation = "$IconPath,0"
    }
    $shortcut.Save()
}

if (-not (Test-Path $StartMenuDir)) {
    New-Item -ItemType Directory -Path $StartMenuDir -Force | Out-Null
}
New-StudioShortcut -Path $StartShortcut
Write-Host "Installed Start Menu shortcut: $StartShortcut" -ForegroundColor Green

if ($DesktopShortcut) {
    New-StudioShortcut -Path $DesktopLink
    Write-Host "Installed Desktop shortcut: $DesktopLink" -ForegroundColor Green
}

Write-Host ""
Write-Host "You can now launch 'Fastfetch Studio' directly from the Windows Start Menu!" -ForegroundColor Cyan
