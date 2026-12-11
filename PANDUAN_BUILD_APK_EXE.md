# Panduan Aplikasi Offline & Build `.APK` (HP/Tablet Android) serta `.EXE` (PC Windows)

Seluruh kode, tampilan, gambar, ikon, dan font (**Plus Jakarta Sans** & **IBM Plex Mono**) sudah dibundel langsung di dalam aplikasi sehingga dapat berjalan **100% offline** tanpa koneksi internet.

---

## Opsi 1 — Buat File `.EXE` & `.APK` Otomatis via GitHub (Tanpa Instal Android Studio)

Cara ini paling mudah karena seluruh proses kompilasi dijalankan otomatis oleh server GitHub gratis:

1. Ekspor / unggah proyek ini ke repositori **GitHub** Anda.
2. Buka repositori tersebut di GitHub, lalu klik tab **Actions**.
3. Di menu sebelah kiri, pilih workflow **Build Installer PC (.EXE) & Android (.APK)**.
4. Klik tombol **Run workflow** → konfirmasi **Run workflow**.
5. Tunggu beberapa menit hingga kedua proses selesai (centang hijau), lalu buka hasil run dan unduh file di bagian **Artifacts**:
   - **`Sistem-Administrasi-Guru-Windows-EXE`** berisi:
     - `Sistem-Administrasi-Guru-Setup-*.exe` (installer Windows dengan pintasan Desktop & Start Menu)
     - `Sistem-Administrasi-Guru-Portable-*.exe` (versi portabel tanpa instalasi)
   - **`Sistem-Administrasi-Guru-Android-Tablet-APK`** berisi:
     - `Sistem-Administrasi-Guru-Android-Tablet.apk` (mendukung HP dan tablet Android, layar penuh, potret/lanskap, dan split-screen)
6. Untuk memasang `.apk` di HP/tablet Android, aktifkan **Instal aplikasi dari sumber tidak dikenal** pada pengelola file saat diminta.

---

## Opsi 2 — Build Langsung di Komputer Windows

Unduh/ekspor proyek lalu ekstrak foldernya ke komputer Anda:

### File `.EXE` untuk PC Windows
- Prasyarat: **Node.js versi 22 LTS**.
- Klik dua kali file `scripts\build-windows-exe.bat` (atau jalankan lewat terminal):
  ```bash
  npm install --legacy-peer-deps
  npm install -D --legacy-peer-deps electron electron-builder
  npm run build
  npx electron-builder --config electron-builder.json --win --publish never
  ```
- Hasil file `.exe` (Setup & Portable) muncul di folder `release\`.

### File `.APK` untuk HP & Tablet Android
- Prasyarat: **Node.js versi 22 LTS**, **Java JDK 21**, dan **Android Studio / Android SDK 35** (`ANDROID_HOME`).
- Klik dua kali file `scripts\build-android-apk.bat` (atau jalankan lewat terminal):
  ```bash
  npm install --legacy-peer-deps
  npm install --legacy-peer-deps @capacitor/core@7.6.11 @capacitor/android@7.6.11
  npm install -D --legacy-peer-deps @capacitor/cli@7.6.11
  npm run build
  npx cap add android
  node scripts/configure-android-project.mjs
  npx cap sync android
  cd android && ./gradlew assembleDebug --no-daemon
  ```
- Hasil file `.apk` muncul di `release\Sistem-Administrasi-Guru-Android-Tablet.apk` (atau `android\app\build\outputs\apk\debug\app-debug.apk`).
- Untuk rilis Play Store (ditandatangani), jalankan `npx cap open android` lalu pilih **Build → Generate Signed App Bundle / APK**.

---

## Opsi 3 — Instal Langsung Offline Tanpa Build (PWA)

- **HP & Tablet Android (Chrome):** buka tautan aplikasi → ketuk menu **titik tiga (⋮)** → pilih **Instal aplikasi**.
- **PC Windows / macOS / Linux (Chrome atau Edge):** buka tautan aplikasi → klik ikon **Instal** di bilah alamat (atau tombol **Instal App** di dalam aplikasi).
- Setelah terpasang, aplikasi dapat dibuka tanpa internet dan seluruh data disimpan secara lokal di perangkat (IndexedDB).
