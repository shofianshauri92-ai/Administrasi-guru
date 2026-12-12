import React from 'react';
import { LogOut } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { SchoolLogo } from '../ui/SchoolLogo';
import { PAGE_TITLES } from './Sidebar';

export const Header: React.FC = () => {
  const {
    sekolah,
    logoBlobUrl,
    currentUserRecord,
    activePage,
    setActivePage,
    signOut,
  } = useApp();

  return (
    <header className="sticky top-0 z-20 flex h-14 sm:h-16 items-center justify-between gap-3 sm:gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 no-print">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <SchoolLogo
          src={logoBlobUrl}
          alt={sekolah.nama_sekolah}
          sizeClass="h-8 w-8 sm:h-9 sm:w-9"
        />

        <div className="flex min-w-0 flex-col md:flex-row md:items-center md:gap-2.5">
          <span className="truncate text-sm sm:text-base font-bold leading-tight tracking-tight text-[#0F2744] max-w-[190px] sm:max-w-[280px] xl:max-w-[360px]">
            {sekolah.nama_sekolah}
          </span>
          <span aria-hidden="true" className="hidden text-slate-300 md:inline">
            /
          </span>
          <span className="truncate text-[11px] font-medium text-slate-500 md:text-sm md:text-slate-600 whitespace-nowrap shrink-0">
            {PAGE_TITLES[activePage]}
          </span>
        </div>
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
