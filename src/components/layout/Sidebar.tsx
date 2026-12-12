import React from 'react';
import {
  BookOpen,
  Building2,
  ClipboardCheck,
  FileBarChart2,
  GraduationCap,
  Layers,
  LayoutDashboard,
  NotebookPen,
  Settings,
  UserCheck,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { NavPage, UserRole } from '../../types';

interface NavItem {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const ALL_ROLES: UserRole[] = [
  'Administrator',
  'Guru Mata Pelajaran',
  'Wali Kelas',
  'Guru Mata Pelajaran / Wali Kelas',
];

const WALI_AND_ADMIN_ROLES: UserRole[] = [
  'Administrator',
  'Wali Kelas',
  'Guru Mata Pelajaran / Wali Kelas',
];

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Utama',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        roles: ALL_ROLES,
      },
    ],
  },
  {
    title: 'Data Induk',
    items: [
      {
        id: 'sekolah',
        label: 'Identitas Sekolah',
        icon: Building2,
        roles: ['Administrator'],
      },
      {
        id: 'guru',
        label: 'Data Guru',
        icon: Users,
        roles: ['Administrator'],
      },
      {
        id: 'wali_kelas',
        label: 'Wali Kelas',
        icon: UserCheck,
        roles: ['Administrator'],
      },
      {
        id: 'kelas',
        label: 'Data Kelas / Rombel',
        icon: Layers,
        roles: WALI_AND_ADMIN_ROLES,
      },
      {
        id: 'siswa',
        label: 'Data Siswa',
        icon: GraduationCap,
        roles: ALL_ROLES,
      },
      {
        id: 'siswa_kelas',
        label: 'Siswa Per Kelas',
        icon: UsersRound,
        roles: WALI_AND_ADMIN_ROLES,
      },
    ],
  },
  {
    title: 'Akademik',
    items: [
      {
        id: 'absensi',
        label: 'Absensi Siswa',
        icon: ClipboardCheck,
        roles: ALL_ROLES,
      },
      {
        id: 'penilaian',
        label: 'Penilaian',
        icon: NotebookPen,
        roles: ALL_ROLES,
      },
      {
        id: 'perangkat',
        label: 'Perangkat Pembelajaran',
        icon: BookOpen,
        roles: ALL_ROLES,
      },
    ],
  },
  {
    title: 'Pelaporan & Sistem',
    items: [
      {
        id: 'laporan',
        label: 'Pusat Laporan',
        icon: FileBarChart2,
        roles: ALL_ROLES,
      },
      {
        id: 'pengaturan',
        label: 'Pengaturan',
        icon: Settings,
        roles: ALL_ROLES,
      },
    ],
  },
];

export const PAGE_TITLES: Record<NavPage, string> = {
  dashboard: 'Dashboard',
  sekolah: 'Identitas Sekolah',
  guru: 'Data Guru Mata Pelajaran',
  wali_kelas: 'Data Guru Wali Kelas',
  kelas: 'Data Kelas / Rombel',
  siswa: 'Data Siswa',
  siswa_kelas: 'Data Siswa Per Kelas',
  absensi: 'Absensi Siswa',
  penilaian: 'Penilaian Siswa',
  perangkat: 'Perangkat Pembelajaran',
  laporan: 'Pusat Laporan',
  pengaturan: 'Pengaturan & Profil',
};

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const { activePage, setActivePage, currentUserRecord, sekolah } = useApp();
  const role: UserRole = currentUserRecord?.peran || 'Guru Mata Pelajaran';

  const handleSelect = (id: NavPage) => {
    setActivePage(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0F2744] text-white">
      <div className="flex h-16 items-center justify-between gap-3 border-b border-white/10 px-5">
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight text-white truncate whitespace-nowrap">
            Sistem Administrasi
          </p>
          <p className="text-[11px] font-mono tabular-nums text-blue-200/80 whitespace-nowrap">
            TA {sekolah.tahun_pelajaran_aktif} · {sekolah.semester_aktif}
          </p>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tutup navigasi"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Navigasi utama">
        {NAV_GROUPS.map((group) => {
          const visible = group.items.filter((item) => item.roles.includes(role));
          if (visible.length === 0) return null;
          return (
            <div key={group.title}>
              <p className="px-3 pb-1.5 text-xs font-medium text-blue-200/70">
                {group.title}
              </p>
              <ul className="space-y-0.5">
                {visible.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        className={`flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-300 ${
                          active
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-200 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 px-5 py-3.5 text-xs text-blue-200/75">
        <p className="truncate font-medium text-white">
          {sekolah.jenjang} {sekolah.status_sekolah}
        </p>
        <p className="mt-0.5 truncate font-mono tabular-nums text-[11px] text-blue-200/70">
          {sekolah.npsn ? `NPSN ${sekolah.npsn}` : 'Penyimpanan Perangkat'}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 no-print">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-[#09192D]/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-68 max-w-[82vw] shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
};
