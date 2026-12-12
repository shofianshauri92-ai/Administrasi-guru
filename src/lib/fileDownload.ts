export interface SaveFileResult {
  ok: boolean;
  canceled?: boolean;
  location?: string;
  error?: string;
  method?: 'android' | 'desktop' | 'browser';
}

declare global {
  interface Window {
    AndroidDownloader?: {
      saveFile: (filename: string, mimeType: string, base64Data: string) => string;
    };
    desktopApp?: {
      isDesktopApp?: boolean;
      platform?: string;
      saveFile?: (
        filename: string,
        base64Data: string
      ) => Promise<{ ok: boolean; canceled?: boolean; location?: string; error?: string }>;
    };
  }
}

export function sanitizeFilename(rawName: string, fallback = 'dokumen'): string {
  const cleaned = String(rawName || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }
  return cleaned;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Gagal mengonversi berkas untuk disimpan.'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data berkas.'));
    reader.readAsDataURL(blob);
  });
}

export async function saveBlobFile(blob: Blob, filename: string): Promise<SaveFileResult> {
  const safeName = sanitizeFilename(filename);
  const mimeType = blob.type || 'application/octet-stream';

  try {
    // 1. Native Android / Tablet APK bridge (Capacitor WebView ignores blob: anchor downloads)
    if (typeof window !== 'undefined' && typeof window.AndroidDownloader?.saveFile === 'function') {
      const base64 = await blobToBase64(blob);
      const rawResponse = window.AndroidDownloader.saveFile(safeName, mimeType, base64);
      try {
        const parsed = JSON.parse(rawResponse) as {
          ok?: boolean;
          location?: string;
          error?: string;
        };
        if (parsed.ok) {
          return { ok: true, method: 'android', location: parsed.location || safeName };
        }
        return {
          ok: false,
          method: 'android',
          error: parsed.error || 'Gagal menyimpan berkas di perangkat Android.',
        };
      } catch {
        return { ok: true, method: 'android', location: `Download/Sistem Administrasi Guru/${safeName}` };
      }
    }

    // 2. Native PC Desktop bridge (Electron Save As dialog)
    if (typeof window !== 'undefined' && typeof window.desktopApp?.saveFile === 'function') {
      const base64 = await blobToBase64(blob);
      const res = await window.desktopApp.saveFile(safeName, base64);
      return {
        ok: Boolean(res?.ok),
        canceled: Boolean(res?.canceled),
        location: res?.location,
        error: res?.error,
        method: 'desktop',
      };
    }

    // 3. Standard Browser / Chrome / Edge / PWA download with delayed revoke for mobile reliability
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeName;
    anchor.rel = 'noopener noreferrer';
    anchor.className = 'sr-only';
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      anchor.remove();
    }, 250);
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 60_000);

    return { ok: true, method: 'browser', location: safeName };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal mengunduh berkas.',
    };
  }
}
