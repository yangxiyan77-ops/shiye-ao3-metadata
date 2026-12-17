@echo off
setlocal
chcp 65001 >nul
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
set "PYTHONDONTWRITEBYTECODE=1"
cd /d "%~dp0"
if not exist "%~dp0src\ao3meta\menu.py" goto :no_source
set "PYTHONPATH=%~dp0src"
set "PY=%~dp0.venv\Scripts\python.exe"
if not exist "%PY%" goto :no_venv
"%PY%" -c "import sys, ao3meta, bs4, defusedxml, protego; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>&1
if errorlevel 1 goto :no_deps
"%PY%" -m ao3meta.menu %*
set "CODE=%ERRORLEVEL%"
endlocal & exit /b %CODE%
:no_source
echo [ERROR] Source files not found next to launcher: src\ao3meta\menu.py
echo Extract the complete source package and try again.
endlocal & exit /b 1
:no_venv
echo [ERROR] Local virtual environment not found: .venv\Scripts\python.exe
echo Prepare the local .venv with dependencies offline first. This launcher will not install anything.
endlocal & exit /b 1
:no_deps
echo [ERROR] Local .venv is missing runtime dependencies or Python 3.11+.
echo Required offline: beautifulsoup4, defusedxml, protego. This launcher will not install anything.
endlocal & exit /b 1
