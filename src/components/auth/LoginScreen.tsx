import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { LOGIN_CAMPUS_IMAGE } from '../../lib/utils';
import type { JenjangSekolah, RegistrableRole } from '../../types';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { SchoolLogo } from '../ui/SchoolLogo';

type AuthMode = 'login' | 'register' | 'recovery';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 60;
const LOCKOUT_UNTIL_KEY = 'sag_login_lockout_until';
const FAILED_COUNT_KEY = 'sag_login_failed_count';

const INSTITUTIONAL_PILLARS = [
  {
    code: '01',
    title: 'Presensi & Rekap Kelas',
    description: 'Catat kehadiran harian dan cetak laporan bulanan per rombel secara presisi.',
  },
  {
    code: '02',
    title: 'Penilaian & Perangkat Ajar',
    description:
      'Kelola bobot nilai terstandar serta impor dan ekspor dokumen ajar dalam format Word & PDF.',
  },
  {
    code: '03',
    title: 'Arsip Lokal Terenkripsi',
    description:
      'Seluruh 17 tabel basis data tersimpan privat di perangkat dengan cadangan JSON portabel.',
  },
] as const;

function readStoredLockout(): { until: number; count: number } {
  try {
    const until = Number(window.sessionStorage.getItem(LOCKOUT_UNTIL_KEY) || '0');
    const count = Number(window.sessionStorage.getItem(FAILED_COUNT_KEY) || '0');
    if (until > Date.now()) return { until, count };
    return { until: 0, count: Number.isFinite(count) ? count : 0 };
  } catch {
    return { until: 0, count: 0 };
  }
}

function writeStoredLockout(until: number, count: number): void {
  try {
    if (until > 0) window.sessionStorage.setItem(LOCKOUT_UNTIL_KEY, String(until));
    else window.sessionStorage.removeItem(LOCKOUT_UNTIL_KEY);
    if (count > 0) window.sessionStorage.setItem(FAILED_COUNT_KEY, String(count));
    else window.sessionStorage.removeItem(FAILED_COUNT_KEY);
  } catch {
    // ignore storage errors
  }
}

