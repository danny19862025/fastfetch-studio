#!/usr/bin/env pwsh
# Fastfetch Studio — Windows PowerShell Launcher

$ErrorActionPreference = "Stop"
$Dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppScript = Join-Path $Dir "desktop_app.py"

function Find-Python3 {
    $candidates = @()

    if (Get-Command "py" -ErrorAction SilentlyContinue) {
        $candidates += ,@("py", @("-3"))
    }
    foreach ($name in @("python", "python3")) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd -and $cmd.Source -notlike "*\Microsoft\WindowsApps\*") {
            $candidates += ,@($cmd.Source, @())
        }
    }

    $localPyRoot = Join-Path $env:LOCALAPPDATA "Programs\Python"
    if (Test-Path $localPyRoot) {
        Get-ChildItem -Path $localPyRoot -Directory -Filter "Python3*" -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending |
            ForEach-Object {
                $exe = Join-Path $_.FullName "python.exe"
                if (Test-Path $exe) {
                    $candidates += ,@($exe, @())
                }
            }
    }

    foreach ($entry in $candidates) {
        $exe = $entry[0]
        $prefix = $entry[1]
        try {
            & $exe @prefix -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" 2>$null
            if ($LASTEXITCODE -eq 0) {
                return $entry
            }
        } catch {
            continue
        }
    }
    return $null
}

$py = Find-Python3
if (-not $py) {
    Write-Host "Fastfetch Studio requires Python 3.10 or newer." -ForegroundColor Red
    Write-Host ""
    Write-Host "Install Python, Fastfetch, and Git in one step with Winget:" -ForegroundColor Yellow
    Write-Host "  winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12" -ForegroundColor Cyan
    exit 1
}

$pyExe = $py[0]
$pyPrefix = $py[1]
& $pyExe @pyPrefix $AppScript @args
exit $LASTEXITCODE
