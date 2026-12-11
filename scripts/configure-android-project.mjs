import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const ANDROID_MAIN = path.join(ROOT, 'android', 'app', 'src', 'main');
const MANIFEST_PATH = path.join(ANDROID_MAIN, 'AndroidManifest.xml');
const RES_DIR = path.join(ANDROID_MAIN, 'res');
const ICON_ANY = path.join(ROOT, 'public', 'pwa-512x512.png');
const ICON_MASKABLE = path.join(ROOT, 'public', 'pwa-maskable-512x512.png');

if (!fs.existsSync(MANIFEST_PATH)) {
  console.error('Folder android/ belum ditemukan. Jalankan "npx cap add android" terlebih dahulu.');
  process.exit(1);
}

// 1. Enable responsive layout for Android phones, tablets, split-screen, and all orientations.
let manifest = fs.readFileSync(MANIFEST_PATH, 'utf8');

if (!manifest.includes('<supports-screens')) {
  const supportsScreens = [
    '    <supports-screens',
    '        android:smallScreens="true"',
    '        android:normalScreens="true"',
    '        android:largeScreens="true"',
    '        android:xlargeScreens="true"',
    '        android:resizeable="true"',
    '        android:anyDensity="true" />',
    '',
    '    <application',
  ].join('\n');
  manifest = manifest.replace(/\s*<application/, `\n${supportsScreens}`);
}

if (!manifest.includes('android:resizeableActivity=')) {
  manifest = manifest.replace(
    /<application\b/,
    '<application\n        android:resizeableActivity="true"'
  );
}

if (!manifest.includes('android:usesCleartextTraffic=')) {
  manifest = manifest.replace(
    /<application\b/,
    '<application\n        android:usesCleartextTraffic="false"'
  );
}

if (manifest.includes('android:screenOrientation=')) {
  manifest = manifest.replace(
    /android:screenOrientation="[^"]*"/g,
    'android:screenOrientation="unspecified"'
  );
}

fs.writeFileSync(MANIFEST_PATH, manifest, 'utf8');
console.log('AndroidManifest.xml diperbarui untuk dukungan penuh HP & Tablet.');

