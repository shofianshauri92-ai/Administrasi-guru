import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AppSettings,
  ConfirmOptions,
  JenjangSekolah,
  LocalBackupSummary,
  LogAktivitas,
  NavPage,
  Pengguna,
  RegistrableRole,
  SchoolDatabase,
  Sekolah,
  SheetName,
  ToastItem,
} from '../types';
import {
  clearLocalSession,
  findIdentifierConflict,
  findUserByIdentifier,
  formatUserPrimaryId,
  hashSecret,
  isValidEmailFormat,
  loadLocalSession,
  normalizeEmail,
  normalizeNip,
  normalizePhone,
  saveLocalSession,
  verifySecret,
} from '../lib/auth';
import {
  buildBackupPayload,
  clearAllLocalData,
  createLocalBackup,
  deleteLocalBackup,
  deleteLocalLogo,
  downloadJsonFile,
  enqueueLocalWrite,
  fileToDataUrl,
  getLocalBackup,
  loadLocalDatabase,
  loadLocalLogo,
  parseBackupJson,
  saveLocalDatabase,
  saveLocalLogo,
} from '../lib/localDb';
import { createEmptyDatabase } from '../lib/schema';
import {
  createEmptySekolah,
  DEFAULT_GRADING_CONFIG,
  DEFAULT_REPORT_CONFIG,
  formatDateID,
  formatTimeID,
  generateNextId,
  generateUniqueId,
  nowTimestampID,
  parseAppSettings,
  serializeAppSettings,
  splitIds,
  todayISO,
} from '../lib/utils';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/svg+xml'];
const MAX_NAV_HISTORY = 50;
const VALID_NAV_PAGES: readonly NavPage[] = [
  'dashboard',
  'sekolah',
  'guru',
  'wali_kelas',
  'kelas',
  'siswa',
  'siswa_kelas',
  'absensi',
  'penilaian',
  'perangkat',
  'laporan',
  'pengaturan',
];

function isValidNavPage(value: unknown): value is NavPage {
  return typeof value === 'string' && (VALID_NAV_PAGES as readonly string[]).includes(value);
}

function scrollViewportToTop(): void {
  if (typeof window === 'undefined') return;
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
}

interface SagHistoryState {
  sagNav: true;
  sagDepth: number;
  sagPage: NavPage;
}

function replaceSagHistoryState(page: NavPage, depth: number): void {
  try {
    const state: SagHistoryState = { sagNav: true, sagDepth: depth, sagPage: page };
    window.history.replaceState(state, '');
  } catch {
    // Ignore restricted history API contexts
  }
}

function pushSagHistoryState(page: NavPage, depth: number): boolean {
  try {
    const state: SagHistoryState = { sagNav: true, sagDepth: depth, sagPage: page };
    window.history.pushState(state, '');
    return true;
  } catch {
    return false;
  }
}

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

interface LogMeta {
  aktivitas: string;
  modul: string;
  jenis: LogAktivitas['jenis_perubahan'];
  detail?: string;
}

