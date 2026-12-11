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
