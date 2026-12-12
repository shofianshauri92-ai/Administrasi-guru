import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  HardDrive,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import {
  findIdentifierConflict,
  formatUserIdentifiers,
  formatUserPrimaryId,
  hashSecret,
  isValidEmailFormat,
  normalizeEmail,
  normalizeNip,
  normalizePhone,
} from '../../lib/auth';
import { buildDeleteClassesPayload } from '../../lib/classActions';
import { exportRowsToExcel } from '../../lib/exportUtils';
import {
  estimateStorageUsage,
  formatBytes,
  getActiveStorageEngine,
  listLocalBackups,
} from '../../lib/localDb';
import type {
  AccountStatus,
  ActiveStatus,
  GradingConfig,
  JenjangSekolah,
  Kelas,
  LocalBackupSummary,
  LogAktivitas,
  MataPelajaran,
  Pengguna,
  ReportConfig,
  SemesterType,
  UserRole,
} from '../../types';
import {
  formatDateID,
  generateNextId,
  joinIds,
  nowTimestampID,
  splitIds,
  todayISO,
} from '../../lib/utils';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';

type SettingsTab =
  | 'profil'
  | 'kelas'
  | 'mapel'
  | 'bobot'
  | 'pengguna'
  | 'laporan'
  | 'backup'
  | 'log';

const KELOMPOK_MAPEL = [
  'Mata Pelajaran Umum',
  'MIPA / Sains',
  'IPS / Humaniora',
  'Kejuruan / Produktif',
  'Pendidikan Agama (MA)',
  'Muatan Lokal',
  'Pilihan / Proyek',
];

