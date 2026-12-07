@echo off
setlocal enabledelayedexpansion
set "DIR=%~dp0"
set "APP=%DIR%desktop_app.py"

rem If CLI arguments were passed (e.g. --server, --browser, --port), keep console attached
if not "%~1"=="" goto :run_console

rem Double-click / shortcut launch: prefer pythonw/pyw so no black console window stays open
where pyw >nul 2>nul
if %errorlevel%==0 (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
    if !errorlevel!==0 (
        start "" pyw -3 "%APP%"
        exit /b 0
    )
)

for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*") do (
    if exist "%%D\pythonw.exe" (
        "%%D\python.exe" -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
        if !errorlevel!==0 (
            start "" "%%D\pythonw.exe" "%APP%"
            exit /b 0
        )
    )
)

where pythonw >nul 2>nul
if %errorlevel%==0 (
    python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
    if !errorlevel!==0 (
        start "" pythonw "%APP%"
        exit /b 0
    )
)

:run_console
where py >nul 2>nul
if %errorlevel%==0 (
    py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
    if !errorlevel!==0 (
        py -3 "%APP%" %*
        exit /b !errorlevel!
    )
)

for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*") do (
    if exist "%%D\python.exe" (
        "%%D\python.exe" -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
        if !errorlevel!==0 (
            "%%D\python.exe" "%APP%" %*
            exit /b !errorlevel!
        )
    )
)

python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
if %errorlevel%==0 (
    python "%APP%" %*
    exit /b %errorlevel%
)

echo Fastfetch Studio requires Python 3.10 or newer.
echo.
echo Install dependencies with Winget:
echo   winget install Fastfetch-cli.Fastfetch Git.Git Python.Python.3.12
echo.
pause
exit /b 1