// 2. Set adaptive launcher icon background to school navy (#0F2744).
const valuesDir = path.join(RES_DIR, 'values');
fs.mkdirSync(valuesDir, { recursive: true });
fs.writeFileSync(
  path.join(valuesDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0F2744</color>\n</resources>\n`,
  'utf8'
);

// 3. Generate sharp launcher icons if ImageMagick is available.
function findImageMagick() {
  for (const bin of ['magick', 'convert']) {
    const check = spawnSync(bin, ['-version'], { stdio: 'ignore' });
    if (check.status === 0) return bin;
  }
  return null;
}

const magick = findImageMagick();
if (magick && fs.existsSync(ICON_ANY) && fs.existsSync(ICON_MASKABLE)) {
  const densities = [
    { dir: 'mipmap-mdpi', launcher: 48, foreground: 108 },
    { dir: 'mipmap-hdpi', launcher: 72, foreground: 162 },
    { dir: 'mipmap-xhdpi', launcher: 96, foreground: 216 },
    { dir: 'mipmap-xxhdpi', launcher: 144, foreground: 324 },
    { dir: 'mipmap-xxxhdpi', launcher: 192, foreground: 432 },
  ];

  let iconsOk = true;
  for (const { dir, launcher, foreground } of densities) {
    const outDir = path.join(RES_DIR, dir);
    fs.mkdirSync(outDir, { recursive: true });

    const outSquare = path.join(outDir, 'ic_launcher.png');
    const outRound = path.join(outDir, 'ic_launcher_round.png');
    const outFg = path.join(outDir, 'ic_launcher_foreground.png');

    const jobs = [
      [ICON_ANY, '-resize', `${launcher}x${launcher}!`, '-strip', `PNG32:${outSquare}`],
      [ICON_MASKABLE, '-resize', `${launcher}x${launcher}!`, '-strip', `PNG32:${outRound}`],
      [ICON_MASKABLE, '-resize', `${foreground}x${foreground}!`, '-strip', `PNG32:${outFg}`],
    ];
    for (const args of jobs) {
      const res = spawnSync(magick, args, { stdio: 'inherit' });
      if (res.status !== 0) {
        iconsOk = false;
      }
    }
  }
  console.log(
    iconsOk
      ? 'Ikon peluncur Android (mdpi–xxxhdpi) berhasil dibuat.'
      : 'Sebagian ikon Android melewati konversi otomatis — build tetap dilanjutkan.'
  );
} else {
  console.log(
    'ImageMagick tidak ditemukan — melewati pembuatan ikon otomatis (dapat diatur lewat Android Studio → Image Asset).'
  );
}

// 4. Write native file-download bridge in MainActivity.java because Android WebView ignores blob: anchor downloads.
const javaDir = path.join(ANDROID_MAIN, 'java', 'id', 'sch', 'sistemadministrasiguru');
fs.mkdirSync(javaDir, { recursive: true });
const mainActivityJava = `package id.sch.sistemadministrasiguru;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new AndroidFileDownloader(), "AndroidDownloader");
        }
    }

    private class AndroidFileDownloader {
        @JavascriptInterface
        public String saveFile(String rawName, String mimeType, String base64Data) {
            try {
                if (base64Data == null || base64Data.length() > 50 * 1024 * 1024) {
                    return jsonError("Ukuran berkas tidak valid atau terlalu besar.");
                }
                String safeName = (rawName == null ? "dokumen" : rawName)
                        .replaceAll("[^a-zA-Z0-9._ -]", "_")
                        .trim();
                if (safeName.isEmpty() || safeName.startsWith(".")) {
                    safeName = "dokumen_" + safeName;
                }
                String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                        ? "application/octet-stream"
                        : mimeType.trim();

                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                String savedLocation;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(
                            MediaStore.Downloads.RELATIVE_PATH,
                            Environment.DIRECTORY_DOWNLOADS + "/Sistem Administrasi Guru"
                    );
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    ContentResolver resolver = getContentResolver();
                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        return jsonError("Gagal membuat berkas di folder Download.");
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            resolver.delete(uri, null, null);
                            return jsonError("Gagal membuka tujuan penyimpanan.");
                        }
                        out.write(bytes);
                        out.flush();
                    } catch (Exception writeErr) {
                        resolver.delete(uri, null, null);
                        throw writeErr;
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, done, null, null);
                    savedLocation = "Download/Sistem Administrasi Guru/" + safeName;
                } else {
                    File baseDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (baseDir == null) {
                        baseDir = getFilesDir();
                    }
                    File folder = new File(baseDir, "Sistem Administrasi Guru");
                    if (!folder.exists()) {
                        folder.mkdirs();
                    }
                    File target = new File(folder, safeName);
                    try (FileOutputStream out = new FileOutputStream(target)) {
                        out.write(bytes);
                        out.flush();
                    }
                    savedLocation = target.getAbsolutePath();
                }

                final String notice = "Berkas tersimpan: " + savedLocation;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, notice, Toast.LENGTH_LONG).show());

                JSONObject ok = new JSONObject();
                ok.put("ok", true);
                ok.put("location", savedLocation);
                return ok.toString();
            } catch (Exception e) {
                return jsonError("Gagal menyimpan berkas: " + e.getMessage());
            }
        }

        private String jsonError(String message) {
            try {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("error", message);
                return err.toString();
            } catch (Exception ignored) {
                return "{\\"ok\\":false,\\"error\\":\\"Gagal menyimpan berkas.\\"}";
            }
        }
    }
}
`;
fs.writeFileSync(path.join(javaDir, 'MainActivity.java'), mainActivityJava, 'utf8');
console.log('MainActivity.java diperbarui dengan jembatan unduh berkas lokal Android.');

