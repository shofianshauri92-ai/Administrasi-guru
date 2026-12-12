import React from 'react';
import {
  ArrowLeft,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  Menu,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { NavPage } from '../../types';
import { PAGE_TITLES } from './Sidebar';

interface BottomNavBarProps {
  onOpenMobileMenu: () => void;
}

const MOBILE_SHORTCUTS: Array<{
  page: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { page: 'dashboard', label: 'Beranda', icon: LayoutDashboard },
  { page: 'absensi', label: 'Absensi', icon: ClipboardCheck },
  { page: 'penilaian', label: 'Nilai', icon: GraduationCap },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({ onOpenMobileMenu }) => {
  const { activePage, setActivePage, canGoBack, previousPage, goBack } = useApp();

  const previousLabel = previousPage ? PAGE_TITLES[previousPage] : PAGE_TITLES.dashboard;
  const showHomeShortcut = activePage !== 'dashboard' && previousPage !== 'dashboard';

  return (
    <nav
      aria-label="Navigasi bawah"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)] lg:left-64 no-print"
    >
      {/* Mobile & tablet bottom navigation bar */}
      <div className="grid h-15 grid-cols-5 lg:hidden">
        <button
          type="button"
          onClick={goBack}
          disabled={!canGoBack}
          aria-label={canGoBack ? `Kembali ke ${previousLabel}` : 'Tidak ada halaman sebelumnya'}
          className={`flex flex-col items-center justify-center gap-1 border-t-2 border-transparent px-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
            canGoBack
              ? 'text-[#0F2744] active:bg-slate-100'
              : 'text-slate-300 cursor-not-allowed'
          }`}
        >
          <ArrowLeft className="h-5 w-5 shrink-0" />
          <span className="leading-none">Kembali</span>
        </button>

        {MOBILE_SHORTCUTS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.page;
          return (
            <button
              key={item.page}
              type="button"
              onClick={() => setActivePage(item.page)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 border-t-2 px-1 text-[11px] transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#2563EB] font-semibold text-[#2563EB]'
                  : 'border-transparent font-medium text-slate-600 active:bg-slate-100'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="leading-none">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka semua menu navigasi"
          className="flex flex-col items-center justify-center gap-1 border-t-2 border-transparent px-1 text-[11px] font-medium text-slate-600 transition-colors active:bg-slate-100 whitespace-nowrap"
        >
          <Menu className="h-5 w-5 shrink-0" />
          <span className="leading-none">Menu</span>
        </button>
      </div>

      {/* Desktop bottom navigation bar */}
      <div className="mx-auto hidden h-13 max-w-[1440px] items-center justify-between gap-4 px-6 lg:flex lg:px-8">
        <button
          type="button"
          onClick={goBack}
          disabled={!canGoBack}
          title={canGoBack ? `Kembali ke ${previousLabel} (Alt+←)` : 'Belum ada riwayat halaman'}
          className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            canGoBack
              ? 'border-slate-200 bg-white text-[#0F2744] hover:border-slate-300 hover:bg-slate-50'
              : 'border-slate-100 bg-slate-50 text-slate-300 cursor-not-allowed'
          }`}
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
          <span>{canGoBack ? `Kembali ke ${previousLabel}` : 'Kembali'}</span>
        </button>

        <div className="flex min-w-0 items-center gap-4">
          <span className="truncate text-xs font-medium text-slate-500">
            {PAGE_TITLES[activePage]}
          </span>
          {showHomeShortcut && (
            <button
              type="button"
              onClick={() => setActivePage('dashboard')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#2563EB] transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
            >
              <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
              <span>Dashboard</span>
            </button>
          )}
        </div>
      </div>
    </nav>
  );
};
