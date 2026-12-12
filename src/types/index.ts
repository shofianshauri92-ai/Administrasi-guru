export type SheetName =
  | 'PENGATURAN'
  | 'SEKOLAH'
  | 'PENGGUNA'
  | 'GURU'
  | 'MATA_PELAJARAN'
  | 'KELAS'
  | 'WALI_KELAS'
  | 'SISWA'
  | 'SISWA_KELAS'
  | 'ABSENSI'
  | 'NILAI_HARIAN'
  | 'NILAI_TUGAS'
  | 'NILAI_PSAT'
  | 'NILAI_ASAS'
  | 'REKAP_NILAI'
  | 'PERANGKAT_PEMBELAJARAN'
  | 'LOG_AKTIVITAS';

export type RegistrableRole =
  | 'Guru Mata Pelajaran'
  | 'Wali Kelas'
  | 'Guru Mata Pelajaran / Wali Kelas';
export type UserRole = 'Administrator' | RegistrableRole;
export type AccountStatus = 'Aktif' | 'Nonaktif' | 'Menunggu Persetujuan';
export type JenjangSekolah = 'SMA' | 'SMK' | 'MA';
export type StatusSekolah = 'Negeri' | 'Swasta';
export type SemesterType = 'Ganjil' | 'Genap';
export type Gender = 'L' | 'P';
export type AttendanceCode = 'H' | 'S' | 'I' | 'A' | 'T';
export type StudentStatus = 'Aktif' | 'Lulus' | 'Pindah' | 'Nonaktif';
export type ActiveStatus = 'Aktif' | 'Nonaktif';
export type JenisPerangkat =
  | 'Modul Ajar / RPP'
  | 'ATP / Silabus'
  | 'Capaian Pembelajaran (CP)'
  | 'Program Tahunan (Prota)'
  | 'Program Semester (Promes)'
  | 'KKTP / KKM'
  | 'LKPD / Bahan Ajar'
  | 'Instrumen Asesmen'
  | 'Lainnya';
export type StatusPerangkat = 'Draf' | 'Siap Digunakan' | 'Disahkan' | 'Arsip';

export type NavPage =
  | 'dashboard'
  | 'sekolah'
  | 'guru'
  | 'wali_kelas'
  | 'kelas'
  | 'siswa'
  | 'siswa_kelas'
  | 'absensi'
  | 'penilaian'
  | 'perangkat'
  | 'laporan'
  | 'pengaturan';

export interface PengaturanRow {
  id_pengaturan: string;
  kunci: string;
  nilai: string;
  keterangan: string;
  diperbarui_pada: string;
}

export interface Sekolah {
  id_sekolah: string;
  nama_sekolah: string;
  npsn: string;
  jenjang: JenjangSekolah;
  status_sekolah: StatusSekolah;
  alamat: string;
  desa_kelurahan: string;
  kecamatan: string;
  kabupaten_kota: string;
  provinsi: string;
  kode_pos: string;
  telepon: string;
  email: string;
  website: string;
  nama_kepala_sekolah: string;
  nip_kepala_sekolah: string;
  tahun_pelajaran_aktif: string;
  semester_aktif: SemesterType;
  logo_file_id: string;
  logo_url: string;
  diperbarui_pada: string;
}

