@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. Node.js 20 veya ustunu kurun.
  pause
  exit /b 1
)
set PORT=5173
set AEVUM_NO_AUTH=1
echo Little Box - http://localhost:5173/?test
echo Ayni agdaki cihazlarda sunucunun gosterdigi IP adresine /?test ekleyin.
node server.js
pause
