@echo off
cd /d "%~dp0"

rem If a dev server is already running, just open the game in the browser.
netstat -ano | findstr /R /C:":5173 .*LISTENING" >nul
if %errorlevel%==0 (
  echo Obby Fun is already running - opening http://localhost:5173/
  start "" http://localhost:5173/
  timeout /t 2 >nul
  exit /b
)

echo Starting Obby Fun...
npm run dev
pause
