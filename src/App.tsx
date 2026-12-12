import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { BottomNavBar } from './components/layout/BottomNavBar';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { AbsensiPage } from './components/pages/AbsensiPage';
import { DashboardPage } from './components/pages/DashboardPage';
import { GuruPage } from './components/pages/GuruPage';
import { KelasPage } from './components/pages/KelasPage';
import { LaporanPage } from './components/pages/LaporanPage';
import { PengaturanPage } from './components/pages/PengaturanPage';
import { PenilaianPage } from './components/pages/PenilaianPage';
import { PerangkatPage } from './components/pages/PerangkatPage';
import { SekolahPage } from './components/pages/SekolahPage';
import { SiswaKelasPage } from './components/pages/SiswaKelasPage';
import { SiswaPage } from './components/pages/SiswaPage';
import { WaliKelasPage } from './components/pages/WaliKelasPage';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { ToastContainer } from './components/ui/ToastContainer';

const AppShell: React.FC = () => {
  const { ready, isAuthenticated, activePage, isAdmin, isWaliKelas } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bgWatermarkFailed, setBgWatermarkFailed] = useState(false);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB]">
        <Loader2 className="h-7 w-7 animate-spin text-[#0F2744]" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'sekolah':
        return isAdmin ? <SekolahPage /> : <DashboardPage />;
      case 'guru':
        return isAdmin ? <GuruPage /> : <DashboardPage />;
      case 'wali_kelas':
        return isAdmin ? <WaliKelasPage /> : <DashboardPage />;
      case 'kelas':
        return isAdmin || isWaliKelas ? <KelasPage /> : <DashboardPage />;
      case 'siswa':
        return <SiswaPage />;
      case 'siswa_kelas':
        return isAdmin || isWaliKelas ? <SiswaKelasPage /> : <DashboardPage />;
      case 'absensi':
        return <AbsensiPage />;
      case 'penilaian':
        return <PenilaianPage />;
      case 'perangkat':
        return <PerangkatPage />;
      case 'laporan':
        return <LaporanPage />;
      case 'pengaturan':
        return <PengaturanPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="relative min-h-screen bg-[#F6F8FB] text-[#0F2744]">
      {!bgWatermarkFailed && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden select-none lg:pl-64 print:hidden"
        >
          <img
            src="/assets/aistudio/images_0a50f1e2.jpeg"
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBgWatermarkFailed(true)}
            className="h-[360px] w-[360px] sm:h-[460px] sm:w-[460px] max-w-[70vw] max-h-[70vh] object-contain opacity-[0.04] mix-blend-multiply"
          />
        </div>
      )}
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="relative z-10 flex min-h-screen flex-col lg:pl-64">
        <Header />
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-22 print:pb-0">
          {renderPage()}
        </main>
        <BottomNavBar onOpenMobileMenu={() => setMobileOpen(true)} />
      </div>
    </div>
  );
};

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan sistem yang tidak terduga.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F6F8FB] p-4 text-[#0F2744]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h1 className="text-lg font-bold text-[#0F2744]">Terjadi Kesalahan Tampilan</h1>
            <p className="mt-2 text-sm text-slate-600">
              Sebagian komponen mengalami kendala saat ditampilkan. Data yang sudah tersimpan di
              perangkat Anda tetap aman.
            </p>
            {this.state.message && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 break-words">
                {this.state.message}
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Coba Pulihkan Tampilan
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B]"
              >
                Muat Ulang Aplikasi
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <RootErrorBoundary>
      <AppProvider>
        <AppShell />
        <ConfirmDialog />
        <OfflineBanner />
        <ToastContainer />
      </AppProvider>
    </RootErrorBoundary>
  );
}
