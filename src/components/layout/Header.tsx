import React from 'react';
import { ArrowLeft, LogOut, Menu } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { SchoolLogo } from '../ui/SchoolLogo';
import { PAGE_TITLES } from './Sidebar';

interface HeaderProps {
  onOpenMobile: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobile }) => {
  const {
    sekolah,
    logoBlobUrl,
    currentUserRecord,
    activePage,
    setActivePage,
    canGoBack,
    previousPage,
    goBack,
    signOut,
  } = useApp();

  const previousLabel = previousPage ? PAGE_TITLES[previousPage] : 'Dashboard';

  return (
    <header className="sticky top-0 z-20 flex h-14 sm:h-16 items-center justify-between gap-3 sm:gap-4 border-b border-slate-200 bg-white px-3 sm:px-6 no-print">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Buka menu navigasi"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#0F2744] hover:bg-slate-100 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        {canGoBack && (
          <button
            type="button"
            onClick={goBack}
            aria-label={`Kembali ke ${previousLabel}`}
            title={`Kembali ke ${previousLabel} (Alt+←)`}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0F2744] transition-colors hover:border-slate-300 hover:bg-slate-50 sm:w-auto sm:px-2.5 whitespace-nowrap"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Kembali</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActivePage('dashboard')}
          aria-label="Ke Dashboard"
          className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 pr-1 text-left transition-colors hover:opacity-85 focus:outline-none"
        >
          <SchoolLogo
            src={logoBlobUrl}
            alt={sekolah.nama_sekolah}
            sizeClass="h-8 w-8 sm:h-9 sm:w-9"
          />
          <span className="truncate text-sm sm:text-base font-bold tracking-tight text-[#0F2744] max-w-[128px] sm:max-w-[230px] xl:max-w-[340px]">
            {sekolah.nama_sekolah}
          </span>
        </button>

        <span aria-hidden="true" className="hidden text-slate-300 md:inline">
          /
        </span>
        <span className="hidden text-sm font-medium text-slate-600 md:inline whitespace-nowrap shrink-0">
          {PAGE_TITLES[activePage]}
        </span>
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <PWAInstallButton variant="header" />

        <button
          type="button"
          onClick={() => setActivePage('pengaturan')}
          className="hidden md:flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          <span className="max-w-[150px] truncate text-xs font-semibold text-[#0F2744]">
            {currentUserRecord?.nama_lengkap}
          </span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="text-xs text-slate-500 whitespace-nowrap">
            {currentUserRecord?.peran}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void signOut()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F2744] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#16355B] whitespace-nowrap shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Keluar</span>
        </button>
      </div>
    </header>
  );
};
