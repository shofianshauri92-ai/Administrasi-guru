import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Laptop,
  Package,
  Smartphone,
} from 'lucide-react';
import { DevicePlatform, usePWAInstall } from '../../hooks/usePWAInstall';
import { Modal } from './Modal';

type GuideTab = DevicePlatform | 'native';

interface PWAInstallButtonProps {
  variant?: 'header' | 'inline' | 'card';
}

const GUIDE_TABS: Array<{ id: GuideTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'android', label: 'Android & Tablet', icon: Smartphone },
  { id: 'desktop', label: 'PC / Laptop', icon: Laptop },
  { id: 'ios', label: 'iPad / iPhone', icon: Smartphone },
  { id: 'native', label: 'File .EXE / .APK', icon: Package },
];

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isInstalling, platform, isInIframe, install } =
    usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<GuideTab>(platform);
  const [copied, setCopied] = useState(false);

  const handleAction = async () => {
    if (isInstallable) {
      const result = await install();
      if (result === 'unavailable') {
        setActiveTab(platform);
        setGuideOpen(true);
      }
      return;
    }
    setActiveTab(platform);
    setGuideOpen(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (isInstalled && variant !== 'card') {
    return null;
  }

  const trigger =
    variant === 'card' ? (
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[#0F2744]">
              Instalasi Offline di PC, HP &amp; Tablet Android
            </h3>
            {isInstalled ? (
              <p className="mt-1 flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Aplikasi sudah terinstal dan siap digunakan sepenuhnya secara offline di perangkat ini.
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-600">
                Seluruh aset dan font tersimpan lokal (100% offline). Pasang langsung ke layar
                utama atau bangun file installer <span className="font-mono text-xs">.exe</span> dan{' '}
                <span className="font-mono text-xs">.apk</span>.
              </p>
            )}
          </div>
          {!isInstalled && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isInstalling}
                onClick={() => void handleAction()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                {isInstallable ? 'Instal Sekarang' : 'Cara Instal'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('native');
                  setGuideOpen(true);
                }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-semibold text-[#0F2744] transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Package className="h-4 w-4" />
                .EXE / .APK
              </button>
            </div>
          )}
        </div>
      </div>
    ) : variant === 'inline' ? (
      <button
        type="button"
        disabled={isInstalling}
        onClick={() => void handleAction()}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-[#0F2744] transition-colors hover:border-[#2563EB] hover:bg-white hover:text-[#2563EB] disabled:opacity-60 whitespace-nowrap"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Instal Offline (PC / Android / Tablet)</span>
      </button>
    ) : (
      <button
        type="button"
        disabled={isInstalling}
        onClick={() => void handleAction()}
        title="Instal aplikasi offline ke PC, HP, atau tablet Android"
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-[#0F2744] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] disabled:opacity-60 whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">Instal App</span>
      </button>
    );

  return (
    <>
      {trigger}
      <Modal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="Instal Offline — PC, Android & Tablet"
        subtitle="Seluruh aset, ikon, dan font berjalan lokal tanpa koneksi internet."
        size="lg"
        footer={
          <>
            {isInstallable && (
              <button
                type="button"
                disabled={isInstalling}
                onClick={() => void install().then((r) => r === 'accepted' && setGuideOpen(false))}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                Instal Otomatis
              </button>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-[#0F2744] hover:bg-slate-50 whitespace-nowrap"
            >
              Tutup
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {isInIframe && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5 text-xs sm:text-sm text-[#0F2744]">
              <p className="font-semibold">Buka langsung di Chrome atau Edge terlebih dahulu</p>
              <p className="mt-1 text-slate-700">
                Browser tidak menampilkan tombol instal otomatis di dalam jendela pratinjau. Salin
                tautan aplikasi ini lalu buka langsung di Google Chrome (HP/tablet Android &amp; PC)
                atau Microsoft Edge (PC).
              </p>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-300 bg-white px-3 text-xs font-semibold text-[#0F2744] hover:bg-blue-100/60 whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Tautan Disalin' : 'Salin Tautan Aplikasi'}
              </button>
            </div>
          )}

          <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
            {GUIDE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#2563EB] text-[#0F2744]'
                      : 'border-transparent text-slate-500 hover:text-[#0F2744]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'android' && (
            <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-700">
              <li>
                Buka tautan aplikasi menggunakan <strong>Google Chrome</strong> di HP atau tablet
                Android.
              </li>
              <li>
                Ketuk tombol menu <strong>titik tiga (⋮)</strong> di pojok kanan atas browser.
              </li>
              <li>
                Pilih <strong>Instal aplikasi</strong> (atau <strong>Tambahkan ke layar utama</strong>{' '}
                lalu pilih <strong>Instal</strong>).
              </li>
              <li>
                Konfirmasi pemasangan. Ikon <strong>Admin Guru</strong> akan muncul di layar utama
                dan dapat dibuka sepenuhnya tanpa internet.
              </li>
            </ol>
          )}

          {activeTab === 'desktop' && (
            <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-700">
              <li>
                Buka tautan aplikasi menggunakan <strong>Google Chrome</strong> atau{' '}
                <strong>Microsoft Edge</strong> di Windows, macOS, atau Linux.
              </li>
              <li>
                Klik ikon <strong>Instal (komputer dengan panah bawah)</strong> di sisi kanan bilah
                alamat, atau buka menu browser → <strong>Instal Sistem Administrasi Guru</strong>.
              </li>
              <li>
                Klik <strong>Instal</strong>. Pintasan aplikasi akan ditambahkan ke Desktop dan
                Start Menu serta berjalan di jendela tersendiri secara offline.
              </li>
            </ol>
          )}

          {activeTab === 'ios' && (
            <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-700">
              <li>
                Buka tautan aplikasi menggunakan browser <strong>Safari</strong> di iPad atau iPhone.
              </li>
              <li>
                Ketuk ikon <strong>Bagikan (Share)</strong> di bilah browser.
              </li>
              <li>
                Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk{' '}
                <strong>Tambah</strong>.
              </li>
            </ol>
          )}

          {activeTab === 'native' && (
            <div className="space-y-3 text-sm text-slate-700">
              <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/70 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#0F2744]">
                  Opsi Otomatis via GitHub Actions (Tanpa Android Studio)
                </p>
                <ol className="list-decimal space-y-1 pl-4 text-xs sm:text-sm text-slate-700">
                  <li>Ekspor proyek ini ke repositori GitHub Anda.</li>
                  <li>
                    Buka tab <strong>Actions</strong> → pilih{' '}
                    <strong>Build Installer PC (.EXE) &amp; Android (.APK)</strong>.
                  </li>
                  <li>
                    Klik <strong>Run workflow</strong>, lalu unduh file{' '}
                    <code className="font-mono text-xs text-[#0F2744]">.exe</code> (Setup &amp;
                    Portable) serta{' '}
                    <code className="font-mono text-xs text-[#0F2744]">.apk</code> (HP &amp; Tablet)
                    dari bagian <strong>Artifacts</strong>.
                  </li>
                </ol>
              </div>
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#0F2744]">
                  Build Lokal di PC Windows
                </p>
                <p className="text-xs text-slate-600">
                  Setelah proyek diekstrak, klik dua kali skrip berikut (panduan lengkap di{' '}
                  <code className="font-mono text-[#0F2744]">PANDUAN_BUILD_APK_EXE.md</code>):
                </p>
                <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-slate-800">
{`scripts\\build-windows-exe.bat   -> release\\Sistem-Administrasi-Guru-Setup/Portable.exe
scripts\\build-android-apk.bat   -> release\\Sistem-Administrasi-Guru-Android-Tablet.apk`}
                </pre>
              </div>
            </div>
          )}

          <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
            Catatan: Seluruh data tersimpan secara lokal di masing-masing perangkat (IndexedDB).
            Gunakan menu <strong>Pengaturan → Penyimpanan &amp; Backup</strong> untuk memindahkan
            data antarperangkat dengan file JSON.
          </p>
        </div>
      </Modal>
    </>
  );
};
