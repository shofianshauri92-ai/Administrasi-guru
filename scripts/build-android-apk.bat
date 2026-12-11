@echo off
setlocal
cd /d "%~dp0.."

set CI=true
set CAPACITOR_TELEMETRY=false

echo ========================================================
echo  Build Sistem Administrasi Guru - Android & Tablet (.APK)
echo ========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [GAGAL] Node.js belum terinstal. Unduh Node.js LTS versi 22 di https://nodejs.org
  pause
  exit /b 1
)

where java >nul 2>nul
if errorlevel 1 (
  echo [GAGAL] Java JDK 21 belum terinstal atau belum masuk PATH.
  pause
  exit /b 1
)

echo [1/5] Menginstal dependensi aplikasi...
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 (
  echo [GAGAL] npm install gagal.
  pause
  exit /b 1
)

echo [2/5] Menginstal Capacitor Android...
call npm install --legacy-peer-deps --no-audit --no-fund @capacitor/core@7.6.11 @capacitor/android@7.6.11
if errorlevel 1 (
  echo [GAGAL] Gagal menginstal Capacitor.
  pause
  exit /b 1
)
call npm install -D --legacy-peer-deps --no-audit --no-fund @capacitor/cli@7.6.11
if errorlevel 1 (
  echo [GAGAL] Gagal menginstal Capacitor CLI.
  pause
  exit /b 1
)

echo [3/5] Membangun aset offline...
call npm run build
if errorlevel 1 (
  echo [GAGAL] npm run build gagal.
  pause
  exit /b 1
)

echo [4/5] Menyiapkan proyek Android ^(HP ^& Tablet^)...
if not exist "android" (
  call npx cap add android
  if errorlevel 1 (
    echo [GAGAL] npx cap add android gagal.
    pause
    exit /b 1
  )
)
call node scripts/configure-android-project.mjs
call npx cap sync android
if errorlevel 1 (
  echo [GAGAL] npx cap sync android gagal.
  pause
  exit /b 1
)

echo [5/5] Mengompilasi file APK...
if not exist "release" mkdir release
pushd android
call gradlew.bat assembleDebug --no-daemon --stacktrace
if errorlevel 1 (
  popd
  echo [GAGAL] Kompilasi Gradle gagal. Pastikan Android SDK 35 sudah terpasang ^(ANDROID_HOME^).
  pause
  exit /b 1
)
popd
copy /Y "android\app\build\outputs\apk\debug\app-debug.apk" "release\Sistem-Administrasi-Guru-Android-Tablet.apk" >nul

echo.
echo [SELESAI] File APK tersedia di: release\Sistem-Administrasi-Guru-Android-Tablet.apk
pause
