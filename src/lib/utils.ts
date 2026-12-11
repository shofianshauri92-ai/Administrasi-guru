import type {
  AppSettings,
  AttendanceCode,
  GradingConfig,
  PengaturanRow,
  ReportConfig,
  Sekolah,
} from '../types';

export const DEFAULT_CREST_IMAGE = '/src/assets/images/school_crest_emblem_1796961735428.jpg';
export const LOGIN_CAMPUS_IMAGE = '/src/assets/images/login_campus_banner_1796961744019.jpg';

export const ATTENDANCE_LABELS: Record<AttendanceCode, string> = {
  H: 'Hadir',
  S: 'Sakit',
  I: 'Izin',
  A: 'Alpa',
  T: 'Terlambat',
};

export const ATTENDANCE_COLORS: Record<AttendanceCode, string> = {
  H: '#16A34A',
  S: '#0284C7',
  I: '#2563EB',
  A: '#DC2626',
  T: '#D97706',
};

export const DEFAULT_GRADING_CONFIG: GradingConfig = {
  labelHarian: 'Nilai Harian',
  bobotHarian: 30,
  labelTugas: 'Nilai Tugas',
  bobotTugas: 20,
  labelPsat: 'PSAT',
  bobotPsat: 25,
  labelAsas: 'ASAS',
  bobotAsas: 25,
  aktifkanLainnya: false,
  labelLainnya: 'Praktik / Proyek',
  bobotLainnya: 0,
  nilaiMin: 0,
  nilaiMax: 100,
  kkmDefault: 75,
  istilahKetuntasan: 'KKTP',
  batasA: 90,
  batasB: 80,
  batasC: 70,
  sudahDikonfigurasi: false,
};

export const DEFAULT_REPORT_CONFIG: ReportConfig = {
  kotaCetak: '',
  orientasiDefault: 'portrait',
  tampilkanTtdKepsek: true,
  tampilkanTtdWali: true,
  tampilkanPetugas: true,
  ambangSeringAlpa: 3,
  catatanKaki: 'Dokumen dicetak resmi melalui Sistem Administrasi Guru.',
};

export function createEmptySekolah(): Sekolah {
  return {
    id_sekolah: 'SEK-001',
    nama_sekolah: 'Sekolah Belum Dikonfigurasi',
    npsn: '',
    jenjang: 'SMA',
    status_sekolah: 'Negeri',
    alamat: '',
    desa_kelurahan: '',
    kecamatan: '',
    kabupaten_kota: '',
    provinsi: '',
    kode_pos: '',
    telepon: '',
    email: '',
    website: '',
    nama_kepala_sekolah: '',
    nip_kepala_sekolah: '',
    tahun_pelajaran_aktif: '2026/2027',
    semester_aktif: 'Ganjil',
    logo_file_id: '',
    logo_url: '',
    diperbarui_pada: nowTimestampID(),
  };
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeID(date: Date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function formatDateID(value: string | undefined | null): string {
  if (!value) return '-';
  const trimmed = String(value).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, '0');
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const y = parsed.getFullYear();
    return `${d}/${m}/${y}`;
  }
  return trimmed;
}

export function normalizeDateToISO(value: string | undefined | null): string {
  if (!value) return '';
  const trimmed = String(value).trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const idMatch = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (idMatch) {
    return `${idMatch[3]}-${idMatch[2].padStart(2, '0')}-${idMatch[1].padStart(2, '0')}`;
  }
  return '';
}

export function formatDateLongID(iso: string): string {
  const months = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return formatDateID(iso);
  const monthIdx = Number(m[2]) - 1;
  return `${Number(m[3])} ${months[monthIdx] || m[2]} ${m[1]}`;
}

export function nowTimestampID(): string {
  return `${formatDateID(todayISO())} ${formatTimeID()}`;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount);
}

export function generateNextId(prefix: string, existingIds: string[], pad = 4): string {
  let max = 0;
  const rx = new RegExp(`^${prefix}-(\\d+)$`);
  for (const id of existingIds) {
    const match = rx.exec(id);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > max) max = n;
    }
  }
  return `${prefix}-${String(max + 1).padStart(pad, '0')}`;
}

export function generateUniqueId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function splitIds(csv: string | undefined | null): string[] {
  if (!csv) return [];
  return csv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function joinIds(ids: string[]): string {
  return Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean))).join(', ');
}