export const PengaturanPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    logoBlobUrl,
    currentUserRecord,
    isAdmin,
    isMutating,
    commitSheets,
    saveSettings,
    changeOwnPassword,
    runLocalBackup,
    downloadCurrentJsonBackup,
    exportSingleBackup,
    restoreLocalBackup,
    removeLocalBackup,
    restoreFromJsonFile,
    resetAllDeviceData,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<SettingsTab>('profil');

  // Profile form
  const [profileName, setProfileName] = useState(currentUserRecord?.nama_lengkap || '');
  const [profileEmail, setProfileEmail] = useState(currentUserRecord?.email || '');
  const [profileNip, setProfileNip] = useState(currentUserRecord?.nip || '');
  const [profilePhone, setProfilePhone] = useState(currentUserRecord?.no_hp || '');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  useEffect(() => {
    setProfileName(currentUserRecord?.nama_lengkap || '');
    setProfileEmail(currentUserRecord?.email || '');
    setProfileNip(currentUserRecord?.nip || '');
    setProfilePhone(currentUserRecord?.no_hp || '');
  }, [currentUserRecord]);

  // Academic year input
  const [newTahun, setNewTahun] = useState('');

  // Kelas modal
  const [kelasModal, setKelasModal] = useState(false);
  const [editingKelas, setEditingKelas] = useState<Kelas | null>(null);
  const [kelasForm, setKelasForm] = useState<Kelas>({
    id_kelas: '',
    nama_kelas: '',
    tingkat: 'X',
    jurusan: '',
    jenjang: sekolah.jenjang,
    tahun_pelajaran: sekolah.tahun_pelajaran_aktif,
    kapasitas: '36',
    status: 'Aktif',
    dibuat_pada: '',
    diperbarui_pada: '',
  });

  // Mapel modal
  const [mapelModal, setMapelModal] = useState(false);
  const [editingMapel, setEditingMapel] = useState<MataPelajaran | null>(null);
  const [mapelForm, setMapelForm] = useState<MataPelajaran>({
    id_mapel: '',
    kode_mapel: '',
    nama_mapel: '',
    kelompok: KELOMPOK_MAPEL[0],
    kkm: '',
    status: 'Aktif',
    dibuat_pada: '',
    diperbarui_pada: '',
  });

  // Grading config form
  const [grading, setGrading] = useState<GradingConfig>(settings.grading);
  useEffect(() => setGrading(settings.grading), [settings.grading]);

  // Report config form
  const [reportCfg, setReportCfg] = useState<ReportConfig>(settings.report);
  useEffect(() => setReportCfg(settings.report), [settings.report]);

  // User modal
  const [userModal, setUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<Pengguna | null>(null);
  const [userPassword, setUserPassword] = useState('');
  const [userRecovery, setUserRecovery] = useState('');
  const [userForm, setUserForm] = useState<Pengguna>({
    id_pengguna: '',
    email: '',
    nip: '',
    nama_lengkap: '',
    peran: 'Guru Mata Pelajaran',
    status: 'Aktif',
    id_guru: '',
    no_hp: '',
    kelas_diampu_ids: '',
    mapel_diampu_ids: '',
    foto_url: '',
    password_hash: '',
    password_salt: '',
    recovery_hash: '',
    recovery_salt: '',
    terakhir_login: '',
    dibuat_pada: '',
    diperbarui_pada: '',
  });

  // Local device backups & usage
  const [backups, setBackups] = useState<LocalBackupSummary[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    usedBytes: number;
    quotaBytes: number | null;
    totalRecords: number;
  }>({ usedBytes: 0, quotaBytes: null, totalRecords: 0 });
  const restoreFileRef = useRef<HTMLInputElement>(null);

  // Activity log filter
  const [logJenis, setLogJenis] = useState('');

  const loadStorageOverview = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const [items, usage] = await Promise.all([
        listLocalBackups(),
        estimateStorageUsage(db, logoBlobUrl),
      ]);
      setBackups(items);
      setStorageInfo(usage);
    } catch {
      setBackups([]);
    } finally {
      setLoadingBackups(false);
    }
  }, [db, logoBlobUrl]);

  useEffect(() => {
    if (tab === 'backup' && isAdmin) {
      void loadStorageOverview();
    }
  }, [tab, isAdmin, loadStorageOverview]);

  const allTabs: Array<{ id: SettingsTab; label: string; adminOnly?: boolean }> = [
    { id: 'profil', label: 'Profil Saya' },
    { id: 'kelas', label: 'Kelas & Akademik', adminOnly: true },
    { id: 'mapel', label: 'Mata Pelajaran', adminOnly: true },
    { id: 'bobot', label: 'Bobot & KKTP', adminOnly: true },
    { id: 'pengguna', label: 'Pengguna & Akses', adminOnly: true },
    { id: 'laporan', label: 'Format Laporan', adminOnly: true },
    { id: 'backup', label: 'Penyimpanan & Backup', adminOnly: true },
    { id: 'log', label: 'Log Aktivitas', adminOnly: true },
  ];
  const tabs = allTabs.filter((t) => !t.adminOnly || isAdmin);

  const pendingUsersCount = db.PENGGUNA.filter((u) => u.status === 'Menunggu Persetujuan').length;

  // Profile Save
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserRecord || !profileName.trim()) return;
    const nextEmail = isAdmin ? normalizeEmail(profileEmail) : currentUserRecord.email;
    const nextNip = isAdmin ? profileNip.trim() : currentUserRecord.nip;
    const nextPhone = profilePhone.trim();

    if (!nextEmail && !nextNip && !nextPhone) {
      pushToast('error', 'Minimal satu identitas masuk (Email, NIP, atau Nomor HP) harus terisi.');
      return;
    }
    if (nextEmail && !isValidEmailFormat(nextEmail)) {
      pushToast('error', 'Format alamat email tidak valid.');
      return;
    }
    if (nextNip && normalizeNip(nextNip).length < 3) {
      pushToast('error', 'NIP minimal terdiri dari 3 karakter.');
      return;
    }
    if (nextPhone && normalizePhone(nextPhone).length < 6) {
      pushToast('error', 'Nomor HP tidak valid.');
      return;
    }
    const conflict = findIdentifierConflict(
      { email: nextEmail, nip: nextNip, no_hp: nextPhone },
      db.PENGGUNA,
      currentUserRecord.id_pengguna
    );
    if (conflict) {
      pushToast('error', conflict);
      return;
    }

    const updatedRecord: Pengguna = {
      ...currentUserRecord,
      nama_lengkap: profileName.trim(),
      email: nextEmail,
      nip: nextNip,
      no_hp: nextPhone,
      diperbarui_pada: nowTimestampID(),
    };
    const next = db.PENGGUNA.map((u) =>
      u.id_pengguna === currentUserRecord.id_pengguna ? updatedRecord : u
    );
    const ok = await commitSheets(
      { PENGGUNA: next },
      {
        aktivitas: 'Memperbarui profil pribadi',
        modul: 'Profil',
        jenis: 'Ubah',
        detail: formatUserPrimaryId(updatedRecord),
      },
      {
        title: 'Simpan Profil Pengguna',
        message: 'Perubahan informasi profil Anda akan disimpan di penyimpanan perangkat.',
        confirmLabel: 'Simpan Profil',
      }
    );
    if (ok) pushToast('success', 'Profil berhasil diperbarui.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw.length < 6) {
      pushToast('error', 'Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPw !== confirmPw) {
      pushToast('error', 'Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    const ok = await changeOwnPassword(currentPw, newPw);
    if (ok) {
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    }
  };

  // Academic year add & activate
  const handleAddTahun = async () => {
    const clean = newTahun.trim();
    if (!/^\d{4}\/\d{4}$/.test(clean)) {
      pushToast('error', 'Gunakan format tahun pelajaran YYYY/YYYY, misalnya 2027/2028.');
      return;
    }
    if (settings.tahunPelajaranList.includes(clean)) {
      pushToast('info', 'Tahun pelajaran tersebut sudah ada.');
      return;
    }
    const ok = await saveSettings(
      { ...settings, tahunPelajaranList: [...settings.tahunPelajaranList, clean].sort() },
      `Menambah tahun pelajaran ${clean}`,
      {
        title: 'Tambah Tahun Pelajaran',
        message: `Tambahkan tahun pelajaran "${clean}" ke daftar pengaturan sekolah?`,
        confirmLabel: 'Tambahkan',
      }
    );
    if (ok) {
      setNewTahun('');
      pushToast('success', `Tahun pelajaran ${clean} ditambahkan.`);
    }
  };

  const handleSwitchActivePeriod = async (tp: string, sem: SemesterType) => {
    const ok = await commitSheets(
      {
        SEKOLAH: [
          {
            ...sekolah,
            tahun_pelajaran_aktif: tp,
            semester_aktif: sem,
            diperbarui_pada: nowTimestampID(),
          },
        ],
      },
      {
        aktivitas: `Mengubah periode aktif ke ${tp} (${sem})`,
        modul: 'Pengaturan',
        jenis: 'Ubah',
      },
      {
        title: 'Ubah Periode Akademik Aktif',
        message: `Tetapkan Tahun Pelajaran ${tp} Semester ${sem} sebagai periode aktif di seluruh aplikasi?`,
        confirmLabel: 'Terapkan',
      }
    );
    if (ok) pushToast('success', `Periode aktif diubah ke ${tp} Semester ${sem}.`);
  };

  // Kelas CRUD
  const openAddKelas = () => {
    const now = nowTimestampID();
    setEditingKelas(null);
    setKelasForm({
      id_kelas: generateNextId(
        'KLS',
        db.KELAS.map((k) => k.id_kelas)
      ),
      nama_kelas: '',
      tingkat: 'X',
      jurusan: '',
      jenjang: sekolah.jenjang,
      tahun_pelajaran: sekolah.tahun_pelajaran_aktif,
      kapasitas: '36',
      status: 'Aktif',
      dibuat_pada: now,
      diperbarui_pada: now,
    });
    setKelasModal(true);
  };

  const handleSaveKelas = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = kelasForm.nama_kelas.trim();
    if (!clean) return;
    const duplicate = db.KELAS.find(
      (k) =>
        k.id_kelas !== editingKelas?.id_kelas &&
        k.tahun_pelajaran === kelasForm.tahun_pelajaran &&
        k.nama_kelas.trim().toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      pushToast(
        'error',
        `Kelas "${clean}" sudah terdaftar pada Tahun Pelajaran ${kelasForm.tahun_pelajaran}.`
      );
      return;
    }
    const record: Kelas = { ...kelasForm, nama_kelas: clean, jurusan: kelasForm.jurusan.trim(), diperbarui_pada: nowTimestampID() };
    const next = editingKelas
      ? db.KELAS.map((k) => (k.id_kelas === editingKelas.id_kelas ? record : k))
      : [...db.KELAS, record];
    const ok = await commitSheets(
      { KELAS: next },
      {
        aktivitas: editingKelas ? `Mengubah kelas ${clean}` : `Menambah kelas ${clean}`,
        modul: 'Kelas',
        jenis: editingKelas ? 'Ubah' : 'Tambah',
        detail: `${record.jenjang} Tingkat ${record.tingkat} · ${record.tahun_pelajaran}`,
      },
      {
        title: editingKelas ? 'Simpan Perubahan Kelas' : 'Tambah Kelas Baru',
        message: `Simpan rombongan belajar "${clean}" ke data kelas perangkat?`,
        confirmLabel: 'Simpan',
      }
    );
    if (ok) {
      setKelasModal(false);
      pushToast('success', 'Data kelas berhasil disimpan.');
    }
  };

  const handleDeleteKelas = async (row: Kelas) => {
    const { updates, affectedStudents, confirmOptions } = buildDeleteClassesPayload(db, [row]);
    const ok = await commitSheets(
      updates,
      {
        aktivitas: `Menghapus kelas ${row.nama_kelas}`,
        modul: 'Kelas',
        jenis: 'Hapus',
        detail:
          affectedStudents > 0 ? `${affectedStudents} siswa dilepaskan dari kelas` : row.id_kelas,
      },
      confirmOptions
    );
    if (ok) pushToast('success', `Kelas ${row.nama_kelas} berhasil dihapus.`);
  };

  // Mapel CRUD
  const openAddMapel = () => {
    const now = nowTimestampID();
    setEditingMapel(null);
    setMapelForm({
      id_mapel: generateNextId(
        'MPL',
        db.MATA_PELAJARAN.map((m) => m.id_mapel)
      ),
      kode_mapel: '',
      nama_mapel: '',
      kelompok: KELOMPOK_MAPEL[0],
      kkm: '',
      status: 'Aktif',
      dibuat_pada: now,
      diperbarui_pada: now,
    });
    setMapelModal(true);
  };

  const handleSaveMapel = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = mapelForm.nama_mapel.trim();
    if (!clean) return;
    const record: MataPelajaran = {
      ...mapelForm,
      kode_mapel: mapelForm.kode_mapel.trim().toUpperCase(),
      nama_mapel: clean,
      diperbarui_pada: nowTimestampID(),
    };
    const next = editingMapel
      ? db.MATA_PELAJARAN.map((m) => (m.id_mapel === editingMapel.id_mapel ? record : m))
      : [...db.MATA_PELAJARAN, record];
    const ok = await commitSheets(
      { MATA_PELAJARAN: next },
      {
        aktivitas: editingMapel ? `Mengubah mapel ${clean}` : `Menambah mapel ${clean}`,
        modul: 'Mata Pelajaran',
        jenis: editingMapel ? 'Ubah' : 'Tambah',
        detail: record.kode_mapel || record.id_mapel,
      },
      {
        title: editingMapel ? 'Simpan Perubahan Mapel' : 'Tambah Mata Pelajaran',
        message: `Simpan mata pelajaran "${clean}" ke data aplikasi?`,
        confirmLabel: 'Simpan',
      }
    );
    if (ok) {
      setMapelModal(false);
      pushToast('success', 'Mata pelajaran berhasil disimpan.');
    }
  };

  const handleDeleteMapel = async (row: MataPelajaran) => {
    const ok = await commitSheets(
      { MATA_PELAJARAN: db.MATA_PELAJARAN.filter((m) => m.id_mapel !== row.id_mapel) },
      { aktivitas: `Menghapus mapel ${row.nama_mapel}`, modul: 'Mata Pelajaran', jenis: 'Hapus', detail: row.id_mapel },
      {
        title: 'Hapus Mata Pelajaran',
        message: `Hapus "${row.nama_mapel}" dari daftar mata pelajaran?`,
        confirmLabel: 'Hapus',
        variant: 'danger',
      }
    );
    if (ok) pushToast('success', 'Mata pelajaran dihapus.');
  };

  // Grading config save
  const totalBobot =
    Number(grading.bobotHarian || 0) +
    Number(grading.bobotTugas || 0) +
    Number(grading.bobotPsat || 0) +
    Number(grading.bobotAsas || 0) +
    (grading.aktifkanLainnya ? Number(grading.bobotLainnya || 0) : 0);

  const handleSaveGrading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalBobot !== 100) {
      pushToast('error', `Total bobot komponen harus tepat 100% (saat ini ${totalBobot}%).`);
      return;
    }
    if (grading.nilaiMin >= grading.nilaiMax) {
      pushToast('error', 'Nilai minimum harus lebih kecil dari nilai maksimum.');
      return;
    }
    if (grading.kkmDefault < grading.nilaiMin || grading.kkmDefault > grading.nilaiMax) {
      pushToast(
        'error',
        `${grading.istilahKetuntasan} default harus berada di antara ${grading.nilaiMin} dan ${grading.nilaiMax}.`
      );
      return;
    }
    if (
      grading.batasA > grading.nilaiMax ||
      grading.batasC < grading.nilaiMin ||
      grading.batasA < grading.batasB ||
      grading.batasB < grading.batasC
    ) {
      pushToast(
        'error',
        `Urutan batas predikat harus valid (Batas A >= Batas B >= Batas C) dan berada dalam rentang ${grading.nilaiMin}–${grading.nilaiMax}.`
      );
      return;
    }
    const verified: GradingConfig = { ...grading, sudahDikonfigurasi: true };
    const ok = await saveSettings(
      { ...settings, grading: verified },
      `Bobot ${grading.bobotHarian}/${grading.bobotTugas}/${grading.bobotPsat}/${grading.bobotAsas}${
        grading.aktifkanLainnya ? `/${grading.bobotLainnya}` : ''
      } · ${grading.istilahKetuntasan} ${grading.kkmDefault}`,
      {
        title: 'Simpan Kebijakan Penilaian',
        message: `Bobot penilaian (total 100%) dan ${grading.istilahKetuntasan} acuan (${grading.kkmDefault}) akan diterapkan pada perhitungan nilai akhir.`,
        confirmLabel: 'Simpan Kebijakan',
      }
    );
    if (ok) pushToast('success', 'Bobot penilaian dan kriteria ketuntasan berhasil disimpan.');
  };

  // Report config save
  const handleSaveReportCfg = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await saveSettings(
      { ...settings, report: reportCfg },
      'Memperbarui format cetak laporan A4',
      {
        title: 'Simpan Format Laporan',
        message: 'Pengaturan tampilan cetak laporan A4 akan disimpan di penyimpanan perangkat.',
        confirmLabel: 'Simpan',
      }
    );
    if (ok) pushToast('success', 'Format laporan berhasil disimpan.');
  };

  // Users CRUD
  const openAddUser = () => {
    const now = nowTimestampID();
    setEditingUser(null);
    setUserPassword('');
    setUserRecovery('');
    setUserForm({
      id_pengguna: generateNextId(
        'USR',
        db.PENGGUNA.map((u) => u.id_pengguna)
      ),
      email: '',
      nip: '',
      nama_lengkap: '',
      peran: 'Guru Mata Pelajaran',
      status: 'Aktif',
      id_guru: '',
      no_hp: '',
      kelas_diampu_ids: '',
      mapel_diampu_ids: '',
      foto_url: '',
      password_hash: '',
      password_salt: '',
      recovery_hash: '',
      recovery_salt: '',
      terakhir_login: '',
      dibuat_pada: now,
      diperbarui_pada: now,
    });
    setUserModal(true);
  };

  const handleLinkGuruChange = (guruId: string) => {
    const guru = db.GURU.find((g) => g.id_guru === guruId);
    setUserForm((prev) => ({
      ...prev,
      id_guru: guruId,
      nama_lengkap: prev.nama_lengkap.trim() ? prev.nama_lengkap : guru?.nama_lengkap || '',
      email: prev.email.trim() ? prev.email : guru?.email || '',
      nip: prev.nip.trim() ? prev.nip : guru?.nip || '',
      no_hp: prev.no_hp.trim() ? prev.no_hp : guru?.no_hp || '',
      mapel_diampu_ids: prev.mapel_diampu_ids.trim() ? prev.mapel_diampu_ids : guru?.mapel_ids || '',
    }));
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = userForm.nama_lengkap.trim();
    const cleanEmail = normalizeEmail(userForm.email);
    const cleanNip = userForm.nip.trim();
    const cleanPhone = userForm.no_hp.trim();

    if (!cleanName) {
      pushToast('error', 'Nama lengkap pengguna wajib diisi.');
      return;
    }
    if (!cleanEmail && !cleanNip && !cleanPhone) {
      pushToast('error', 'Isi minimal salah satu identitas masuk: Email, NIP, atau Nomor HP.');
      return;
    }
    if (cleanEmail && !isValidEmailFormat(cleanEmail)) {
      pushToast('error', 'Format alamat email tidak valid.');
      return;
    }
    if (cleanNip && normalizeNip(cleanNip).length < 3) {
      pushToast('error', 'NIP minimal terdiri dari 3 karakter.');
      return;
    }
    if (cleanPhone && normalizePhone(cleanPhone).length < 6) {
      pushToast('error', 'Nomor HP tidak valid.');
      return;
    }
    const conflict = findIdentifierConflict(
      { email: cleanEmail, nip: cleanNip, no_hp: cleanPhone },
      db.PENGGUNA,
      userForm.id_pengguna
    );
    if (conflict) {
      pushToast('error', conflict);
      return;
    }
    if (!editingUser && userPassword.length < 6) {
      pushToast('error', 'Kata sandi awal minimal 6 karakter.');
      return;
    }
    if (editingUser && userPassword.length > 0 && userPassword.length < 6) {
      pushToast('error', 'Kata sandi baru minimal 6 karakter.');
      return;
    }
    const cleanRecovery = userRecovery.trim();
    if (cleanRecovery.length > 0 && cleanRecovery.length < 6) {
      pushToast('error', 'Kode pemulihan darurat minimal 6 karakter.');
      return;
    }

    let password_hash = editingUser ? editingUser.password_hash : userForm.password_hash;
    let password_salt = editingUser ? editingUser.password_salt : userForm.password_salt;
    let recovery_hash = editingUser ? editingUser.recovery_hash : userForm.recovery_hash;
    let recovery_salt = editingUser ? editingUser.recovery_salt : userForm.recovery_salt;

    if (userPassword.length >= 6) {
      const hashed = await hashSecret(userPassword);
      password_hash = hashed.hash;
      password_salt = hashed.salt;
    }
    if (cleanRecovery.length >= 6) {
      const hashedRec = await hashSecret(cleanRecovery);
      recovery_hash = hashedRec.hash;
      recovery_salt = hashedRec.salt;
    }

    const record: Pengguna = {
      ...userForm,
      email: cleanEmail,
      nip: cleanNip,
      no_hp: cleanPhone,
      nama_lengkap: cleanName,
      password_hash,
      password_salt,
      recovery_hash,
      recovery_salt,
      diperbarui_pada: nowTimestampID(),
    };
    const primaryId = formatUserPrimaryId(record);
    const next = editingUser
      ? db.PENGGUNA.map((u) => (u.id_pengguna === editingUser.id_pengguna ? record : u))
      : [...db.PENGGUNA, record];
    const ok = await commitSheets(
      { PENGGUNA: next },
      {
        aktivitas: editingUser ? `Mengubah akun ${primaryId}` : `Menambah akun ${primaryId}`,
        modul: 'Pengguna',
        jenis: editingUser ? 'Ubah' : 'Tambah',
        detail: `${record.peran} · ${record.status}${userPassword ? ' · kata sandi diperbarui' : ''}`,
      },
      {
        title: editingUser ? 'Simpan Perubahan Akun' : 'Tambah Akun Pengguna',
        message: `Akun "${cleanName}" (${primaryId} · ${record.peran}, status ${record.status}) akan disimpan di penyimpanan perangkat.`,
        confirmLabel: 'Simpan',
      }
    );
    if (ok) {
      setUserModal(false);
      setUserPassword('');
      setUserRecovery('');
      pushToast('success', 'Data pengguna berhasil disimpan.');
    }
  };

  const handleQuickUserStatus = async (row: Pengguna, status: AccountStatus) => {
    if (row.id_pengguna === currentUserRecord?.id_pengguna && status !== 'Aktif') {
      pushToast('error', 'Anda tidak dapat menonaktifkan akun Administrator sendiri.');
      return;
    }
    const primaryId = formatUserPrimaryId(row);
    const next = db.PENGGUNA.map((u) =>
      u.id_pengguna === row.id_pengguna ? { ...u, status, diperbarui_pada: nowTimestampID() } : u
    );
    const ok = await commitSheets(
      { PENGGUNA: next },
      {
        aktivitas: `Mengubah status ${primaryId} menjadi ${status}`,
        modul: 'Pengguna',
        jenis: 'Ubah',
      },
      {
        title: status === 'Aktif' ? 'Setujui / Aktifkan Akun' : 'Nonaktifkan Akun',
        message: `Ubah status akun "${row.nama_lengkap}" (${primaryId}) menjadi ${status}?`,
        confirmLabel: status === 'Aktif' ? 'Aktifkan' : 'Nonaktifkan',
        variant: status === 'Nonaktif' ? 'danger' : 'primary',
      }
    );
    if (ok) pushToast('success', `Status akun diperbarui menjadi ${status}.`);
  };

  const toggleUserScope = (field: 'kelas_diampu_ids' | 'mapel_diampu_ids', id: string) => {
    const set = new Set(splitIds(userForm[field]));
    if (set.has(id)) set.delete(id);
    else set.add(id);
    setUserForm((prev) => ({ ...prev, [field]: joinIds(Array.from(set)) }));
  };

  const handleImportJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ok = await restoreFromJsonFile(file);
    if (ok) void loadStorageOverview();
  };

  const filteredLogs = useMemo(() => {
    if (!logJenis) return db.LOG_AKTIVITAS;
    return db.LOG_AKTIVITAS.filter((l) => l.jenis_perubahan === logJenis);
  }, [db.LOG_AKTIVITAS, logJenis]);

  const logColumns: ColumnDef<LogAktivitas>[] = [
    {
      key: 'tanggal',
      header: 'Waktu',
      sortable: true,
      sortValue: (r) => `${r.tanggal} ${r.waktu}`,
      className: 'font-mono text-xs tabular-nums whitespace-nowrap',
      render: (r) => `${formatDateID(r.tanggal)} ${r.waktu}`,
    },
    {
      key: 'nama_pengguna',
      header: 'Pengguna',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-[#0F2744]">{r.nama_pengguna}</p>
          <p className="text-slate-500">{r.peran}</p>
        </div>
      ),
    },
    {
      key: 'modul',
      header: 'Modul',
      sortable: true,
      className: 'text-xs whitespace-nowrap',
      render: (r) => r.modul,
    },
    {
      key: 'jenis_perubahan',
      header: 'Jenis',
      sortable: true,
      className: 'text-xs font-semibold whitespace-nowrap',
      render: (r) => r.jenis_perubahan,
    },
    {
      key: 'aktivitas',
      header: 'Aktivitas & Detail',
      render: (r) => (
        <div className="text-xs">
          <p className="text-slate-800">{r.aktivitas}</p>
          {r.detail && <p className="text-slate-500">{r.detail}</p>}
        </div>
      ),
    },
  ];

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Pengaturan & Profil</h1>
        <p className="mt-0.5 text-sm text-slate-500">
          {isAdmin
            ? 'Kelola rombongan belajar, mata pelajaran, bobot nilai, hak akses pengguna, penyimpanan perangkat, cadangan JSON, dan log aktivitas.'
            : 'Kelola informasi profil dan kata sandi akun Anda.'}
        </p>
      </div>

      <div className="overflow-x-auto">
        <div className="inline-flex gap-1 rounded-lg bg-slate-200/70 p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-9 rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-[#0F2744] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F2744]'
              }`}
            >
              {t.label}
              {t.id === 'pengguna' && pendingUsersCount > 0 ? ` (${pendingUsersCount})` : ''}
            </button>
          ))}
        </div>
      </div>

      {/* 1. PROFIL SAYA */}
      {tab === 'profil' && currentUserRecord && (
        <div className="max-w-xl space-y-6">
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-[#0F2744]">Informasi Profil</h2>
              <p className="text-xs text-slate-500">
                Peran: {currentUserRecord.peran} · Status: {currentUserRecord.status}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nama Lengkap</label>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                disabled={!isAdmin}
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                placeholder="nama@sekolah.sch.id"
                className={
                  isAdmin
                    ? inputCls
                    : 'mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-600'
                }
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">NIP</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={profileNip}
                  onChange={(e) => setProfileNip(e.target.value)}
                  placeholder="Nomor Induk Pegawai"
                  className={
                    isAdmin
                      ? `${inputCls} font-mono tabular-nums`
                      : 'mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-mono tabular-nums text-slate-600'
                  }
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nomor HP</label>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Email, NIP, dan Nomor HP yang terisi dapat digunakan untuk masuk ke aplikasi.
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isMutating}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap"
              >
                {isMutating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>Simpan Profil</span>
              </button>
            </div>
          </form>

          <form
            onSubmit={(e) => void handleChangePassword(e)}
            className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-[#0F2744]">Ubah Kata Sandi</h2>
              <p className="text-xs text-slate-500">
                Kata sandi disimpan terenkripsi menggunakan hash PBKDF2 SHA-256 pada perangkat ini.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Kata Sandi Saat Ini
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Kata Sandi Baru
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Konfirmasi Kata Sandi
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  className={inputCls}
                />
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={isMutating}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#0F2744] bg-white px-5 text-sm font-semibold text-[#0F2744] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <KeyRound className="h-4 w-4" />
                <span>Perbarui Kata Sandi</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 2. KELAS & AKADEMIK */}
      {tab === 'kelas' && isAdmin && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-[#0F2744]">Tahun Pelajaran & Semester Aktif</h2>
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Tahun Aktif</label>
                <select
                  value={sekolah.tahun_pelajaran_aktif}
                  onChange={(e) => void handleSwitchActivePeriod(e.target.value, sekolah.semester_aktif)}
                  className="mt-1 h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
                >
                  {Array.from(new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])).map(
                    (tp) => (
                      <option key={tp} value={tp}>
                        {tp}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Semester Aktif</label>
                <select
                  value={sekolah.semester_aktif}
                  onChange={(e) =>
                    void handleSwitchActivePeriod(
                      sekolah.tahun_pelajaran_aktif,
                      e.target.value as SemesterType
                    )
                  }
                  className="mt-1 h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div className="flex items-end gap-2 sm:ml-auto">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Tambah Tahun Pelajaran
                  </label>
                  <input
                    type="text"
                    value={newTahun}
                    onChange={(e) => setNewTahun(e.target.value)}
                    placeholder="2028/2029"
                    className="mt-1 h-10 w-36 rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => void handleAddTahun()}
                  className="h-10 rounded-lg border border-[#0F2744] bg-white px-4 text-xs font-semibold text-[#0F2744] hover:bg-slate-50 whitespace-nowrap"
                >
                  Tambah
                </button>
              </div>
            </div>
          </section>

          <DataTable
            data={db.KELAS}
            rowKey={(r) => r.id_kelas}
            searchPlaceholder="Cari kelas atau jurusan..."
            searchFilter={(r, q) =>
              [r.nama_kelas, r.tingkat, r.jurusan, r.tahun_pelajaran].join(' ').toLowerCase().includes(q)
            }
            actions={
              <button
                type="button"
                onClick={openAddKelas}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Kelas</span>
              </button>
            }
            columns={[
              { key: 'nama_kelas', header: 'Nama Kelas', sortable: true, render: (r) => <span className="font-semibold text-[#0F2744]">{r.nama_kelas}</span> },
              { key: 'jenjang', header: 'Jenjang', sortable: true, render: (r) => r.jenjang },
              { key: 'tingkat', header: 'Tingkat', sortable: true, align: 'center', render: (r) => r.tingkat },
              { key: 'jurusan', header: 'Jurusan / Program', render: (r) => r.jurusan || '-' },
              { key: 'tahun_pelajaran', header: 'Tahun Pelajaran', sortable: true, className: 'font-mono text-xs tabular-nums', render: (r) => r.tahun_pelajaran },
              {
                key: 'kapasitas',
                header: 'Siswa / Kap.',
                align: 'right',
                className: 'font-mono text-xs tabular-nums',
                render: (r) => `${db.SISWA.filter((s) => s.id_kelas === r.id_kelas && s.status === 'Aktif').length} / ${r.kapasitas || '-'}`,
              },
              {
                key: 'status',
                header: 'Status',
                render: (r) => <span className={`text-xs font-semibold ${r.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-500'}`}>{r.status}</span>,
              },
              {
                key: 'aksi',
                header: 'Aksi',
                align: 'right',
                render: (r) => (
                  <div className="inline-flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKelas(r);
                        setKelasForm({ ...r });
                        setKelasModal(true);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#2563EB]"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteKelas(r)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ),
              },
            ]}
            emptyTitle="Belum ada daftar kelas"
            emptyDescription="Tambahkan rombongan belajar seperti X-1, XI IPA 1, atau XII TKJ 1."
          />
        </div>
      )}

      {/* 3. MATA PELAJARAN */}
      {tab === 'mapel' && isAdmin && (
        <DataTable
          data={db.MATA_PELAJARAN}
          rowKey={(r) => r.id_mapel}
          searchPlaceholder="Cari kode atau nama mata pelajaran..."
          searchFilter={(r, q) =>
            [r.kode_mapel, r.nama_mapel, r.kelompok].join(' ').toLowerCase().includes(q)
          }
          actions={
            <button
              type="button"
              onClick={openAddMapel}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Mapel</span>
            </button>
          }
          columns={[
            { key: 'kode_mapel', header: 'Kode', sortable: true, className: 'font-mono text-xs tabular-nums', render: (r) => r.kode_mapel || r.id_mapel },
            { key: 'nama_mapel', header: 'Mata Pelajaran', sortable: true, render: (r) => <span className="font-semibold text-[#0F2744]">{r.nama_mapel}</span> },
            { key: 'kelompok', header: 'Kelompok', sortable: true, className: 'text-xs', render: (r) => r.kelompok },
            {
              key: 'kkm',
              header: settings.grading.istilahKetuntasan,
              align: 'right',
              className: 'font-mono text-xs tabular-nums',
              render: (r) => r.kkm || `${settings.grading.kkmDefault} (default)`,
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <span className={`text-xs font-semibold ${r.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-500'}`}>{r.status}</span>,
            },
            {
              key: 'aksi',
              header: 'Aksi',
              align: 'right',
              render: (r) => (
                <div className="inline-flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMapel(r);
                      setMapelForm({ ...r });
                      setMapelModal(true);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#2563EB]"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteMapel(r)}
                    className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ),
            },
          ]}
          emptyTitle="Belum ada mata pelajaran"
          emptyDescription="Tambahkan mata pelajaran sekolah beserta KKM/KKTP masing-masing."
        />
      )}

      {/* 4. BOBOT & KKTP */}
      {tab === 'bobot' && isAdmin && (
        <form
          onSubmit={(e) => void handleSaveGrading(e)}
          className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6 space-y-6"
        >
          <div>
            <h2 className="text-base font-semibold text-[#0F2744]">
              Komponen & Bobot Nilai Akhir
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Total bobot seluruh komponen aktif harus tepat 100%. Nama komponen dapat disesuaikan
              dengan kebijakan kurikulum sekolah.
            </p>
          </div>

          <div className="space-y-3">
            {[
              { lk: 'labelHarian' as const, bk: 'bobotHarian' as const },
              { lk: 'labelTugas' as const, bk: 'bobotTugas' as const },
              { lk: 'labelPsat' as const, bk: 'bobotPsat' as const },
              { lk: 'labelAsas' as const, bk: 'bobotAsas' as const },
            ].map((row) => (
              <div key={row.lk} className="grid grid-cols-12 gap-3 items-center">
                <input
                  type="text"
                  value={grading[row.lk]}
                  onChange={(e) => setGrading({ ...grading, [row.lk]: e.target.value })}
                  className="col-span-8 h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
                <div className="col-span-4 relative">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={grading[row.bk]}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const parsed = raw === '' ? 0 : Number(raw);
                      if (!Number.isFinite(parsed)) return;
                      setGrading({ ...grading, [row.bk]: Math.max(0, Math.min(100, parsed)) });
                    }}
                    className="h-10 w-full rounded-lg border border-slate-300 pl-3 pr-8 text-right font-mono text-sm tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    %
                  </span>
                </div>
              </div>
            ))}

            <label className="flex items-center gap-2 pt-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={grading.aktifkanLainnya}
                onChange={(e) =>
                  setGrading({
                    ...grading,
                    aktifkanLainnya: e.target.checked,
                    bobotLainnya: e.target.checked ? grading.bobotLainnya : 0,
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-[#0F2744]"
              />
              <span>Aktifkan komponen nilai tambahan (mis. Praktik / Proyek / Sikap)</span>
            </label>

            {grading.aktifkanLainnya && (
              <div className="grid grid-cols-12 gap-3 items-center">
                <input
                  type="text"
                  value={grading.labelLainnya}
                  onChange={(e) => setGrading({ ...grading, labelLainnya: e.target.value })}
                  className="col-span-8 h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
                <div className="col-span-4 relative">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={grading.bobotLainnya}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const parsed = raw === '' ? 0 : Number(raw);
                      if (!Number.isFinite(parsed)) return;
                      setGrading({ ...grading, bobotLainnya: Math.max(0, Math.min(100, parsed)) });
                    }}
                    className="h-10 w-full rounded-lg border border-slate-300 pl-3 pr-8 text-right font-mono text-sm tabular-nums"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    %
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-sm">
              <span className="font-semibold text-slate-700">Total Bobot</span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  totalBobot === 100 ? 'text-emerald-700' : 'text-red-600'
                }`}
              >
                {totalBobot}%
              </span>
            </div>
          </div>

          <div className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Istilah</label>
              <select
                value={grading.istilahKetuntasan}
                onChange={(e) =>
                  setGrading({ ...grading, istilahKetuntasan: e.target.value as 'KKM' | 'KKTP' })
                }
                className={inputCls}
              >
                <option value="KKTP">KKTP</option>
                <option value="KKM">KKM</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {grading.istilahKetuntasan} Default
              </label>
              <input
                type="number"
                value={grading.kkmDefault}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw === '' ? 0 : Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  setGrading({ ...grading, kkmDefault: Math.max(0, parsed) });
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nilai Minimum</label>
              <input
                type="number"
                value={grading.nilaiMin}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw === '' ? 0 : Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  setGrading({ ...grading, nilaiMin: Math.max(0, parsed) });
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nilai Maksimum</label>
              <input
                type="number"
                value={grading.nilaiMax}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw === '' ? 0 : Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  setGrading({ ...grading, nilaiMax: Math.max(0, parsed) });
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Batas Minimum Predikat A</label>
              <input
                type="number"
                value={grading.batasA}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw === '' ? 0 : Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  setGrading({ ...grading, batasA: Math.max(0, parsed) });
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Batas Minimum Predikat B</label>
              <input
                type="number"
                value={grading.batasB}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw === '' ? 0 : Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  setGrading({ ...grading, batasB: Math.max(0, parsed) });
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Batas Minimum Predikat C</label>
              <input
                type="number"
                value={grading.batasC}
                onChange={(e) => {
                  const raw = e.target.value;
                  const parsed = raw === '' ? 0 : Number(raw);
                  if (!Number.isFinite(parsed)) return;
                  setGrading({ ...grading, batasC: Math.max(0, parsed) });
                }}
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-200 pt-4">
            <button
              type="submit"
              disabled={isMutating || totalBobot !== 100}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {isMutating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>Simpan & Aktifkan Kebijakan</span>
            </button>
          </div>
        </form>
      )}

      {/* 5. PENGGUNA & HAK AKSES */}
      {tab === 'pengguna' && isAdmin && (
        <DataTable
          data={db.PENGGUNA}
          rowKey={(r) => r.id_pengguna}
          searchPlaceholder="Cari nama, email, NIP, nomor HP, atau peran..."
          searchFilter={(r, q) =>
            [r.nama_lengkap, r.email, r.nip, r.no_hp, r.peran, r.status]
              .join(' ')
              .toLowerCase()
              .includes(q)
          }
          actions={
            <button
              type="button"
              onClick={openAddUser}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Pengguna</span>
            </button>
          }
          columns={[
            {
              key: 'nama_lengkap',
              header: 'Pengguna',
              sortable: true,
              render: (r) => (
                <div>
                  <p className="font-semibold text-[#0F2744]">{r.nama_lengkap}</p>
                  <p className="text-xs font-mono tabular-nums text-slate-500">
                    {formatUserIdentifiers(r)}
                  </p>
                </div>
              ),
            },
            { key: 'peran', header: 'Peran', sortable: true, className: 'text-xs font-medium', render: (r) => r.peran },
            {
              key: 'status',
              header: 'Status',
              sortable: true,
              render: (r) => {
                const cls =
                  r.status === 'Aktif'
                    ? 'text-emerald-700'
                    : r.status === 'Menunggu Persetujuan'
                    ? 'text-amber-700'
                    : 'text-slate-500';
                return <span className={`text-xs font-semibold ${cls}`}>{r.status}</span>;
              },
            },
            {
              key: 'aksi',
              header: 'Aksi',
              align: 'right',
              render: (r) => (
                <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  {r.status !== 'Aktif' && (
                    <button
                      type="button"
                      onClick={() => void handleQuickUserStatus(r, 'Aktif')}
                      className="h-8 rounded-md bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      {r.status === 'Menunggu Persetujuan' ? 'Setujui' : 'Aktifkan'}
                    </button>
                  )}
                  {r.status === 'Aktif' && r.id_pengguna !== currentUserRecord?.id_pengguna && (
                    <button
                      type="button"
                      onClick={() => void handleQuickUserStatus(r, 'Nonaktif')}
                      className="h-8 rounded-md border border-slate-300 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Nonaktifkan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUser(r);
                      setUserForm({ ...r });
                      setUserPassword('');
                      setUserRecovery('');
                      setUserModal(true);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#2563EB]"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* 6. FORMAT LAPORAN */}
      {tab === 'laporan' && isAdmin && (
        <form
          onSubmit={(e) => void handleSaveReportCfg(e)}
          className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-[#0F2744]">Format Cetak Laporan A4</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kota Tanggal Cetak</label>
              <input
                type="text"
                value={reportCfg.kotaCetak}
                onChange={(e) => setReportCfg({ ...reportCfg, kotaCetak: e.target.value })}
                placeholder={sekolah.kabupaten_kota || 'Contoh: Bandung'}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Orientasi Default</label>
              <select
                value={reportCfg.orientasiDefault}
                onChange={(e) =>
                  setReportCfg({
                    ...reportCfg,
                    orientasiDefault: e.target.value as 'portrait' | 'landscape',
                  })
                }
                className={inputCls}
              >
                <option value="portrait">Portrait (Tegak)</option>
                <option value="landscape">Landscape (Mendatar)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Ambang Siswa Sering Alpa (kali)
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={reportCfg.ambangSeringAlpa}
              onChange={(e) =>
                setReportCfg({ ...reportCfg, ambangSeringAlpa: Math.max(1, Number(e.target.value) || 3) })
              }
              className={`${inputCls} w-32 font-mono tabular-nums`}
            />
          </div>
          <div className="space-y-2 pt-2 text-sm text-slate-700">
            {[
              { key: 'tampilkanTtdKepsek' as const, label: 'Tampilkan kolom tanda tangan Kepala Sekolah' },
              { key: 'tampilkanTtdWali' as const, label: 'Tampilkan kolom tanda tangan Wali Kelas / Guru' },
              { key: 'tampilkanPetugas' as const, label: 'Tampilkan nama petugas yang mencetak di kaki halaman' },
            ].map((opt) => (
              <label key={opt.key} className="flex items-center gap-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={reportCfg[opt.key]}
                  onChange={(e) => setReportCfg({ ...reportCfg, [opt.key]: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-[#0F2744]"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Catatan Kaki</label>
            <input
              type="text"
              value={reportCfg.catatanKaki}
              onChange={(e) => setReportCfg({ ...reportCfg, catatanKaki: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={isMutating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>Simpan Format</span>
            </button>
          </div>
        </form>
      )}

      {/* 7. PENYIMPANAN & BACKUP */}
      {tab === 'backup' && isAdmin && (
        <div className="space-y-6">
          <PWAInstallButton variant="card" />

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-start gap-3">
              <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-[#0F2744]" />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold text-[#0F2744]">Penyimpanan Lokal Perangkat</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Seluruh 17 tabel administrasi, logo sekolah, akun pengguna terenkripsi, dan arsip
                  cadangan disimpan langsung di perangkat ini tanpa koneksi internet atau layanan cloud.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-slate-500">Perkiraan Pemakaian</p>
                <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0F2744]">
                  {formatBytes(storageInfo.usedBytes)}
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {storageInfo.quotaBytes
                    ? `Kuota browser ${formatBytes(storageInfo.quotaBytes)}`
                    : getActiveStorageEngine() === 'indexeddb'
                    ? 'Media: IndexedDB'
                    : 'Media: Penyimpanan Browser'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Total Rekaman Data</p>
                <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[#0F2744]">
                  {storageInfo.totalRecords.toLocaleString('id-ID')}
                </p>
                <p className="text-xs text-slate-500">Tersebar di 17 tabel aktif</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Cadangan Terakhir</p>
                <p className="mt-1 text-sm font-semibold font-mono tabular-nums text-[#0F2744]">
                  {settings.terakhirBackup || 'Belum pernah dicadangkan'}
                </p>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {backups.length} arsip tersimpan di perangkat
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#0F2744]">
                  Cadangan & Pemulihan Data
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Unduh file cadangan (.json) secara berkala bila ingin memindahkan data ke perangkat
                  lain atau sebelum membersihkan data browser.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <input
                  ref={restoreFileRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleImportJsonBackup(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => restoreFileRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Pulihkan dari File (.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void downloadCurrentJsonBackup()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh File Cadangan (.json)</span>
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={async () => {
                    const created = await runLocalBackup();
                    if (created) void loadStorageOverview();
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Simpan Cadangan di Perangkat</span>
                </button>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4">
              {loadingBackups ? (
                <p className="text-xs text-slate-500">Memuat daftar cadangan perangkat...</p>
              ) : backups.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Belum ada titik cadangan yang disimpan di perangkat ini.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {backups.map((b) => (
                    <li
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-medium text-[#0F2744] truncate">{b.name}</p>
                        <p className="text-slate-500 font-mono tabular-nums">
                          {formatDateID(b.createdAt)} · {formatBytes(b.sizeBytes)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void exportSingleBackup(b.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Unduh</span>
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={async () => {
                            const ok = await restoreLocalBackup(b.id, b.name);
                            if (ok) void loadStorageOverview();
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Pulihkan</span>
                        </button>
                        <button
                          type="button"
                          disabled={isMutating}
                          onClick={async () => {
                            const ok = await removeLocalBackup(b.id, b.name);
                            if (ok) void loadStorageOverview();
                          }}
                          aria-label={`Hapus cadangan ${b.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-red-200 bg-white p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-red-700">Hapus Seluruh Data Perangkat</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Mengosongkan seluruh 17 tabel, logo sekolah, akun pengguna, dan arsip cadangan
                  lokal pada browser ini secara permanen.
                </p>
              </div>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void resetAllDeviceData()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus Seluruh Data Perangkat</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 8. LOG AKTIVITAS */}
      {tab === 'log' && isAdmin && (
        <DataTable
          data={filteredLogs}
          columns={logColumns}
          rowKey={(r) => r.id_log}
          initialPageSize={25}
          searchPlaceholder="Cari pengguna, modul, atau aktivitas..."
          searchFilter={(r, q) =>
            [r.nama_pengguna, r.email_pengguna, r.modul, r.aktivitas, r.detail]
              .join(' ')
              .toLowerCase()
              .includes(q)
          }
          filters={
            <select
              value={logJenis}
              onChange={(e) => setLogJenis(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Semua Jenis</option>
              {['Tambah', 'Ubah', 'Hapus', 'Impor', 'Backup', 'Masuk', 'Sistem'].map((j) => (
                <option key={j} value={j}>
                  {j}
                </option>
              ))}
            </select>
          }
          actions={
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await exportRowsToExcel(
                    `Log_Aktivitas_${formatDateID(todayISO()).replace(/\//g, '-')}`,
                    'LOG_AKTIVITAS',
                    ['Tanggal', 'Waktu', 'Email', 'Nama', 'Peran', 'Modul', 'Jenis', 'Aktivitas', 'Detail'],
                    filteredLogs.map((l) => [
                      formatDateID(l.tanggal),
                      l.waktu,
                      l.email_pengguna,
                      l.nama_pengguna,
                      l.peran,
                      l.modul,
                      l.jenis_perubahan,
                      l.aktivitas,
                      l.detail,
                    ])
                  );
                  if (res.canceled) return;
                  if (!res.ok) {
                    pushToast('error', res.error || 'Gagal mengekspor log aktivitas.');
                    return;
                  }
                  pushToast(
                    'success',
                    res.method === 'android' || res.method === 'desktop'
                      ? `Log aktivitas tersimpan di: ${res.location}`
                      : 'Log aktivitas berhasil diekspor ke Excel.'
                  );
                } catch (err) {
                  pushToast(
                    'error',
                    err instanceof Error ? err.message : 'Gagal mengekspor log aktivitas.'
                  );
                }
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              <span>Ekspor Excel</span>
            </button>
          }
          emptyTitle="Belum ada catatan log"
          emptyDescription="Setiap perubahan penting otomatis tercatat pada riwayat aktivitas perangkat."
        />
      )}

      {/* Modals */}
      <Modal
        open={kelasModal}
        onClose={() => setKelasModal(false)}
        title={editingKelas ? 'Ubah Rombongan Belajar' : 'Tambah Rombongan Belajar'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setKelasModal(false)} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700">Batal</button>
            <button type="submit" form="settings-kelas-form" disabled={isMutating} className="h-10 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white">Simpan</button>
          </>
        }
      >
        <form id="settings-kelas-form" onSubmit={(e) => void handleSaveKelas(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nama Kelas *</label>
            <input type="text" required value={kelasForm.nama_kelas} onChange={(e) => setKelasForm({ ...kelasForm, nama_kelas: e.target.value })} placeholder="X-1, XI MIPA 2, XII RPL 1" className={inputCls} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Jenjang</label>
              <select value={kelasForm.jenjang} onChange={(e) => setKelasForm({ ...kelasForm, jenjang: e.target.value as JenjangSekolah })} className={inputCls}>
                <option value="SMA">SMA</option>
                <option value="SMK">SMK</option>
                <option value="MA">MA</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tingkat</label>
              <select value={kelasForm.tingkat} onChange={(e) => setKelasForm({ ...kelasForm, tingkat: e.target.value as 'X' | 'XI' | 'XII' })} className={inputCls}>
                <option value="X">X</option>
                <option value="XI">XI</option>
                <option value="XII">XII</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kapasitas</label>
              <input type="number" min={1} max={60} value={kelasForm.kapasitas} onChange={(e) => setKelasForm({ ...kelasForm, kapasitas: e.target.value })} className={`${inputCls} font-mono`} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Jurusan / Program Keahlian</label>
            <input type="text" value={kelasForm.jurusan} onChange={(e) => setKelasForm({ ...kelasForm, jurusan: e.target.value })} className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tahun Pelajaran</label>
              <select value={kelasForm.tahun_pelajaran} onChange={(e) => setKelasForm({ ...kelasForm, tahun_pelajaran: e.target.value })} className={`${inputCls} font-mono`}>
                {Array.from(new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])).map((tp) => (
                  <option key={tp} value={tp}>{tp}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select value={kelasForm.status} onChange={(e) => setKelasForm({ ...kelasForm, status: e.target.value as ActiveStatus })} className={inputCls}>
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={mapelModal}
        onClose={() => setMapelModal(false)}
        title={editingMapel ? 'Ubah Mata Pelajaran' : 'Tambah Mata Pelajaran'}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setMapelModal(false)} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700">Batal</button>
            <button type="submit" form="settings-mapel-form" disabled={isMutating} className="h-10 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white">Simpan</button>
          </>
        }
      >
        <form id="settings-mapel-form" onSubmit={(e) => void handleSaveMapel(e)} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kode</label>
              <input type="text" value={mapelForm.kode_mapel} onChange={(e) => setMapelForm({ ...mapelForm, kode_mapel: e.target.value })} placeholder="MTK" className={`${inputCls} font-mono uppercase`} />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-semibold text-slate-700">Nama Mata Pelajaran *</label>
              <input type="text" required value={mapelForm.nama_mapel} onChange={(e) => setMapelForm({ ...mapelForm, nama_mapel: e.target.value })} placeholder="Matematika" className={inputCls} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Kelompok</label>
            <select value={mapelForm.kelompok} onChange={(e) => setMapelForm({ ...mapelForm, kelompok: e.target.value })} className={inputCls}>
              {KELOMPOK_MAPEL.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">{settings.grading.istilahKetuntasan} Khusus (opsional)</label>
              <input type="number" min={settings.grading.nilaiMin} max={settings.grading.nilaiMax} value={mapelForm.kkm} onChange={(e) => setMapelForm({ ...mapelForm, kkm: e.target.value })} placeholder={`Default ${settings.grading.kkmDefault}`} className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select value={mapelForm.status} onChange={(e) => setMapelForm({ ...mapelForm, status: e.target.value as ActiveStatus })} className={inputCls}>
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={userModal}
        onClose={() => setUserModal(false)}
        title={editingUser ? 'Atur Akun & Hak Akses' : 'Tambah Akun Pengguna'}
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setUserModal(false)} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700">Batal</button>
            <button type="submit" form="settings-user-form" disabled={isMutating} className="h-10 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white">Simpan</button>
          </>
        }
      >
        <form id="settings-user-form" onSubmit={(e) => void handleSaveUser(e)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Hubungkan ke Data Guru (opsional)
              </label>
              <select
                value={userForm.id_guru}
                onChange={(e) => handleLinkGuruChange(e.target.value)}
                className={inputCls}
              >
                <option value="">— Tidak dihubungkan —</option>
                {db.GURU.map((g) => (
                  <option key={g.id_guru} value={g.id_guru}>
                    {g.nama_lengkap} {g.nip ? `(${g.nip})` : ''}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                Memilih guru otomatis melengkapi nama, email, NIP, dan nomor HP yang masih kosong.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={userForm.nama_lengkap}
                onChange={(e) => setUserForm({ ...userForm, nama_lengkap: e.target.value })}
                placeholder="Nama lengkap pengguna"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                placeholder="guru@sekolah.sch.id"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">NIP</label>
              <input
                type="text"
                value={userForm.nip}
                onChange={(e) => setUserForm({ ...userForm, nip: e.target.value })}
                placeholder="Nomor Induk Pegawai"
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Nomor HP</label>
              <input
                type="tel"
                value={userForm.no_hp}
                onChange={(e) => setUserForm({ ...userForm, no_hp: e.target.value })}
                placeholder="08xxxxxxxxxx"
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>
            <p className="sm:col-span-2 -mt-2 text-xs text-slate-500">
              Isi minimal salah satu identitas masuk: Email, NIP, atau Nomor HP.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Hak Akses / Peran</label>
              <select
                value={userForm.peran}
                onChange={(e) => setUserForm({ ...userForm, peran: e.target.value as UserRole })}
                className={inputCls}
              >
                <option value="Administrator">Administrator</option>
                <option value="Guru Mata Pelajaran">Guru Mata Pelajaran</option>
                <option value="Wali Kelas">Wali Kelas</option>
                <option value="Guru Mata Pelajaran / Wali Kelas">
                  Guru Mata Pelajaran / Wali Kelas
                </option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status Akun</label>
              <select
                value={userForm.status}
                onChange={(e) =>
                  setUserForm({ ...userForm, status: e.target.value as AccountStatus })
                }
                className={inputCls}
              >
                <option value="Aktif">Aktif</option>
                <option value="Menunggu Persetujuan">Menunggu Persetujuan</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
            <div className={userForm.peran === 'Administrator' ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-semibold text-slate-700">
                {editingUser ? 'Atur Ulang Kata Sandi (opsional)' : 'Kata Sandi Awal *'}
              </label>
              <input
                type="password"
                required={!editingUser}
                minLength={editingUser ? undefined : 6}
                autoComplete="new-password"
                value={userPassword}
                onChange={(e) => setUserPassword(e.target.value)}
                placeholder={
                  editingUser
                    ? 'Kosongkan jika tidak ingin mengubah'
                    : 'Minimal 6 karakter'
                }
                className={inputCls}
              />
            </div>
            {userForm.peran === 'Administrator' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Kode Pemulihan Darurat (opsional)
                </label>
                <input
                  type="text"
                  value={userRecovery}
                  onChange={(e) => setUserRecovery(e.target.value)}
                  placeholder="Kosongkan jika tidak diubah"
                  className={`${inputCls} font-mono`}
                />
              </div>
            )}
          </div>

          {userForm.peran !== 'Administrator' && (
            <>
              <div>
                <p className="text-xs font-semibold text-slate-700">Akses Kelas</p>
                {(userForm.peran === 'Wali Kelas' ||
                  userForm.peran === 'Guru Mata Pelajaran / Wali Kelas') && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Kelas binaan aktif dari menu Wali Kelas juga otomatis terbuka bila dihubungkan ke
                    Data Guru.
                  </p>
                )}
                <div className="mt-1.5 grid max-h-32 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-4">
                  {db.KELAS.filter((k) => k.status === 'Aktif').length === 0 ? (
                    <p className="col-span-full text-xs text-slate-400">
                      Belum ada kelas aktif yang terdaftar.
                    </p>
                  ) : (
                    db.KELAS.filter((k) => k.status === 'Aktif').map((k) => (
                      <label key={k.id_kelas} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={splitIds(userForm.kelas_diampu_ids).includes(k.id_kelas)}
                          onChange={() => toggleUserScope('kelas_diampu_ids', k.id_kelas)}
                          className="h-3.5 w-3.5"
                        />
                        <span className="truncate">{k.nama_kelas}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
              {(userForm.peran === 'Guru Mata Pelajaran' ||
                userForm.peran === 'Guru Mata Pelajaran / Wali Kelas') && (
                <div>
                  <p className="text-xs font-semibold text-slate-700">Akses Mata Pelajaran</p>
                  {userForm.peran === 'Guru Mata Pelajaran / Wali Kelas' && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      Pilih mata pelajaran yang diampu, atau kosongkan bila diperbolehkan mengakses
                      semua mata pelajaran pada kelas binaannya.
                    </p>
                  )}
                  <div className="mt-1.5 grid max-h-32 grid-cols-2 gap-1.5 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-3">
                    {db.MATA_PELAJARAN.filter((m) => m.status === 'Aktif').length === 0 ? (
                      <p className="col-span-full text-xs text-slate-400">
                        Belum ada mata pelajaran aktif yang terdaftar.
                      </p>
                    ) : (
                      db.MATA_PELAJARAN.filter((m) => m.status === 'Aktif').map((m) => (
                        <label key={m.id_mapel} className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={splitIds(userForm.mapel_diampu_ids).includes(m.id_mapel)}
                            onChange={() => toggleUserScope('mapel_diampu_ids', m.id_mapel)}
                            className="h-3.5 w-3.5"
                          />
                          <span className="truncate">{m.nama_mapel}</span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </form>
      </Modal>
    </div>
  );
};