export interface Pengguna {
  id_pengguna: string;
  email: string;
  nip: string;
  nama_lengkap: string;
  peran: UserRole;
  status: AccountStatus;
  id_guru: string;
  no_hp: string;
  kelas_diampu_ids: string; // comma-separated id_kelas
  mapel_diampu_ids: string; // comma-separated id_mapel
  foto_url: string;
  password_hash: string;
  password_salt: string;
  recovery_hash: string;
  recovery_salt: string;
  terakhir_login: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface Guru {
  id_guru: string;
  nip: string;
  nuptk: string;
  nama_lengkap: string;
  jenis_kelamin: Gender;
  tempat_lahir: string;
  tanggal_lahir: string; // YYYY-MM-DD internal, displayed DD/MM/YYYY
  alamat: string;
  no_hp: string;
  email: string;
  pendidikan_terakhir: string;
  status_kepegawaian: string;
  jabatan: string;
  mapel_ids: string; // comma-separated id_mapel
  status: ActiveStatus;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface MataPelajaran {
  id_mapel: string;
  kode_mapel: string;
  nama_mapel: string;
  kelompok: string;
  kkm: string; // numeric string, empty uses school default
  status: ActiveStatus;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface Kelas {
  id_kelas: string;
  nama_kelas: string;
  tingkat: 'X' | 'XI' | 'XII';
  jurusan: string;
  jenjang: JenjangSekolah;
  tahun_pelajaran: string;
  kapasitas: string;
  status: ActiveStatus;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface WaliKelas {
  id_wali_kelas: string;
  id_guru: string;
  id_kelas: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  status: ActiveStatus;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface Siswa {
  id_siswa: string;
  nis: string;
  nisn: string;
  nama_lengkap: string;
  jenis_kelamin: Gender;
  tempat_lahir: string;
  tanggal_lahir: string; // YYYY-MM-DD
  agama: string;
  alamat: string;
  no_hp_siswa: string;
  nama_ayah: string;
  nama_ibu: string;
  no_hp_ortu: string;
  asal_sekolah: string;
  tahun_masuk: string;
  id_kelas: string;
  status: StudentStatus;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface SiswaKelas {
  id_siswa_kelas: string;
  id_siswa: string;
  id_kelas: string;
  tahun_pelajaran: string;
  status: 'Aktif' | 'Pindah' | 'Keluar';
  tanggal_masuk: string;
  tanggal_keluar: string;
  catatan: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface Absensi {
  id_absensi: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  tanggal: string; // YYYY-MM-DD
  id_kelas: string;
  id_siswa: string;
  status: AttendanceCode;
  keterangan: string;
  dicatat_oleh: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface NilaiHarian {
  id_nilai: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  id_kelas: string;
  id_mapel: string;
  id_guru: string;
  tanggal: string;
  materi: string;
  id_siswa: string;
  nilai: string;
  catatan: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface NilaiTugas {
  id_nilai: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  id_kelas: string;
  id_mapel: string;
  id_guru: string;
  tanggal: string;
  nama_tugas: string;
  id_siswa: string;
  nilai: string;
  catatan: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface NilaiUjian {
  id_nilai: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  id_kelas: string;
  id_mapel: string;
  id_guru: string;
  tanggal: string;
  id_siswa: string;
  nilai: string;
  catatan: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface RekapNilai {
  id_rekap: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  id_kelas: string;
  id_mapel: string;
  id_siswa: string;
  rata_harian: string;
  rata_tugas: string;
  nilai_psat: string;
  nilai_asas: string;
  nilai_lain: string;
  nilai_akhir: string;
  kkm: string;
  predikat: string;
  keterangan: string;
  diperbarui_pada: string;
}

export interface PerangkatPembelajaran {
  id_perangkat: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  jenis_perangkat: JenisPerangkat;
  judul: string;
  id_mapel: string;
  tingkat: string;
  id_kelas: string;
  id_guru: string;
  fase: string;
  alokasi_waktu: string;
  pertemuan_ke: string;
  tujuan_pembelajaran: string;
  materi_pokok: string;
  kegiatan_pembelajaran: string;
  asesmen: string;
  media_sumber: string;
  catatan: string;
  status: StatusPerangkat;
  lampiran_id: string;
  lampiran_nama: string;
  lampiran_mime: string;
  lampiran_ukuran: string;
  dibuat_pada: string;
  diperbarui_pada: string;
}

export interface LogAktivitas {
  id_log: string;
  tanggal: string;
  waktu: string;
  email_pengguna: string;
  nama_pengguna: string;
  peran: string;
  aktivitas: string;
  modul: string;
  jenis_perubahan: 'Tambah' | 'Ubah' | 'Hapus' | 'Impor' | 'Sistem' | 'Backup' | 'Masuk';
  detail: string;
}

export interface SchoolDatabase {
  PENGATURAN: PengaturanRow[];
  SEKOLAH: Sekolah[];
  PENGGUNA: Pengguna[];
  GURU: Guru[];
  MATA_PELAJARAN: MataPelajaran[];
  KELAS: Kelas[];
  WALI_KELAS: WaliKelas[];
  SISWA: Siswa[];
  SISWA_KELAS: SiswaKelas[];
  ABSENSI: Absensi[];
  NILAI_HARIAN: NilaiHarian[];
  NILAI_TUGAS: NilaiTugas[];
  NILAI_PSAT: NilaiUjian[];
  NILAI_ASAS: NilaiUjian[];
  REKAP_NILAI: RekapNilai[];
  PERANGKAT_PEMBELAJARAN: PerangkatPembelajaran[];
  LOG_AKTIVITAS: LogAktivitas[];
}

export interface GradingConfig {
  labelHarian: string;
  bobotHarian: number;
  labelTugas: string;
  bobotTugas: number;
  labelPsat: string;
  bobotPsat: number;
  labelAsas: string;
  bobotAsas: number;
  aktifkanLainnya: boolean;
  labelLainnya: string;
  bobotLainnya: number;
  nilaiMin: number;
  nilaiMax: number;
  kkmDefault: number;
  istilahKetuntasan: 'KKM' | 'KKTP';
  batasA: number;
  batasB: number;
  batasC: number;
  sudahDikonfigurasi: boolean;
}

export interface ReportConfig {
  kotaCetak: string;
  orientasiDefault: 'portrait' | 'landscape';
  tampilkanTtdKepsek: boolean;
  tampilkanTtdWali: boolean;
  tampilkanPetugas: boolean;
  ambangSeringAlpa: number;
  catatanKaki: string;
}

export interface AppSettings {
  tahunPelajaranList: string[];
  grading: GradingConfig;
  report: ReportConfig;
  terakhirBackup: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface LocalBackupSummary {
  id: string;
  name: string;
  createdAt: string;
  sizeBytes: number;
}
