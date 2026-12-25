@echo off
setlocal
cd /d "%~dp0"
echo FinGuard institution demo. Use fictional cases only.
echo First run downloads Python packages into a separate local environment.
if exist ".venv-review\Scripts\python.exe" goto check
where py >nul 2>nul
if errorlevel 1 goto python
py -3 -m venv .venv-review
if errorlevel 1 goto failed
goto check
:python
python -m venv .venv-review
if errorlevel 1 goto failed
:check
".venv-review\Scripts\python.exe" -c "from institution.api import create_app; import uvicorn" >nul 2>nul
if not errorlevel 1 goto run
".venv-review\Scripts\python.exe" -m pip install -r institution\requirements.txt
if errorlevel 1 goto failed
:run
".venv-review\Scripts\python.exe" -m institution demo
if errorlevel 1 goto failed
exit /b 0
:failed
echo Could not start the demo. Check Python 3.12, the network for first setup, and port 8090.
pause
exit /b 1
