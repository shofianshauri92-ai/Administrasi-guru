@echo off
setlocal
cd /d "%~dp0.."

set CI=true
set CSC_IDENTITY_AUTO_DISCOVERY=false
set ELECTRON_BUILDER_ALLOW_UNRESOLVED_DEPENDENCIES=true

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
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 (
  echo [GAGAL] npm install gagal.
  pause
  exit /b 1
)

echo [2/4] Menginstal Electron dan Electron Builder...
call npm install -D --legacy-peer-deps --no-audit --no-fund electron electron-builder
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
if exist "release" rmdir /s /q "release"
call npx electron-builder --config electron-builder.json --win --publish never
if errorlevel 1 (
  echo.
  echo [INFO] Mencoba ulang tanpa signAndEditExecutable ^(tidak perlu Developer Mode^)...
  if exist "release" rmdir /s /q "release"
  call npx electron-builder --config electron-builder.json --win --publish never -c.win.signAndEditExecutable=false
  if errorlevel 1 (
    echo [GAGAL] Proses electron-builder gagal.
    pause
    exit /b 1
  )
)

echo.
echo [SELESAI] File .exe tersedia di folder: release\
pause
