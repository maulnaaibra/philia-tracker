@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [Philia Bridge] Node.js tidak ditemukan. Pasang Node.js 18+ terlebih dahulu.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [Philia Bridge] Menginstal dependensi...
  call npm install
  if errorlevel 1 (
    echo [Philia Bridge] Gagal menjalankan npm install.
    pause
    exit /b 1
  )
)

if not exist ".env" (
  copy /Y ".env.example" ".env" >nul
  echo [Philia Bridge] File .env baru dibuat dari .env.example.
  echo Silakan buka file .env dan isi DISCORD_CLIENT_ID dengan Application ID milikmu,
  echo lalu jalankan ulang start-bridge.bat.
  pause
  exit /b 0
)

echo [Philia Bridge] Menjalankan Philia Reader Discord RPC Bridge...
node index.js
if errorlevel 1 (
  echo.
  echo [Philia Bridge] Bridge berhenti dengan error. Periksa DISCORD_CLIENT_ID di .env.
  pause
)