export const LoginScreen: React.FC = () => {
  const {
    needsInitialSetup,
    sekolah,
    logoBlobUrl,
    isMutating,
    initializeFirstSchool,
    loginWithPassword,
    registerAccount,
    resetPasswordWithRecovery,
    restoreFromJsonFile,
  } = useApp();

  const shouldReduceMotion = useReducedMotion();
  const [bannerLoadFailed, setBannerLoadFailed] = useState(false);
  const [watermarkLoadFailed, setWatermarkLoadFailed] = useState(false);

  const [mode, setMode] = useState<AuthMode>('login');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // First-run setup fields
  const [schoolName, setSchoolName] = useState('');
  const [jenjang, setJenjang] = useState<JenjangSekolah>('SMA');
  const [adminName, setAdminName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupNip, setSetupNip] = useState('');
  const [setupPhone, setSetupPhone] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [showSetupPw, setShowSetupPw] = useState(false);

  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [failedCount, setFailedCount] = useState(() => readStoredLockout().count);
  const [lockoutUntil, setLockoutUntil] = useState(() => readStoredLockout().until);
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.ceil((readStoredLockout().until - Date.now()) / 1000))
  );

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regNip, setRegNip] = useState('');
  const [regRole, setRegRole] = useState<RegistrableRole>('Guru Mata Pelajaran');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);

  // Recovery fields
  const [recIdentifier, setRecIdentifier] = useState('');
  const [recCode, setRecCode] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');
  const [recConfirmPassword, setRecConfirmPassword] = useState('');
  const [showRecPw, setShowRecPw] = useState(false);

  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (lockoutUntil <= Date.now()) {
      setRemainingSec(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        setLockoutUntil(0);
        setFailedCount(0);
        writeStoredLockout(0, 0);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleInitialSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (setupPassword !== setupConfirm) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await initializeFirstSchool({
        schoolName,
        jenjang,
        adminName,
        email: setupEmail,
        nip: setupNip,
        noHp: setupPhone,
        password: setupPassword,
        recoveryCode,
      });
      if (!res.ok) setErrorMsg(res.error || 'Gagal menyimpan pengaturan awal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (remainingSec > 0) {
      setErrorMsg(`Terlalu banyak percobaan gagal. Coba lagi dalam ${remainingSec} detik.`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginWithPassword(loginIdentifier, loginPassword, remember);
      if (!res.ok) {
        const isCredentialError = res.error?.includes('tidak sesuai');
        if (isCredentialError) {
          const nextCount = failedCount + 1;
          if (nextCount >= MAX_FAILED_ATTEMPTS) {
            const until = Date.now() + LOCKOUT_SECONDS * 1000;
            setFailedCount(nextCount);
            setLockoutUntil(until);
            setRemainingSec(LOCKOUT_SECONDS);
            writeStoredLockout(until, nextCount);
            setErrorMsg(
              `Login dikunci selama ${LOCKOUT_SECONDS} detik setelah ${MAX_FAILED_ATTEMPTS} percobaan gagal.`
            );
          } else {
            setFailedCount(nextCount);
            writeStoredLockout(0, nextCount);
            setErrorMsg(
              `${res.error} Sisa percobaan: ${MAX_FAILED_ATTEMPTS - nextCount} kali.`
            );
          }
        } else {
          setErrorMsg(res.error || 'Gagal masuk ke aplikasi.');
        }
      } else {
        setFailedCount(0);
        setLockoutUntil(0);
        writeStoredLockout(0, 0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (regPassword !== regConfirm) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await registerAccount(regName, regEmail, regNip, regPhone, regPassword, regRole);
      if (!res.ok) {
        setErrorMsg(res.error || 'Pendaftaran akun gagal.');
        return;
      }
      const idLabel =
        regEmail.trim().toLowerCase() || (regNip.trim() ? `NIP ${regNip.trim()}` : regPhone.trim());
      setSuccessMsg(
        `Pendaftaran untuk ${idLabel} (${regRole}) berhasil disimpan. Minta Administrator sekolah mengaktifkan akun Anda melalui menu Pengaturan → Pengguna & Akses.`
      );
      setRegName('');
      setRegEmail('');
      setRegNip('');
      setRegPhone('');
      setRegPassword('');
      setRegConfirm('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (recNewPassword !== recConfirmPassword) {
      setErrorMsg('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await resetPasswordWithRecovery(recIdentifier, recCode, recNewPassword);
      if (!res.ok) {
        setErrorMsg(res.error || 'Gagal mengatur ulang kata sandi.');
        return;
      }
      setSuccessMsg('Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru.');
      setLoginIdentifier(recIdentifier.trim());
      setRecCode('');
      setRecNewPassword('');
      setRecConfirmPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setSuccessMsg('');
    const ok = await restoreFromJsonFile(file, { allowUnauthenticated: true });
    if (ok) {
      setSuccessMsg(
        'Cadangan berhasil dipulihkan. Masuk menggunakan email dan kata sandi yang tersimpan di cadangan tersebut.'
      );
      setMode('login');
    }
  };

  const institutionTitle = needsInitialSetup ? 'Sistem Administrasi Guru' : sekolah.nama_sekolah;
  const institutionSubtitle = needsInitialSetup
    ? 'SMA · SMK · MA'
    : `${sekolah.jenjang} ${sekolah.status_sekolah}`;

  const inputClass =
    'h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-sm text-[#0F2744] placeholder:text-slate-400 transition-colors hover:border-slate-300 focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#2563EB]/12';

  const cardKicker = needsInitialSetup
    ? 'INISIALISASI PERANGKAT'
    : mode === 'login'
      ? 'AKSES PORTAL AKADEMIK'
      : mode === 'register'
        ? 'PENGAJUAN AKUN PENDIDIK'
        : 'PEMULIHAN KREDENSIAL';

  const motionProps = shouldReduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -4 },
        transition: { duration: 0.16, ease: 'easeOut' as const },
      };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F6F8FB]">
      {/* Left Editorial & Institutional Panel (Desktop) */}
      <aside className="relative hidden lg:col-span-5 xl:col-span-5 lg:flex flex-col justify-between overflow-hidden bg-[#09192D] p-10 xl:p-14 text-white">
        {!bannerLoadFailed && (
          <img
            src={LOGIN_CAMPUS_IMAGE}
            alt="Koridor arsitektur lingkungan sekolah"
            referrerPolicy="no-referrer"
            onError={() => setBannerLoadFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-40"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#09192D]/95 via-[#0F2744]/85 to-[#09192D]/70"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09192D] via-transparent to-[#09192D]/60"
        />

        {/* Top Brand Header */}
        <header className="relative z-10 flex items-center gap-3.5">
          <SchoolLogo
            src={logoBlobUrl}
            alt={institutionTitle}
            sizeClass="h-12 w-12"
            className="rounded-xl border-white/25 bg-white shadow-sm"
          />
          <div className="min-w-0">
            <p className="text-base font-bold tracking-tight text-white truncate">
              {institutionTitle}
            </p>
            <p className="mt-0.5 text-xs font-medium tracking-wider uppercase text-blue-200/80">
              {institutionSubtitle}
            </p>
          </div>
        </header>

        {/* Core Institutional Proposition & Structured Pillars */}
        <div className="relative z-10 my-auto py-8 max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-300/90">
            PORTAL ADMINISTRASI SEKOLAH MANDIRI
          </p>
          <h1 className="mt-3 text-3xl xl:text-[2.15rem] font-bold leading-[1.18] tracking-tight text-white text-balance">
            Tata kelola akademik sekolah yang rapi, terstruktur, dan siap cetak.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300 max-w-md">
            Dirancang khusus untuk Kepala Sekolah, Wali Kelas, dan Guru Mata Pelajaran dalam
            mengelola data siswa, kehadiran, penilaian, dan perangkat ajar tanpa ketergantungan
            layanan awan.
          </p>

          <dl className="mt-8 border-t border-white/15 divide-y divide-white/12">
            {INSTITUTIONAL_PILLARS.map((pillar) => (
              <div key={pillar.code} className="flex items-start gap-4 py-4">
                <dt className="font-mono text-xs font-semibold tracking-wider text-blue-300 tabular-nums pt-0.5 shrink-0">
                  {pillar.code}
                </dt>
                <dd className="min-w-0">
                  <p className="text-sm font-semibold text-white">{pillar.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300/90">
                    {pillar.description}
                  </p>
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Quiet Institutional Footer */}
        <footer className="relative z-10 flex items-center justify-between gap-4 border-t border-white/15 pt-5 text-xs text-slate-300/85">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-300 shrink-0" />
            <span>Penyimpanan Lokal Terproteksi</span>
          </span>
          <span className="font-mono text-[11px] tracking-wide text-blue-200/75 tabular-nums whitespace-nowrap">
            FORMAT DD/MM/YYYY
          </span>
        </footer>
      </aside>

      {/* Right Authentication & Setup Workspace */}
      <main className="relative overflow-hidden lg:col-span-7 xl:col-span-7 flex flex-col min-h-screen bg-[#F6F8FB]">
        {!watermarkLoadFailed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden select-none"
          >
            <img
              src="/assets/aistudio/images_0a50f1e2.jpeg"
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setWatermarkLoadFailed(true)}
              className="h-[460px] w-[460px] sm:h-[580px] sm:w-[580px] max-w-[85vw] max-h-[85vh] object-contain opacity-[0.06] mix-blend-multiply"
            />
          </div>
        )}

        {/* Mobile & Tablet Institutional Masthead */}
        <div className="relative z-10 lg:hidden bg-[#0F2744] px-5 py-4 text-white border-b border-[#16355B]">
          <div className="mx-auto flex max-w-lg items-center gap-3">
            <SchoolLogo
              src={logoBlobUrl}
              alt={institutionTitle}
              sizeClass="h-10 w-10"
              className="rounded-lg border-white/20 bg-white"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight text-white truncate">
                {institutionTitle}
              </p>
              <p className="text-[11px] font-medium tracking-wider uppercase text-blue-200/85">
                {institutionSubtitle} · Penyimpanan Lokal
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-8 lg:px-12 xl:px-16">
          <div className={`w-full ${needsInitialSetup ? 'max-w-[500px]' : 'max-w-[460px]'}`}>
            <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-6 sm:p-8 lg:p-9 shadow-[0_14px_40px_-18px_rgba(15,39,68,0.14)] backdrop-blur-[2px]">
              <div className="mb-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
                  {cardKicker}
                </p>

                {!needsInitialSetup && mode !== 'recovery' && (
                  <div
                    role="tablist"
                    aria-label="Pilih jenis akses"
                    className="mt-4 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100/85 p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'login'}
                      onClick={() => switchMode('login')}
                      className={`h-10 rounded-lg text-sm font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                        mode === 'login'
                          ? 'bg-white text-[#0F2744] shadow-xs ring-1 ring-slate-200/70'
                          : 'text-slate-600 hover:text-[#0F2744]'
                      }`}
                    >
                      Masuk
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'register'}
                      onClick={() => switchMode('register')}
                      className={`h-10 rounded-lg text-sm font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                        mode === 'register'
                          ? 'bg-white text-[#0F2744] shadow-xs ring-1 ring-slate-200/70'
                          : 'text-slate-600 hover:text-[#0F2744]'
                      }`}
                    >
                      Daftar Akun
                    </button>
                  </div>
                )}

                {!needsInitialSetup && mode === 'recovery' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali ke halaman masuk
                  </button>
                )}

                <h2 className="mt-4 text-2xl font-bold tracking-tight text-[#0F2744] text-balance">
                  {needsInitialSetup
                    ? 'Pengaturan Awal Sekolah'
                    : mode === 'login'
                      ? 'Masuk ke Ruang Kerja'
                      : mode === 'register'
                        ? 'Pendaftaran Akun Guru'
                        : 'Pemulihan Kata Sandi'}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {needsInitialSetup
                    ? 'Lengkapi identitas dasar sekolah dan akun Administrator pertama untuk memulai aplikasi di perangkat ini.'
                    : mode === 'login'
                      ? `Masuk menggunakan email, NIP, atau nomor HP terdaftar pada ${sekolah.nama_sekolah}.`
                      : mode === 'register'
                        ? 'Akun yang diajukan berstatus Menunggu Persetujuan hingga diaktifkan oleh Administrator sekolah.'
                        : 'Masukkan identitas akun terdaftar beserta kode pemulihan darurat yang telah disimpan.'}
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/90 p-3.5 text-xs leading-relaxed text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/90 p-3.5 text-xs leading-relaxed text-emerald-800"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {needsInitialSetup ? (
                <div>
                  <form onSubmit={(e) => void handleInitialSetup(e)} className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Nama Sekolah
                      </label>
                      <input
                        type="text"
                        required
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder="Contoh: SMA Negeri 1 Nusantara"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Jenjang Pendidikan
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['SMA', 'SMK', 'MA'] as JenjangSekolah[]).map((item) => (
                          <button
                            key={item}
                            type="button"
                            onClick={() => setJenjang(item)}
                            className={`h-10 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                              jenjang === item
                                ? 'border-[#0F2744] bg-[#0F2744] text-white'
                                : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {item}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Nama Administrator *
                        </label>
                        <input
                          type="text"
                          required
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          placeholder="Nama lengkap"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Email
                        </label>
                        <input
                          type="email"
                          autoComplete="email"
                          value={setupEmail}
                          onChange={(e) => setSetupEmail(e.target.value)}
                          placeholder="admin@sekolah.sch.id"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            NIP
                          </label>
                          <input
                            type="text"
                            value={setupNip}
                            onChange={(e) => setSetupNip(e.target.value)}
                            placeholder="Nomor Induk Pegawai"
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Nomor HP
                          </label>
                          <input
                            type="tel"
                            value={setupPhone}
                            onChange={(e) => setSetupPhone(e.target.value)}
                            placeholder="08xxxxxxxxxx"
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500">
                        Isi minimal salah satu (Email, NIP, atau Nomor HP) sebagai identitas masuk.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Kata Sandi
                        </label>
                        <div className="relative">
                          <input
                            type={showSetupPw ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={setupPassword}
                            onChange={(e) => setSetupPassword(e.target.value)}
                            placeholder="Minimal 6 karakter"
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowSetupPw((v) => !v)}
                            aria-label={showSetupPw ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                          >
                            {showSetupPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Konfirmasi Kata Sandi
                        </label>
                        <input
                          type={showSetupPw ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={setupConfirm}
                          onChange={(e) => setSetupConfirm(e.target.value)}
                          placeholder="Ulangi kata sandi"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Kode Pemulihan Darurat
                      </label>
                      <input
                        type="text"
                        required
                        minLength={6}
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value)}
                        placeholder="Contoh: SEKOLAH-2026-AMAN"
                        className={`${inputClass} font-mono`}
                      />
                      <p className="mt-1.5 text-xs text-slate-500">
                        Catat kode ini di tempat aman untuk mereset kata sandi Administrator bila lupa.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || isMutating}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F2744] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#16355B] disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      Simpan &amp; Mulai Aplikasi
                    </button>
                  </form>

                  <div className="mt-6 border-t border-slate-200/80 pt-5 text-center">
                    <p className="text-xs text-slate-500">
                      Sudah memiliki file cadangan dari perangkat lain?
                    </p>
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleRestoreFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={submitting || isMutating}
                      onClick={() => restoreInputRef.current?.click()}
                      className="mt-2.5 inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-[#0F2744] transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Pulihkan dari File Cadangan (.json)
                    </button>
                  </div>
                </div>
              ) : (
                <AnimatePresence mode="wait" initial={false}>
                  {mode === 'login' && (
                    <motion.form
                      key="login"
                      {...motionProps}
                      onSubmit={(e) => void handleLogin(e)}
                      className="space-y-4"
                    >
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Email / NIP / Nomor HP
                        </label>
                        <input
                          type="text"
                          required
                          autoComplete="username"
                          value={loginIdentifier}
                          onChange={(e) => setLoginIdentifier(e.target.value)}
                          placeholder="email@sekolah.sch.id, NIP, atau 08xxx"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <label className="text-xs font-semibold text-slate-700">Kata Sandi</label>
                          <button
                            type="button"
                            onClick={() => switchMode('recovery')}
                            className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded"
                          >
                            Lupa kata sandi?
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showLoginPw ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="Masukkan kata sandi"
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPw((v) => !v)}
                            aria-label={showLoginPw ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                          >
                            {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <label className="flex items-center gap-2.5 pt-0.5 text-xs text-slate-600 select-none cursor-pointer">
                        <input
                          type="checkbox"
                          checked={remember}
                          onChange={(e) => setRemember(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-[#0F2744] focus:ring-[#2563EB]"
                        />
                        <span>Tetap masuk di perangkat ini</span>
                      </label>

                      <button
                        type="submit"
                        disabled={submitting || remainingSec > 0}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F2744] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#16355B] disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                      >
                        {submitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Lock className="h-4 w-4" />
                        )}
                        {remainingSec > 0 ? `Tunggu ${remainingSec} detik` : 'Masuk ke Ruang Kerja'}
                      </button>
                    </motion.form>
                  )}

                  {mode === 'register' && (
                    <motion.form
                      key="register"
                      {...motionProps}
                      onSubmit={(e) => void handleRegister(e)}
                      className="space-y-3.5"
                    >
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Nama Lengkap *
                        </label>
                        <input
                          type="text"
                          required
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          placeholder="Nama lengkap beserta gelar"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Email
                        </label>
                        <input
                          type="email"
                          autoComplete="email"
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="guru@sekolah.sch.id"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              NIP
                            </label>
                            <input
                              type="text"
                              value={regNip}
                              onChange={(e) => setRegNip(e.target.value)}
                              placeholder="Nomor Induk Pegawai"
                              className={`${inputClass} font-mono tabular-nums`}
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              Nomor HP
                            </label>
                            <input
                              type="tel"
                              value={regPhone}
                              onChange={(e) => setRegPhone(e.target.value)}
                              placeholder="08xxxxxxxxxx"
                              className={`${inputClass} font-mono tabular-nums`}
                            />
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500">
                          Isi minimal salah satu (Email, NIP, atau Nomor HP) untuk masuk.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Peran yang Diajukan
                        </label>
                        <select
                          value={regRole}
                          onChange={(e) => setRegRole(e.target.value as RegistrableRole)}
                          className={inputClass}
                        >
                          <option value="Guru Mata Pelajaran">Guru Mata Pelajaran</option>
                          <option value="Wali Kelas">Wali Kelas</option>
                          <option value="Guru Mata Pelajaran / Wali Kelas">
                            Guru Mata Pelajaran / Wali Kelas
                          </option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Kata Sandi
                          </label>
                          <div className="relative">
                            <input
                              type={showRegPw ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="new-password"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              placeholder="Minimal 6 karakter"
                              className={`${inputClass} pr-10`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowRegPw((v) => !v)}
                              aria-label={showRegPw ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                            >
                              {showRegPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Konfirmasi Kata Sandi
                          </label>
                          <input
                            type={showRegPw ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={regConfirm}
                            onChange={(e) => setRegConfirm(e.target.value)}
                            placeholder="Ulangi kata sandi"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting || isMutating}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                      >
                        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                        Ajukan Pendaftaran
                      </button>
                    </motion.form>
                  )}

                  {mode === 'recovery' && (
                    <motion.form
                      key="recovery"
                      {...motionProps}
                      onSubmit={(e) => void handleRecovery(e)}
                      className="space-y-4"
                    >
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Email / NIP / Nomor HP
                        </label>
                        <input
                          type="text"
                          required
                          value={recIdentifier}
                          onChange={(e) => setRecIdentifier(e.target.value)}
                          placeholder="email@sekolah.sch.id, NIP, atau 08xxx"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          Kode Pemulihan Darurat
                        </label>
                        <input
                          type="text"
                          required
                          value={recCode}
                          onChange={(e) => setRecCode(e.target.value)}
                          placeholder="Masukkan kode pemulihan"
                          className={`${inputClass} font-mono`}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Kata Sandi Baru
                          </label>
                          <div className="relative">
                            <input
                              type={showRecPw ? 'text' : 'password'}
                              required
                              minLength={6}
                              autoComplete="new-password"
                              value={recNewPassword}
                              onChange={(e) => setRecNewPassword(e.target.value)}
                              placeholder="Minimal 6 karakter"
                              className={`${inputClass} pr-10`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowRecPw((v) => !v)}
                              aria-label={showRecPw ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                            >
                              {showRecPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Konfirmasi Kata Sandi
                          </label>
                          <input
                            type={showRecPw ? 'text' : 'password'}
                            required
                            minLength={6}
                            autoComplete="new-password"
                            value={recConfirmPassword}
                            onChange={(e) => setRecConfirmPassword(e.target.value)}
                            placeholder="Ulangi kata sandi baru"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting || isMutating}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0F2744] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#16355B] disabled:opacity-60 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2"
                      >
                        {submitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <KeyRound className="h-4 w-4" />
                        )}
                        Atur Ulang Kata Sandi
                      </button>

                      <p className="text-xs leading-relaxed text-slate-500">
                        Untuk Guru Mata Pelajaran atau Wali Kelas, hubungi Administrator sekolah agar
                        kata sandi akun Anda diperbarui melalui menu Pengaturan → Pengguna &amp; Akses.
                      </p>
                    </motion.form>
                  )}
                </AnimatePresence>
              )}

              <div className="mt-6 border-t border-slate-200/80 pt-4">
                <PWAInstallButton variant="inline" />
              </div>
            </div>

            <p className="mt-5 text-center text-xs text-slate-500">
              Data akademik tersimpan mandiri di perangkat ini dan dapat diekspor ke cadangan JSON kapan saja.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
