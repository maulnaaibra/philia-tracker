@echo off
title Philia RWKV Service
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Venv belum ada. Jalankan setup di README.md dulu.
  pause
  exit /b 1
)
if not exist "model\RWKV_trained_on_5000_10000.pth" (
  echo Bobot belum ada, mengunduh...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0fetch_model.ps1"
)
".venv\Scripts\python.exe" server.py --port 42510
pause
