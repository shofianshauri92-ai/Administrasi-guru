import React, { useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { LoginScreen } from './components/auth/LoginScreen';
import { Header } from './components/layout/Header';
import { PAGE_TITLES, Sidebar } from './components/layout/Sidebar';
import { AbsensiPage } from './components/pages/AbsensiPage';
import { DashboardPage } from './components/pages/DashboardPage';
import { GuruPage } from './components/pages/GuruPage';
import { LaporanPage } from './components/pages/LaporanPage';
import { PengaturanPage } from './components/pages/PengaturanPage';
import { PenilaianPage } from './components/pages/PenilaianPage';
import { SekolahPage } from './components/pages/SekolahPage';
import { SiswaKelasPage } from './components/pages/SiswaKelasPage';
import { SiswaPage } from './components/pages/SiswaPage';
import { WaliKelasPage } from './components/pages/WaliKelasPage';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { OfflineBanner } from './components/ui/OfflineBanner';
import { ToastContainer } from './components/ui/ToastContainer';

const AppShell: React.FC = () => {
  const { ready, isAuthenticated, activePage, previousPage, goBack, isAdmin, isWaliKelas } =
    useApp();
  const [mobileOpen, setMobileOpen] = useState(false);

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
      case 'siswa':
        return <SiswaPage />;
      case 'siswa_kelas':
        return isAdmin || isWaliKelas ? <SiswaKelasPage /> : <DashboardPage />;
      case 'absensi':
        return <AbsensiPage />;
      case 'penilaian':
        return <PenilaianPage />;
      case 'laporan':
        return <LaporanPage />;
      case 'pengaturan':
        return <PengaturanPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-[#0F2744]">
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />
      <div className="flex min-h-screen flex-col lg:pl-64">
        <Header onOpenMobile={() => setMobileOpen(true)} />
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {activePage !== 'dashboard' && (
            <div className="mb-4 flex items-center justify-between gap-3 no-print">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex min-h-8 items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-[#2563EB] whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Kembali ke {previousPage ? PAGE_TITLES[previousPage] : PAGE_TITLES.dashboard}
                </span>
              </button>
              <span className="truncate text-xs text-slate-400 md:hidden">
                {PAGE_TITLES[activePage]}
              </span>
            </div>
          )}
          {renderPage()}
        </main>
      </div>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppShell />
      <ConfirmDialog />
      <OfflineBanner />
      <ToastContainer />
    </AppProvider>
  );
}
