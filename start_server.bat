@echo off
echo ================================
echo   DOM Sync Server Launcher
echo ================================
echo.

cd /d "%~dp0server"

echo Checking Python...
python --version
if errorlevel 1 (
    echo Error: Python is not installed or not in PATH
    pause
    exit /b 1
)

echo.
echo Installing dependencies...
pip install -r requirements.txt

echo.
echo Starting FastAPI WebSocket Server...
echo Server will run at: http://localhost:8000
echo.
echo Press Ctrl+C to stop the server
echo.

python main.py

pause
