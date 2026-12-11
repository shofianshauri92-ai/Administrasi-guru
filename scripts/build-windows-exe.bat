@echo off
setlocal
cd /d "%~dp0.."

echo ========================================================
echo  Build Sistem Administrasi Guru - Windows PC (.EXE)
echo ========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [GAGAL] Node.js belum terinstal. Unduh Node.js LTS versi 22 di https://nodejs.org
  pause
  exit /b 1
)

echo [1/4] Menginstal dependensi aplikasi...
call npm install
if errorlevel 1 (
  echo [GAGAL] npm install gagal.
  pause
  exit /b 1
)

echo [2/4] Menginstal Electron dan Electron Builder...
call npm install -D electron electron-builder
if errorlevel 1 (
  echo [GAGAL] Gagal menginstal Electron.
  pause
  exit /b 1
)

echo [3/4] Membangun aset offline...
call npm run build
if errorlevel 1 (
  echo [GAGAL] npm run build gagal.
  pause
  exit /b 1
)

echo [4/4] Membuat file installer .exe dan versi portable...
call npx electron-builder --config electron-builder.json --win
if errorlevel 1 (
  echo [GAGAL] Proses electron-builder gagal.
  pause
  exit /b 1
)

echo.
echo [SELESAI] File .exe tersedia di folder: release\
pause