export function parseNumber(value: string | number | undefined | null): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function formatScore(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '-';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function calculateWeightedFinal(
  scores: {
    harian: number | null;
    tugas: number | null;
    psat: number | null;
    asas: number | null;
    lainnya: number | null;
  },
  config: GradingConfig
): number | null {
  const parts: Array<{ val: number | null; weight: number }> = [
    { val: scores.harian, weight: config.bobotHarian },
    { val: scores.tugas, weight: config.bobotTugas },
    { val: scores.psat, weight: config.bobotPsat },
    { val: scores.asas, weight: config.bobotAsas },
  ];
  if (config.aktifkanLainnya && config.bobotLainnya > 0) {
    parts.push({ val: scores.lainnya, weight: config.bobotLainnya });
  }
  const hasAny = parts.some((p) => p.val !== null && p.weight > 0);
  if (!hasAny) return null;

  const totalWeight = parts.reduce((acc, p) => acc + (p.weight > 0 ? p.weight : 0), 0);
  if (totalWeight <= 0) return null;

  const weightedSum = parts.reduce((acc, p) => acc + (p.val ?? 0) * (p.weight > 0 ? p.weight : 0), 0);
  return Math.round((weightedSum / totalWeight) * 100) / 100;
}

export function getPredicate(score: number | null, config: GradingConfig): string {
  if (score === null) return '-';
  if (score >= config.batasA) return 'A';
  if (score >= config.batasB) return 'B';
  if (score >= config.batasC) return 'C';
  return 'D';
}

export function parseAppSettings(rows: PengaturanRow[]): AppSettings {
  const map = new Map<string, string>();
  for (const row of rows) {
    if (row.kunci) map.set(row.kunci, row.nilai);
  }

  let tahunPelajaranList = ['2024/2025', '2025/2026', '2026/2027', '2027/2028'];
  const rawTahun = map.get('tahun_pelajaran_list');
  if (rawTahun) {
    try {
      const parsed = JSON.parse(rawTahun);
      if (Array.isArray(parsed) && parsed.length > 0) {
        tahunPelajaranList = parsed.map(String);
      }
    } catch {
      tahunPelajaranList = splitIds(rawTahun);
    }
  }

  let grading = { ...DEFAULT_GRADING_CONFIG };
  const rawGrading = map.get('grading_config');
  if (rawGrading) {
    try {
      grading = { ...DEFAULT_GRADING_CONFIG, ...JSON.parse(rawGrading) };
    } catch {
      // keep default editable object
    }
  }

  let report = { ...DEFAULT_REPORT_CONFIG };
  const rawReport = map.get('report_config');
  if (rawReport) {
    try {
      report = { ...DEFAULT_REPORT_CONFIG, ...JSON.parse(rawReport) };
    } catch {
      // keep default
    }
  }

  return {
    tahunPelajaranList,
    grading,
    report,
    terakhirBackup: map.get('terakhir_backup') || '',
  };
}

export function serializeAppSettings(settings: AppSettings): PengaturanRow[] {
  const ts = nowTimestampID();
  return [
    {
      id_pengaturan: 'SET-001',
      kunci: 'tahun_pelajaran_list',
      nilai: JSON.stringify(settings.tahunPelajaranList),
      keterangan: 'Daftar tahun pelajaran yang tersedia',
      diperbarui_pada: ts,
    },
    {
      id_pengaturan: 'SET-002',
      kunci: 'grading_config',
      nilai: JSON.stringify(settings.grading),
      keterangan: 'Bobot penilaian, rentang nilai, KKTP/KKM, dan predikat',
      diperbarui_pada: ts,
    },
    {
      id_pengaturan: 'SET-003',
      kunci: 'report_config',
      nilai: JSON.stringify(settings.report),
      keterangan: 'Pengaturan format cetak laporan A4 dan ambang kehadiran',
      diperbarui_pada: ts,
    },
    {
      id_pengaturan: 'SET-004',
      kunci: 'terakhir_backup',
      nilai: settings.terakhirBackup,
      keterangan: 'Waktu pencadangan terakhir di penyimpanan perangkat',
      diperbarui_pada: ts,
    },
  ];
}

export function formatSchoolAddress(sekolah: Sekolah): string {
  const parts = [
    sekolah.alamat,
    sekolah.desa_kelurahan ? `Kel./Desa ${sekolah.desa_kelurahan}` : '',
    sekolah.kecamatan ? `Kec. ${sekolah.kecamatan}` : '',
    sekolah.kabupaten_kota,
    sekolah.provinsi,
    sekolah.kode_pos,
  ].filter(Boolean);
  return parts.join(', ');
}

export function getMonthNameID(monthIndex1Based: number): string {
  const names = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  return names[monthIndex1Based - 1] || String(monthIndex1Based);
}