export interface InitialSchoolInput {
  schoolName: string;
  jenjang: JenjangSekolah;
  adminName: string;
  email: string;
  nip: string;
  noHp: string;
  password: string;
  recoveryCode: string;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface AppContextValue {
  ready: boolean;
  needsInitialSetup: boolean;
  isAuthenticated: boolean;
  isMutating: boolean;

  db: SchoolDatabase;
  sekolah: Sekolah;
  settings: AppSettings;
  logoBlobUrl: string | null;

  currentUserRecord: Pengguna | null;
  isAdmin: boolean;
  isWaliKelas: boolean;
  isGuruMapel: boolean;
  allowedClassIds: string[] | null;
  allowedSubjectIds: string[] | null;

  activePage: NavPage;
  setActivePage: (page: NavPage) => void;
  canGoBack: boolean;
  previousPage: NavPage | null;
  goBack: () => void;

  initializeFirstSchool: (input: InitialSchoolInput) => Promise<AuthActionResult>;
  loginWithPassword: (
    identifier: string,
    password: string,
    remember: boolean
  ) => Promise<AuthActionResult>;
  registerAccount: (
    namaLengkap: string,
    email: string,
    nip: string,
    noHp: string,
    password: string,
    peran: RegistrableRole
  ) => Promise<AuthActionResult>;
  resetPasswordWithRecovery: (
    identifier: string,
    recoveryCode: string,
    newPassword: string
  ) => Promise<AuthActionResult>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  signOut: () => Promise<void>;

  commitSheets: (
    updates: Partial<{ [K in SheetName]: SchoolDatabase[K] }>,
    log?: LogMeta,
    confirmOpts?: ConfirmOptions
  ) => Promise<boolean>;
  saveSettings: (next: AppSettings, logDetail?: string, confirmOpts?: ConfirmOptions) => Promise<boolean>;
  saveSchoolLogo: (file: File) => Promise<boolean>;
  removeSchoolLogo: () => Promise<boolean>;

  runLocalBackup: () => Promise<LocalBackupSummary | null>;
  downloadCurrentJsonBackup: () => Promise<boolean>;
  exportSingleBackup: (id: string) => Promise<boolean>;
  restoreLocalBackup: (id: string, name: string) => Promise<boolean>;
  removeLocalBackup: (id: string, name: string) => Promise<boolean>;
  restoreFromJsonFile: (file: File, options?: { skipConfirm?: boolean; allowUnauthenticated?: boolean }) => Promise<boolean>;
  resetAllDeviceData: () => Promise<boolean>;

  confirm: (options: ConfirmOptions) => Promise<boolean>;
  pendingConfirm: PendingConfirm | null;
  resolveConfirm: (value: boolean) => void;

  toasts: ToastItem[];
  pushToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [db, setDb] = useState<SchoolDatabase>(createEmptyDatabase);
  const [logoBlobUrl, setLogoBlobUrl] = useState<string | null>(null);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [pageHistory, setPageHistory] = useState<NavPage[]>(['dashboard']);
  const pageHistoryRef = useRef<NavPage[]>(['dashboard']);
  pageHistoryRef.current = pageHistory;
  const pushedCountRef = useRef(0);
  const pendingBackCountRef = useRef(0);

  const activePage = pageHistory[pageHistory.length - 1] ?? 'dashboard';
  const previousPage: NavPage | null =
    pageHistory.length > 1
      ? pageHistory[pageHistory.length - 2]
      : activePage !== 'dashboard'
        ? 'dashboard'
        : null;
  const canGoBack = previousPage !== null;

  const setActivePage = useCallback((page: NavPage) => {
    const current = pageHistoryRef.current;
    if (current[current.length - 1] === page) return;
    const next = [...current, page].slice(-MAX_NAV_HISTORY);
    pageHistoryRef.current = next;
    setPageHistory(next);
    if (pushSagHistoryState(page, next.length - 1)) {
      pushedCountRef.current += 1;
    }
    scrollViewportToTop();
  }, []);

  const resetNavigation = useCallback(() => {
    const initial: NavPage[] = ['dashboard'];
    pageHistoryRef.current = initial;
    setPageHistory(initial);
    pushedCountRef.current = 0;
    pendingBackCountRef.current = 0;
    replaceSagHistoryState('dashboard', 0);
  }, []);

  const goBack = useCallback(() => {
    const current = pageHistoryRef.current;
    if (current.length > 1) {
      const next = current.slice(0, -1);
      pageHistoryRef.current = next;
      setPageHistory(next);
      scrollViewportToTop();
      if (pushedCountRef.current > 0) {
        try {
          pushedCountRef.current -= 1;
          pendingBackCountRef.current += 1;
          window.history.back();
        } catch {
          pendingBackCountRef.current = Math.max(0, pendingBackCountRef.current - 1);
        }
      }
      return;
    }
    if (current[0] !== 'dashboard') {
      resetNavigation();
      scrollViewportToTop();
    }
  }, [resetNavigation]);

  useEffect(() => {
    replaceSagHistoryState('dashboard', 0);
  }, []);

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dbRef = useRef<SchoolDatabase>(db);
  dbRef.current = db;
  const logoRef = useRef<string | null>(logoBlobUrl);
  logoRef.current = logoBlobUrl;

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm({ options, resolve });
    });
  }, []);

  const resolveConfirm = useCallback((value: boolean) => {
    setPendingConfirm((current) => {
      if (current) current.resolve(value);
      return null;
    });
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [loadedDb, loadedLogo] = await Promise.all([loadLocalDatabase(), loadLocalLogo()]);
        if (!active) return;
        dbRef.current = loadedDb;
        setDb(loadedDb);
        logoRef.current = loadedLogo;
        setLogoBlobUrl(loadedLogo);

        const storedUserId = loadLocalSession();
        if (storedUserId) {
          const validUser = loadedDb.PENGGUNA.find(
            (u) => u.id_pengguna === storedUserId && u.status === 'Aktif'
          );
          if (validUser) {
            setSessionUserId(validUser.id_pengguna);
          } else {
            clearLocalSession();
          }
        }
      } catch {
        if (active) {
          pushToast('error', 'Sebagian data lokal tidak dapat dimuat dari perangkat ini.');
        }
      } finally {
        if (active) setReady(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [pushToast]);

  const sekolah = useMemo<Sekolah>(() => {
    return db.SEKOLAH[0] || createEmptySekolah();
  }, [db.SEKOLAH]);

  const settings = useMemo<AppSettings>(() => {
    return parseAppSettings(db.PENGATURAN);
  }, [db.PENGATURAN]);

  const needsInitialSetup = ready && db.PENGGUNA.length === 0;

  const currentUserRecord = useMemo<Pengguna | null>(() => {
    if (!sessionUserId) return null;
    return db.PENGGUNA.find((u) => u.id_pengguna === sessionUserId) || null;
  }, [db.PENGGUNA, sessionUserId]);

  const isAuthenticated = Boolean(currentUserRecord && currentUserRecord.status === 'Aktif');

  useEffect(() => {
    if (!isAuthenticated) return;

    const handlePopState = (event: PopStateEvent) => {
      if (pendingBackCountRef.current > 0) {
        pendingBackCountRef.current -= 1;
        return;
      }
      const state = event.state as Partial<SagHistoryState> | null;
      if (!state?.sagNav || typeof state.sagDepth !== 'number') return;
      const current = pageHistoryRef.current;

      if (state.sagDepth < current.length - 1) {
        const next = current.slice(0, Math.max(1, state.sagDepth + 1));
        if (isValidNavPage(state.sagPage) && next[next.length - 1] !== state.sagPage) {
          next[next.length - 1] = state.sagPage;
        }
        pushedCountRef.current = Math.max(0, next.length - 1);
        pageHistoryRef.current = next;
        setPageHistory(next);
        scrollViewportToTop();
      } else if (state.sagDepth >= current.length && isValidNavPage(state.sagPage)) {
        const next = [...current, state.sagPage].slice(-MAX_NAV_HISTORY);
        pushedCountRef.current = next.length - 1;
        pageHistoryRef.current = next;
        setPageHistory(next);
        scrollViewportToTop();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== 'ArrowLeft') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (pageHistoryRef.current.length > 1 || pageHistoryRef.current[0] !== 'dashboard') {
        event.preventDefault();
        goBack();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [goBack, isAuthenticated]);
  const isAdmin = isAuthenticated && currentUserRecord?.peran === 'Administrator';
  const isWaliKelas =
    isAuthenticated &&
    (currentUserRecord?.peran === 'Wali Kelas' ||
      currentUserRecord?.peran === 'Guru Mata Pelajaran / Wali Kelas');
  const isGuruMapel =
    isAuthenticated &&
    (currentUserRecord?.peran === 'Guru Mata Pelajaran' ||
      currentUserRecord?.peran === 'Guru Mata Pelajaran / Wali Kelas');

  const allowedClassIds = useMemo<string[] | null>(() => {
    if (!currentUserRecord || currentUserRecord.peran === 'Administrator') return null;
    const assigned = new Set<string>(splitIds(currentUserRecord.kelas_diampu_ids));
    const hasWaliRole =
      currentUserRecord.peran === 'Wali Kelas' ||
      currentUserRecord.peran === 'Guru Mata Pelajaran / Wali Kelas';
    if (hasWaliRole && currentUserRecord.id_guru) {
      db.WALI_KELAS.filter(
        (w) =>
          w.id_guru === currentUserRecord.id_guru &&
          w.status === 'Aktif' &&
          w.tahun_pelajaran === sekolah.tahun_pelajaran_aktif &&
          w.semester === sekolah.semester_aktif
      ).forEach((w) => assigned.add(w.id_kelas));
    }
    return assigned.size > 0 ? Array.from(assigned) : [];
  }, [currentUserRecord, db.WALI_KELAS, sekolah.semester_aktif, sekolah.tahun_pelajaran_aktif]);

  const allowedSubjectIds = useMemo<string[] | null>(() => {
    if (
      !currentUserRecord ||
      currentUserRecord.peran === 'Administrator' ||
      currentUserRecord.peran === 'Wali Kelas'
    ) {
      return null;
    }
    const assigned = new Set<string>(splitIds(currentUserRecord.mapel_diampu_ids));
    if (currentUserRecord.id_guru) {
      const guru = db.GURU.find((g) => g.id_guru === currentUserRecord.id_guru);
      if (guru) {
        splitIds(guru.mapel_ids).forEach((id) => assigned.add(id));
      }
    }
    if (currentUserRecord.peran === 'Guru Mata Pelajaran / Wali Kelas') {
      return assigned.size > 0 ? Array.from(assigned) : null;
    }
    return assigned.size > 0 ? Array.from(assigned) : [];
  }, [currentUserRecord, db.GURU]);

  const persistDatabase = useCallback(async (nextDb: SchoolDatabase): Promise<void> => {
    await enqueueLocalWrite(async () => {
      await saveLocalDatabase(nextDb);
      dbRef.current = nextDb;
      setDb(nextDb);
    });
  }, []);

  const commitSheets = useCallback(
    async (
      updates: Partial<{ [K in SheetName]: SchoolDatabase[K] }>,
      log?: LogMeta,
      confirmOpts?: ConfirmOptions
    ): Promise<boolean> => {
      if (confirmOpts) {
        const accepted = await confirm(confirmOpts);
        if (!accepted) return false;
      }

      setIsMutating(true);
      try {
        const current = dbRef.current;
        const payload: Partial<{ [K in SheetName]: SchoolDatabase[K] }> = { ...updates };

        if (payload.PENGGUNA) {
          const existingById = new Map(current.PENGGUNA.map((u) => [u.id_pengguna, u]));
          payload.PENGGUNA = payload.PENGGUNA.map((u) => {
            const prev = existingById.get(u.id_pengguna);
            if (!prev) return u;
            return {
              ...u,
              password_hash: u.password_hash || prev.password_hash,
              password_salt: u.password_salt || prev.password_salt,
              recovery_hash: u.recovery_hash || prev.recovery_hash,
              recovery_salt: u.recovery_salt || prev.recovery_salt,
            };
          });
        }

        if (log) {
          const newLog: LogAktivitas = {
            id_log: generateUniqueId('LOG'),
            tanggal: todayISO(),
            waktu: formatTimeID(),
            email_pengguna: formatUserPrimaryId(currentUserRecord),
            nama_pengguna: currentUserRecord?.nama_lengkap || 'Pengguna',
            peran: currentUserRecord?.peran || 'Sistem',
            aktivitas: log.aktivitas,
            modul: log.modul,
            jenis_perubahan: log.jenis,
            detail: log.detail || '',
          };
          const currentLogs = payload.LOG_AKTIVITAS ?? current.LOG_AKTIVITAS;
          payload.LOG_AKTIVITAS = [newLog, ...currentLogs].slice(0, 1500);
        }

        const nextDb: SchoolDatabase = { ...current, ...payload };
        await persistDatabase(nextDb);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menyimpan data ke perangkat.';
        pushToast('error', msg);
        return false;
      } finally {
        setIsMutating(false);
      }
    },
    [confirm, currentUserRecord, persistDatabase, pushToast]
  );

  const initializeFirstSchool = useCallback(
    async (input: InitialSchoolInput): Promise<AuthActionResult> => {
      const schoolName = input.schoolName.trim();
      const adminName = input.adminName.trim();
      const email = normalizeEmail(input.email);
      const nip = input.nip.trim();
      const noHp = input.noHp.trim();
      const password = input.password;
      const recoveryCode = input.recoveryCode.trim();

      if (!schoolName || !adminName) {
        return { ok: false, error: 'Nama sekolah dan nama administrator wajib diisi.' };
      }
      if (!email && !nip && !noHp) {
        return {
          ok: false,
          error: 'Isi minimal salah satu identitas masuk: Email, NIP, atau Nomor HP.',
        };
      }
      if (email && !isValidEmailFormat(email)) {
        return { ok: false, error: 'Format alamat email tidak valid.' };
      }
      if (nip && normalizeNip(nip).length < 3) {
        return { ok: false, error: 'NIP minimal terdiri dari 3 karakter.' };
      }
      if (noHp && normalizePhone(noHp).length < 6) {
        return { ok: false, error: 'Nomor HP tidak valid.' };
      }
      if (password.length < 6) {
        return { ok: false, error: 'Kata sandi minimal 6 karakter.' };
      }
      if (recoveryCode.length < 6) {
        return { ok: false, error: 'Kode pemulihan darurat minimal 6 karakter.' };
      }
      if (dbRef.current.PENGGUNA.length > 0) {
        return { ok: false, error: 'Data sekolah sudah diinisialisasi pada perangkat ini.' };
      }

      setIsMutating(true);
      try {
        const [pw, rec] = await Promise.all([hashSecret(password), hashSecret(recoveryCode)]);
        const now = nowTimestampID();
        const initialSekolah: Sekolah = {
          ...createEmptySekolah(),
          nama_sekolah: schoolName,
          jenjang: input.jenjang,
          diperbarui_pada: now,
        };
        const initialSettings: AppSettings = {
          tahunPelajaranList: ['2024/2025', '2025/2026', '2026/2027', '2027/2028'],
          grading: { ...DEFAULT_GRADING_CONFIG },
          report: { ...DEFAULT_REPORT_CONFIG },
          terakhirBackup: '',
        };
        const adminUser: Pengguna = {
          id_pengguna: 'USR-0001',
          email,
          nip,
          nama_lengkap: adminName,
          peran: 'Administrator',
          status: 'Aktif',
          id_guru: '',
          no_hp: noHp,
          kelas_diampu_ids: '',
          mapel_diampu_ids: '',
          foto_url: '',
          password_hash: pw.hash,
          password_salt: pw.salt,
          recovery_hash: rec.hash,
          recovery_salt: rec.salt,
          terakhir_login: now,
          dibuat_pada: now,
          diperbarui_pada: now,
        };
        const initLog: LogAktivitas = {
          id_log: generateUniqueId('LOG'),
          tanggal: todayISO(),
          waktu: formatTimeID(),
          email_pengguna: formatUserPrimaryId(adminUser),
          nama_pengguna: adminName,
          peran: 'Administrator',
          aktivitas: 'Inisialisasi database lokal dan akun Administrator pertama',
          modul: 'Sistem',
          jenis_perubahan: 'Sistem',
          detail: `${schoolName} (${input.jenjang})`,
        };

        const nextDb: SchoolDatabase = {
          ...createEmptyDatabase(),
          SEKOLAH: [initialSekolah],
          PENGATURAN: serializeAppSettings(initialSettings),
          PENGGUNA: [adminUser],
          LOG_AKTIVITAS: [initLog],
        };

        await persistDatabase(nextDb);
        saveLocalSession(adminUser.id_pengguna, true);
        setSessionUserId(adminUser.id_pengguna);
        resetNavigation();
        pushToast('success', `Selamat datang, ${adminName}. Database lokal siap digunakan.`);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal membuat data awal di perangkat.',
        };
      } finally {
        setIsMutating(false);
      }
    },
    [persistDatabase, pushToast, resetNavigation]
  );

  const loginWithPassword = useCallback(
    async (
      identifierInput: string,
      password: string,
      remember: boolean
    ): Promise<AuthActionResult> => {
      const identifier = identifierInput.trim();
      if (!identifier || !password) {
        return { ok: false, error: 'Masukkan email, NIP, atau nomor HP beserta kata sandi.' };
      }
      const user = findUserByIdentifier(identifier, dbRef.current.PENGGUNA, dbRef.current.GURU);
      if (!user || !user.password_hash || !user.password_salt) {
        return { ok: false, error: 'Email, NIP, nomor HP, atau kata sandi tidak sesuai.' };
      }

      const valid = await verifySecret(password, user.password_hash, user.password_salt);
      if (!valid) {
        return { ok: false, error: 'Email, NIP, nomor HP, atau kata sandi tidak sesuai.' };
      }

      if (user.status === 'Menunggu Persetujuan') {
        return {
          ok: false,
          error: 'Akun Anda masih menunggu persetujuan Administrator sekolah sebelum dapat digunakan.',
        };
      }
      if (user.status !== 'Aktif') {
        return {
          ok: false,
          error: 'Akun Anda berstatus nonaktif. Hubungi Administrator sekolah.',
        };
      }

      const now = nowTimestampID();
      const updatedUsers = dbRef.current.PENGGUNA.map((u) =>
        u.id_pengguna === user.id_pengguna ? { ...u, terakhir_login: now } : u
      );
      const loginLog: LogAktivitas = {
        id_log: generateUniqueId('LOG'),
        tanggal: todayISO(),
        waktu: formatTimeID(),
        email_pengguna: formatUserPrimaryId(user),
        nama_pengguna: user.nama_lengkap,
        peran: user.peran,
        aktivitas: 'Masuk ke aplikasi',
        modul: 'Autentikasi',
        jenis_perubahan: 'Masuk',
        detail: identifier,
      };

      try {
        await persistDatabase({
          ...dbRef.current,
          PENGGUNA: updatedUsers,
          LOG_AKTIVITAS: [loginLog, ...dbRef.current.LOG_AKTIVITAS].slice(0, 1500),
        });
      } catch {
        // Login proceeds even if timestamp log write cannot complete
      }

      saveLocalSession(user.id_pengguna, remember);
      setSessionUserId(user.id_pengguna);
      resetNavigation();
      pushToast('success', `Selamat datang, ${user.nama_lengkap}.`);
      return { ok: true };
    },
    [persistDatabase, pushToast, resetNavigation]
  );

  const registerAccount = useCallback(
    async (
      namaLengkap: string,
      emailInput: string,
      nipInput: string,
      noHpInput: string,
      password: string,
      peran: RegistrableRole
    ): Promise<AuthActionResult> => {
      const name = namaLengkap.trim();
      const email = normalizeEmail(emailInput);
      const nip = nipInput.trim();
      const noHp = noHpInput.trim();

      if (!name) {
        return { ok: false, error: 'Nama lengkap wajib diisi.' };
      }
      if (!email && !nip && !noHp) {
        return {
          ok: false,
          error: 'Isi minimal salah satu identitas masuk: Email, NIP, atau Nomor HP.',
        };
      }
      if (email && !isValidEmailFormat(email)) {
        return { ok: false, error: 'Format alamat email tidak valid.' };
      }
      if (nip && normalizeNip(nip).length < 3) {
        return { ok: false, error: 'NIP minimal terdiri dari 3 karakter.' };
      }
      if (noHp && normalizePhone(noHp).length < 6) {
        return { ok: false, error: 'Nomor HP tidak valid.' };
      }
      if (password.length < 6) {
        return { ok: false, error: 'Kata sandi minimal 6 karakter.' };
      }
      const conflict = findIdentifierConflict(
        { email, nip, no_hp: noHp },
        dbRef.current.PENGGUNA
      );
      if (conflict) {
        return { ok: false, error: conflict };
      }

      setIsMutating(true);
      try {
        const pw = await hashSecret(password);
        const now = nowTimestampID();
        const newUser: Pengguna = {
          id_pengguna: generateNextId(
            'USR',
            dbRef.current.PENGGUNA.map((u) => u.id_pengguna)
          ),
          email,
          nip,
          nama_lengkap: name,
          peran,
          status: 'Menunggu Persetujuan',
          id_guru: '',
          no_hp: noHp,
          kelas_diampu_ids: '',
          mapel_diampu_ids: '',
          foto_url: '',
          password_hash: pw.hash,
          password_salt: pw.salt,
          recovery_hash: '',
          recovery_salt: '',
          terakhir_login: '',
          dibuat_pada: now,
          diperbarui_pada: now,
        };
        const primaryId = formatUserPrimaryId(newUser);
        const regLog: LogAktivitas = {
          id_log: generateUniqueId('LOG'),
          tanggal: todayISO(),
          waktu: formatTimeID(),
          email_pengguna: primaryId,
          nama_pengguna: name,
          peran,
          aktivitas: `Mengajukan pendaftaran akun (${peran})`,
          modul: 'Pengguna',
          jenis_perubahan: 'Tambah',
          detail: primaryId,
        };

        await persistDatabase({
          ...dbRef.current,
          PENGGUNA: [...dbRef.current.PENGGUNA, newUser],
          LOG_AKTIVITAS: [regLog, ...dbRef.current.LOG_AKTIVITAS].slice(0, 1500),
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal menyimpan pendaftaran akun.',
        };
      } finally {
        setIsMutating(false);
      }
    },
    [persistDatabase]
  );

  const resetPasswordWithRecovery = useCallback(
    async (
      identifierInput: string,
      recoveryCodeInput: string,
      newPassword: string
    ): Promise<AuthActionResult> => {
      const identifier = identifierInput.trim();
      const recoveryCode = recoveryCodeInput.trim();
      if (!identifier || !recoveryCode || !newPassword) {
        return {
          ok: false,
          error: 'Lengkapi email/NIP/nomor HP, kode pemulihan, dan kata sandi baru.',
        };
      }
      if (newPassword.length < 6) {
        return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
      }

      const user = findUserByIdentifier(identifier, dbRef.current.PENGGUNA, dbRef.current.GURU);
      if (!user || !user.recovery_hash || !user.recovery_salt) {
        return {
          ok: false,
          error:
            'Akun tidak ditemukan atau tidak memiliki kode pemulihan. Guru dan Wali Kelas dapat meminta Administrator mereset kata sandi.',
        };
      }

      const valid = await verifySecret(recoveryCode, user.recovery_hash, user.recovery_salt);
      if (!valid) {
        return { ok: false, error: 'Kode pemulihan darurat tidak sesuai.' };
      }

      setIsMutating(true);
      try {
        const pw = await hashSecret(newPassword);
        const now = nowTimestampID();
        const updatedUsers = dbRef.current.PENGGUNA.map((u) =>
          u.id_pengguna === user.id_pengguna
            ? { ...u, password_hash: pw.hash, password_salt: pw.salt, diperbarui_pada: now }
            : u
        );
        const primaryId = formatUserPrimaryId(user);
        const resetLog: LogAktivitas = {
          id_log: generateUniqueId('LOG'),
          tanggal: todayISO(),
          waktu: formatTimeID(),
          email_pengguna: primaryId,
          nama_pengguna: user.nama_lengkap,
          peran: user.peran,
          aktivitas: 'Mengatur ulang kata sandi menggunakan kode pemulihan',
          modul: 'Autentikasi',
          jenis_perubahan: 'Ubah',
          detail: primaryId,
        };
        await persistDatabase({
          ...dbRef.current,
          PENGGUNA: updatedUsers,
          LOG_AKTIVITAS: [resetLog, ...dbRef.current.LOG_AKTIVITAS].slice(0, 1500),
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal mengatur ulang kata sandi.',
        };
      } finally {
        setIsMutating(false);
      }
    },
    [persistDatabase]
  );

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<boolean> => {
      if (!currentUserRecord) return false;
      if (!currentPassword || newPassword.length < 6) {
        pushToast('error', 'Kata sandi baru minimal 6 karakter.');
        return false;
      }
      const valid = await verifySecret(
        currentPassword,
        currentUserRecord.password_hash,
        currentUserRecord.password_salt
      );
      if (!valid) {
        pushToast('error', 'Kata sandi saat ini tidak sesuai.');
        return false;
      }
      const pw = await hashSecret(newPassword);
      const updated = dbRef.current.PENGGUNA.map((u) =>
        u.id_pengguna === currentUserRecord.id_pengguna
          ? {
              ...u,
              password_hash: pw.hash,
              password_salt: pw.salt,
              diperbarui_pada: nowTimestampID(),
            }
          : u
      );
      const ok = await commitSheets(
        { PENGGUNA: updated },
        {
          aktivitas: 'Mengubah kata sandi akun sendiri',
          modul: 'Profil',
          jenis: 'Ubah',
          detail: formatUserPrimaryId(currentUserRecord),
        },
        {
          title: 'Ubah Kata Sandi',
          message: 'Kata sandi masuk akun Anda pada perangkat ini akan diperbarui.',
          confirmLabel: 'Simpan Kata Sandi',
          cancelLabel: 'Batal',
        }
      );
      if (ok) pushToast('success', 'Kata sandi berhasil diperbarui.');
      return ok;
    },
    [commitSheets, currentUserRecord, pushToast]
  );

  const signOut = useCallback(async () => {
    const ok = await confirm({
      title: 'Keluar dari Aplikasi',
      message: 'Sesi masuk Anda akan ditutup. Seluruh data tetap tersimpan aman di perangkat ini.',
      confirmLabel: 'Keluar',
      cancelLabel: 'Batal',
    });
    if (!ok) return;
    clearLocalSession();
    setSessionUserId(null);
    resetNavigation();
  }, [confirm, resetNavigation]);

  const saveSettings = useCallback(
    async (next: AppSettings, logDetail?: string, confirmOpts?: ConfirmOptions) => {
      const rows = serializeAppSettings(next);
      return commitSheets(
        { PENGATURAN: rows },
        {
          aktivitas: 'Memperbarui pengaturan aplikasi',
          modul: 'Pengaturan',
          jenis: 'Ubah',
          detail: logDetail || 'Konfigurasi sistem diperbarui',
        },
        confirmOpts
      );
    },
    [commitSheets]
  );

  const saveSchoolLogo = useCallback(
    async (file: File): Promise<boolean> => {
      if (isMutating) return false;
      if (file.type && !ALLOWED_LOGO_TYPES.includes(file.type.toLowerCase())) {
        pushToast('error', 'Format logo harus PNG, JPG, WEBP, atau SVG.');
        return false;
      }
      if (file.size > MAX_LOGO_BYTES) {
        pushToast('error', 'Ukuran file logo maksimal 2 MB.');
        return false;
      }

      const accepted = await confirm({
        title: sekolah.logo_file_id || logoRef.current ? 'Ganti Logo Sekolah' : 'Simpan Logo Sekolah',
        message: `Berkas "${file.name}" akan disimpan langsung di penyimpanan perangkat ini dan ditampilkan pada header serta kop laporan.`,
        confirmLabel: 'Simpan Logo',
        cancelLabel: 'Batal',
      });
      if (!accepted) return false;

      setIsMutating(true);
      try {
        const dataUrl = await fileToDataUrl(file);
        const logoId = await saveLocalLogo(dataUrl, file.name, file.type || 'image/png');
        const updatedSekolah: Sekolah = {
          ...sekolah,
          logo_file_id: logoId,
          logo_url: 'local://school_logo',
          diperbarui_pada: nowTimestampID(),
        };
        const newLog: LogAktivitas = {
          id_log: generateUniqueId('LOG'),
          tanggal: todayISO(),
          waktu: formatTimeID(),
          email_pengguna: formatUserPrimaryId(currentUserRecord),
          nama_pengguna: currentUserRecord?.nama_lengkap || 'Administrator',
          peran: currentUserRecord?.peran || 'Administrator',
          aktivitas: 'Menyimpan logo sekolah di penyimpanan perangkat',
          modul: 'Identitas Sekolah',
          jenis_perubahan: 'Ubah',
          detail: file.name,
        };
        await persistDatabase({
          ...dbRef.current,
          SEKOLAH: [updatedSekolah],
          LOG_AKTIVITAS: [newLog, ...dbRef.current.LOG_AKTIVITAS].slice(0, 1500),
        });
        logoRef.current = dataUrl;
        setLogoBlobUrl(dataUrl);
        pushToast('success', 'Logo sekolah berhasil disimpan di perangkat.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menyimpan logo sekolah.');
        return false;
      } finally {
        setIsMutating(false);
      }
    },
    [confirm, currentUserRecord, isMutating, persistDatabase, pushToast, sekolah]
  );

  const removeSchoolLogo = useCallback(async (): Promise<boolean> => {
    if ((!sekolah.logo_file_id && !logoRef.current) || isMutating) return false;
    const accepted = await confirm({
      title: 'Hapus Logo Sekolah',
      message: 'Logo sekolah akan dihapus dari penyimpanan perangkat ini dan kembali ke lambang standar.',
      confirmLabel: 'Hapus Logo',
      cancelLabel: 'Batal',
      variant: 'danger',
    });
    if (!accepted) return false;

    setIsMutating(true);
    try {
      await deleteLocalLogo();
      const updatedSekolah: Sekolah = {
        ...sekolah,
        logo_file_id: '',
        logo_url: '',
        diperbarui_pada: nowTimestampID(),
      };
      const newLog: LogAktivitas = {
        id_log: generateUniqueId('LOG'),
        tanggal: todayISO(),
        waktu: formatTimeID(),
        email_pengguna: formatUserPrimaryId(currentUserRecord),
        nama_pengguna: currentUserRecord?.nama_lengkap || 'Administrator',
        peran: currentUserRecord?.peran || 'Administrator',
        aktivitas: 'Menghapus logo sekolah dari perangkat',
        modul: 'Identitas Sekolah',
        jenis_perubahan: 'Hapus',
        detail: sekolah.logo_file_id || 'local_logo',
      };
      await persistDatabase({
        ...dbRef.current,
        SEKOLAH: [updatedSekolah],
        LOG_AKTIVITAS: [newLog, ...dbRef.current.LOG_AKTIVITAS].slice(0, 1500),
      });
      logoRef.current = null;
      setLogoBlobUrl(null);
      pushToast('success', 'Logo sekolah berhasil dihapus.');
      return true;
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus logo sekolah.');
      return false;
    } finally {
      setIsMutating(false);
    }
  }, [confirm, currentUserRecord, isMutating, persistDatabase, pushToast, sekolah]);

  const runLocalBackup = useCallback(async (): Promise<LocalBackupSummary | null> => {
    if (isMutating) return null;
    const accepted = await confirm({
      title: 'Simpan Cadangan di Perangkat',
      message:
        'Salinan lengkap seluruh 17 tabel data beserta logo sekolah akan disimpan sebagai titik pemulihan di penyimpanan perangkat ini.',
      confirmLabel: 'Simpan Cadangan',
      cancelLabel: 'Batal',
    });
    if (!accepted) return null;

    setIsMutating(true);
    try {
      const created = await createLocalBackup(dbRef.current, sekolah.nama_sekolah, logoRef.current);
      const stamp = `${formatDateID(todayISO())} ${formatTimeID()}`;
      const nextSettings: AppSettings = { ...settings, terakhirBackup: stamp };
      const rows = serializeAppSettings(nextSettings);
      const newLog: LogAktivitas = {
        id_log: generateUniqueId('LOG'),
        tanggal: todayISO(),
        waktu: formatTimeID(),
        email_pengguna: formatUserPrimaryId(currentUserRecord),
        nama_pengguna: currentUserRecord?.nama_lengkap || 'Administrator',
        peran: currentUserRecord?.peran || 'Administrator',
        aktivitas: 'Membuat cadangan data di perangkat',
        modul: 'Backup',
        jenis_perubahan: 'Backup',
        detail: created.name,
      };
      await persistDatabase({
        ...dbRef.current,
        PENGATURAN: rows,
        LOG_AKTIVITAS: [newLog, ...dbRef.current.LOG_AKTIVITAS].slice(0, 1500),
      });
      pushToast('success', `Cadangan "${created.name}" berhasil disimpan di perangkat.`);
      return created;
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal membuat cadangan.');
      return null;
    } finally {
      setIsMutating(false);
    }
  }, [confirm, currentUserRecord, isMutating, persistDatabase, pushToast, sekolah.nama_sekolah, settings]);

  const downloadCurrentJsonBackup = useCallback(async (): Promise<boolean> => {
    try {
      const { filename, json } = buildBackupPayload(
        dbRef.current,
        sekolah.nama_sekolah,
        logoRef.current
      );
      const res = await downloadJsonFile(filename, json);
      if (res.canceled) return false;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal mengunduh file cadangan JSON.');
        return false;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `File cadangan tersimpan di: ${res.location}`
          : `File cadangan "${filename}" mulai diunduh.`
      );
      return true;
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengunduh cadangan.');
      return false;
    }
  }, [pushToast, sekolah.nama_sekolah]);

  const exportSingleBackup = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const snapshot = await getLocalBackup(id);
        const { json } = buildBackupPayload(
          snapshot.data,
          snapshot.data.SEKOLAH[0]?.nama_sekolah || sekolah.nama_sekolah,
          snapshot.logoDataUrl
        );
        const res = await downloadJsonFile(snapshot.name, json);
        if (res.canceled) return false;
        if (!res.ok) {
          pushToast('error', res.error || 'Gagal mengunduh file cadangan JSON.');
          return false;
        }
        pushToast(
          'success',
          res.method === 'android' || res.method === 'desktop'
            ? `Cadangan tersimpan di: ${res.location}`
            : `Cadangan "${snapshot.name}" mulai diunduh.`
        );
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal mengunduh cadangan.');
        return false;
      }
    },
    [pushToast, sekolah.nama_sekolah]
  );

  const applyRestoredSnapshot = useCallback(
    async (
      restored: SchoolDatabase,
      restoredLogo: string | null,
      sourceLabel: string,
      preserveCurrentAdmin: boolean
    ) => {
      const nextDb: SchoolDatabase = { ...restored };
      if (preserveCurrentAdmin && currentUserRecord) {
        const curEmail = normalizeEmail(currentUserRecord.email);
        const curNip = normalizeNip(currentUserRecord.nip);
        const curPhone = normalizePhone(currentUserRecord.no_hp);
        const matched = nextDb.PENGGUNA.find(
          (u) =>
            u.id_pengguna === currentUserRecord.id_pengguna ||
            (Boolean(curEmail) && normalizeEmail(u.email) === curEmail) ||
            (Boolean(curNip) && normalizeNip(u.nip) === curNip) ||
            (Boolean(curPhone) && normalizePhone(u.no_hp) === curPhone)
        );
        if (!matched) {
          nextDb.PENGGUNA = [currentUserRecord, ...nextDb.PENGGUNA];
        } else if (matched.id_pengguna !== currentUserRecord.id_pengguna) {
          saveLocalSession(matched.id_pengguna, true);
          setSessionUserId(matched.id_pengguna);
        }
      }

      const newLog: LogAktivitas = {
        id_log: generateUniqueId('LOG'),
        tanggal: todayISO(),
        waktu: formatTimeID(),
        email_pengguna: formatUserPrimaryId(currentUserRecord),
        nama_pengguna: currentUserRecord?.nama_lengkap || 'Administrator',
        peran: currentUserRecord?.peran || 'Sistem',
        aktivitas: 'Memulihkan database dari cadangan',
        modul: 'Backup',
        jenis_perubahan: 'Backup',
        detail: sourceLabel,
      };
      nextDb.LOG_AKTIVITAS = [newLog, ...nextDb.LOG_AKTIVITAS].slice(0, 1500);

      if (restoredLogo) {
        await saveLocalLogo(restoredLogo, 'restored_logo', 'image/png');
        logoRef.current = restoredLogo;
        setLogoBlobUrl(restoredLogo);
      } else {
        await deleteLocalLogo();
        logoRef.current = null;
        setLogoBlobUrl(null);
      }

      await persistDatabase(nextDb);
    },
    [currentUserRecord, persistDatabase]
  );

  const restoreLocalBackup = useCallback(
    async (id: string, name: string): Promise<boolean> => {
      if (!isAdmin || isMutating) return false;
      const accepted = await confirm({
        title: 'Pulihkan Data dari Cadangan',
        message: `Seluruh isi 17 tabel data saat ini akan diganti dengan cadangan "${name}". Tindakan ini tidak dapat dibatalkan.`,
        details: [
          'Disarankan menyimpan atau mengunduh cadangan terbaru terlebih dahulu.',
          'Akun Administrator Anda tetap dipertahankan jika tidak terdapat di dalam arsip.',
        ],
        confirmLabel: 'Ya, Pulihkan Data',
        cancelLabel: 'Batal',
        variant: 'danger',
      });
      if (!accepted) return false;

      setIsMutating(true);
      try {
        const snapshot = await getLocalBackup(id);
        await applyRestoredSnapshot(snapshot.data, snapshot.logoDataUrl, name, true);
        pushToast('success', 'Data sekolah berhasil dipulihkan dari cadangan perangkat.');
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal memulihkan cadangan.');
        return false;
      } finally {
        setIsMutating(false);
      }
    },
    [applyRestoredSnapshot, confirm, isAdmin, isMutating, pushToast]
  );

  const removeLocalBackup = useCallback(
    async (id: string, name: string): Promise<boolean> => {
      if (!isAdmin || isMutating) return false;
      const accepted = await confirm({
        title: 'Hapus Arsip Cadangan',
        message: `Arsip cadangan "${name}" akan dihapus permanen dari penyimpanan perangkat.`,
        confirmLabel: 'Hapus Cadangan',
        cancelLabel: 'Batal',
        variant: 'danger',
      });
      if (!accepted) return false;

      setIsMutating(true);
      try {
        await deleteLocalBackup(id);
        pushToast('success', `Cadangan "${name}" telah dihapus.`);
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus cadangan.');
        return false;
      } finally {
        setIsMutating(false);
      }
    },
    [confirm, isAdmin, isMutating, pushToast]
  );

  const restoreFromJsonFile = useCallback(
    async (
      file: File,
      options?: { skipConfirm?: boolean; allowUnauthenticated?: boolean }
    ): Promise<boolean> => {
      if (!options?.allowUnauthenticated && !isAdmin) return false;
      if (isMutating) return false;

      try {
        const rawText = await file.text();
        const parsed = parseBackupJson(rawText);

        if (!options?.skipConfirm) {
          const accepted = await confirm({
            title: 'Pulihkan dari File JSON',
            message: `Seluruh data saat ini akan diganti dengan file "${file.name}" (${parsed.schoolName}).`,
            details: options?.allowUnauthenticated
              ? ['Setelah dipulihkan, masuk menggunakan email dan kata sandi yang tersimpan di dalam file cadangan.']
              : ['Akun Administrator Anda tetap dipertahankan jika belum tercantum dalam file cadangan.'],
            confirmLabel: 'Ya, Pulihkan File',
            cancelLabel: 'Batal',
            variant: 'danger',
          });
          if (!accepted) return false;
        }

        setIsMutating(true);
        await applyRestoredSnapshot(
          parsed.data,
          parsed.logoDataUrl,
          file.name,
          !options?.allowUnauthenticated
        );
        pushToast('success', `Data "${parsed.schoolName}" berhasil dipulihkan dari file JSON.`);
        return true;
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Gagal membaca file cadangan JSON.');
        return false;
      } finally {
        setIsMutating(false);
      }
    },
    [applyRestoredSnapshot, confirm, isAdmin, isMutating, pushToast]
  );

  const resetAllDeviceData = useCallback(async (): Promise<boolean> => {
    if (!isAdmin || isMutating) return false;
    const accepted = await confirm({
      title: 'Hapus Seluruh Data di Perangkat',
      message:
        'Semua 17 tabel data sekolah, logo, akun pengguna, log aktivitas, dan arsip cadangan lokal di browser ini akan dihapus permanen.',
      details: [
        'Pastikan Anda telah mengunduh file cadangan (.json) terlebih dahulu jika data masih dibutuhkan.',
        'Setelah dihapus, aplikasi akan kembali ke halaman pengaturan awal sekolah.',
      ],
      confirmLabel: 'Hapus Permanen',
      cancelLabel: 'Batal',
      variant: 'danger',
    });
    if (!accepted) return false;

    setIsMutating(true);
    try {
      await clearAllLocalData();
      clearLocalSession();
      const empty = createEmptyDatabase();
      dbRef.current = empty;
      setDb(empty);
      logoRef.current = null;
      setLogoBlobUrl(null);
      setSessionUserId(null);
      resetNavigation();
      pushToast('info', 'Seluruh data pada perangkat ini telah dihapus.');
      return true;
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal menghapus data perangkat.');
      return false;
    } finally {
      setIsMutating(false);
    }
  }, [confirm, isAdmin, isMutating, pushToast, resetNavigation]);

  const value: AppContextValue = {
    ready,
    needsInitialSetup,
    isAuthenticated,
    isMutating,
    db,
    sekolah,
    settings,
    logoBlobUrl,
    currentUserRecord,
    isAdmin,
    isWaliKelas,
    isGuruMapel,
    allowedClassIds,
    allowedSubjectIds,
    activePage,
    setActivePage,
    canGoBack,
    previousPage,
    goBack,
    initializeFirstSchool,
    loginWithPassword,
    registerAccount,
    resetPasswordWithRecovery,
    changeOwnPassword,
    signOut,
    commitSheets,
    saveSettings,
    saveSchoolLogo,
    removeSchoolLogo,
    runLocalBackup,
    downloadCurrentJsonBackup,
    exportSingleBackup,
    restoreLocalBackup,
    removeLocalBackup,
    restoreFromJsonFile,
    resetAllDeviceData,
    confirm,
    pendingConfirm,
    resolveConfirm,
    toasts,
    pushToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp harus digunakan di dalam AppProvider');
  return ctx;
}
