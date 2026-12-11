import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  Upload,
} from 'lucide-react';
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

  const inputClass =
    'h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-[#0F2744] placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15';

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white">
      <div className="relative hidden lg:col-span-5 lg:flex flex-col justify-between overflow-hidden bg-[#0F2744] p-10 text-white">
        <img
          src={LOGIN_CAMPUS_IMAGE}
          alt="Lingkungan sekolah SMA/SMK/MA"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09192D] via-[#0F2744]/80 to-[#0F2744]/65"
        />

        <div className="relative z-10 flex items-center gap-3">
          <SchoolLogo
            src={logoBlobUrl}
            alt={needsInitialSetup ? 'Sistem Administrasi Guru' : sekolah.nama_sekolah}
            sizeClass="h-11 w-11"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-white truncate">
              {needsInitialSetup ? 'Sistem Administrasi Guru' : sekolah.nama_sekolah}
            </p>
            <p className="text-xs text-blue-200/85">
              {needsInitialSetup ? 'Portal SMA · SMK · MA' : `${sekolah.jenjang} ${sekolah.status_sekolah}`}
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-5">
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-white">
            Administrasi guru tertata rapi, langsung tersimpan di perangkat Anda.
          </h1>
          <p className="text-sm leading-relaxed text-slate-200">
            Kelola identitas sekolah, data guru, wali kelas, siswa, absensi sekali klik, penilaian
            tertimbang, serta laporan cetak A4/PDF secara mandiri tanpa koneksi layanan cloud.
          </p>
          <div className="flex items-start gap-2.5 border-t border-white/15 pt-5 text-xs text-blue-100/90">
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />
            <span>
              Seluruh 16 tabel database, logo sekolah, dan titik cadangan tersimpan aman pada
              penyimpanan lokal browser dan dapat diekspor ke file JSON kapan saja.
            </span>
          </div>
        </div>

        <div className="relative z-10 text-xs text-blue-200/75 font-mono tabular-nums">
          DD/MM/YYYY · Penyimpanan Lokal Perangkat
        </div>
      </div>

      <div className="lg:col-span-7 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16 bg-[#F6F8FB] lg:bg-white">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-7 flex items-center gap-3 lg:hidden">
            <SchoolLogo
              src={logoBlobUrl}
              alt={needsInitialSetup ? 'Sistem Administrasi Guru' : sekolah.nama_sekolah}
              sizeClass="h-10 w-10"
            />
            <div className="min-w-0">
              <p className="text-base font-bold tracking-tight text-[#0F2744] truncate">
                {needsInitialSetup ? 'Sistem Administrasi Guru' : sekolah.nama_sekolah}
              </p>
              <p className="text-xs text-slate-500">Penyimpanan Lokal Perangkat</p>
            </div>
          </div>

          {needsInitialSetup ? (
            <div>
              <div className="mb-6">
                <h2 className="text-2xl font-bold tracking-tight text-[#0F2744]">
                  Pengaturan Awal Sekolah
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Belum ada data di perangkat ini. Buat identitas singkat sekolah dan akun
                  Administrator pertama untuk mulai menggunakan aplikasi.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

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
                        className={`h-10 rounded-lg border text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          jenjang === item
                            ? 'border-[#0F2744] bg-[#0F2744] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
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
                  <p className="mt-1 text-xs text-slate-500">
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
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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
                  <p className="mt-1 text-xs text-slate-500">
                    Catat kode ini di tempat aman untuk mereset kata sandi Administrator bila lupa.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting || isMutating}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#16355B] disabled:opacity-60 whitespace-nowrap"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  Simpan & Mulai Aplikasi
                </button>
              </form>

              <div className="mt-6 border-t border-slate-200 pt-5 text-center">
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
                  className="mt-2 inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0F2744] transition-colors hover:bg-slate-50 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Pulihkan dari File Cadangan (.json)
                </button>
              </div>
            </div>
          ) : (
            <div>
              {mode !== 'recovery' ? (
                <div className="mb-6 grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`h-9 rounded-md text-sm font-semibold transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white text-[#0F2744] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F2744]'
                    }`}
                  >
                    Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`h-9 rounded-md text-sm font-semibold transition-colors whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-white text-[#0F2744] shadow-xs'
                        : 'text-slate-600 hover:text-[#0F2744]'
                    }`}
                  >
                    Daftar Akun
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Kembali ke halaman masuk
                </button>
              )}

              <div className="mb-6">
                <h2 className="text-2xl font-bold tracking-tight text-[#0F2744]">
                  {mode === 'login' && 'Masuk ke Workspace'}
                  {mode === 'register' && 'Daftar Akun Guru'}
                  {mode === 'recovery' && 'Pemulihan Kata Sandi'}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {mode === 'login' &&
                    `Gunakan email, NIP, atau nomor HP beserta kata sandi pada ${sekolah.nama_sekolah}.`}
                  {mode === 'register' &&
                    'Akun baru akan berstatus Menunggu Persetujuan hingga diaktifkan oleh Administrator.'}
                  {mode === 'recovery' &&
                    'Masukkan email, NIP, atau nomor HP beserta kode pemulihan darurat.'}
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs leading-relaxed text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="mb-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-800"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {mode === 'login' && (
                <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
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
                        className="text-xs font-medium text-[#2563EB] hover:underline whitespace-nowrap"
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
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-600 select-none cursor-pointer">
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
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#16355B] disabled:opacity-60 whitespace-nowrap"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                    {remainingSec > 0 ? `Tunggu ${remainingSec} detik` : 'Masuk'}
                  </button>
                </form>
              )}

              {mode === 'register' && (
                <form onSubmit={(e) => void handleRegister(e)} className="space-y-3.5">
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
                    <p className="mt-1 text-xs text-slate-500">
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
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Ajukan Pendaftaran
                  </button>
                </form>
              )}

              {mode === 'recovery' && (
                <form onSubmit={(e) => void handleRecovery(e)} className="space-y-4">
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
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#16355B] disabled:opacity-60 whitespace-nowrap"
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
                    kata sandi akun Anda diperbarui melalui menu Pengaturan → Pengguna & Akses.
                  </p>
                </form>
              )}
            </div>
          )}

          <div className="mt-6 border-t border-slate-200 pt-4">
            <PWAInstallButton variant="inline" />
          </div>
        </div>
      </div>
    </div>
  );
};
