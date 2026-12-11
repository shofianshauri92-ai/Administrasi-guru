import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Gender, Siswa, SiswaKelas, StudentStatus } from '../../types';
import {
  downloadStudentTemplateCSV,
  downloadStudentTemplateExcel,
  exportRowsToCSV,
  exportRowsToExcel,
  mapStudentsForExport,
  parseSpreadsheetFile,
} from '../../lib/exportUtils';
import {
  formatDateID,
  generateNextId,
  generateUniqueId,
  normalizeDateToISO,
  nowTimestampID,
  todayISO,
} from '../../lib/utils';
import { Modal } from '../ui/Modal';

interface ParsedImportRow {
  rowNumber: number;
  nis: string;
  nisn: string;
  nama_lengkap: string;
  jenis_kelamin: Gender;
  tempat_lahir: string;
  tanggal_lahir: string;
  agama: string;
  alamat: string;
  no_hp_siswa: string;
  nama_ayah: string;
  nama_ibu: string;
  no_hp_ortu: string;
  asal_sekolah: string;
  tahun_masuk: string;
  kelas_nama: string;
  id_kelas: string;
  status: StudentStatus;
  errors: string[];
  duplicateExistingId: string | null;
}

const VALID_STATUSES: StudentStatus[] = ['Aktif', 'Lulus', 'Pindah', 'Nonaktif'];

interface Props {
  open: boolean;
  initialMode: 'import' | 'export';
  onClose: () => void;
}

export const StudentImportExportModal: React.FC<Props> = ({ open, initialMode, onClose }) => {
  const { db, sekolah, settings, allowedClassIds, isMutating, commitSheets, pushToast } = useApp();
  const [mode, setMode] = useState<'import' | 'export'>(initialMode);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [duplicatePolicy, setDuplicatePolicy] = useState<'skip' | 'update'>('skip');
  const [parseError, setParseError] = useState('');
  const [downloadingTemplate, setDownloadingTemplate] = useState<'xlsx' | 'csv' | null>(null);
  const [importResult, setImportResult] = useState<{
    added: number;
    updated: number;
    skipped: number;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Export filters
  const [expFormat, setExpFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [expKelas, setExpKelas] = useState('');
  const [expTahunMasuk, setExpTahunMasuk] = useState('');
  const [expStatus, setExpStatus] = useState('');

  React.useEffect(() => {
    if (open) {
      setMode(initialMode);
      setParseError('');
      setImportResult(null);
    }
  }, [open, initialMode]);

  const kelasMap = useMemo(() => new Map(db.KELAS.map((k) => [k.id_kelas, k])), [db.KELAS]);
  const visibleClasses = useMemo(
    () =>
      allowedClassIds === null
        ? db.KELAS
        : db.KELAS.filter((k) => allowedClassIds.includes(k.id_kelas)),
    [allowedClassIds, db.KELAS]
  );

  const existingByNis = useMemo(() => {
    const m = new Map<string, Siswa>();
    db.SISWA.forEach((s) => {
      if (s.nis.trim()) m.set(s.nis.trim().toLowerCase(), s);
    });
    return m;
  }, [db.SISWA]);

  const existingByNisn = useMemo(() => {
    const m = new Map<string, Siswa>();
    db.SISWA.forEach((s) => {
      if (s.nisn.trim()) m.set(s.nisn.trim().toLowerCase(), s);
    });
    return m;
  }, [db.SISWA]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setParseError('');
    setImportResult(null);
    setFileName(file.name);

    try {
      const matrix = await parseSpreadsheetFile(file);
      if (matrix.length < 2) {
        setRows([]);
        setParseError('Berkas tidak memiliki baris data (minimal 1 header dan 1 baris siswa).');
        return;
      }

      const rawHeader = matrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const findCol = (aliases: string[], fallback: number): number => {
        const idx = rawHeader.findIndex((h) => aliases.some((a) => h.includes(a)));
        return idx >= 0 ? idx : fallback;
      };

      const colIdx = {
        nis: rawHeader.findIndex((h) => h === 'nis' || (h.startsWith('nis') && !h.includes('nisn'))),
        nisn: findCol(['nisn'], 1),
        nama: findCol(['namalengkap', 'nama'], 2),
        jk: findCol(['jeniskelamin', 'jk'], 3),
        tempat: findCol(['tempatlahir', 'tempat'], 4),
        tgl: findCol(['tanggallahir', 'tgllahir'], 5),
        agama: findCol(['agama'], 6),
        alamat: findCol(['alamat'], 7),
        hpSiswa: findCol(['nohpsiswa', 'hpsiswa'], 8),
        ayah: findCol(['namaayah', 'ayah'], 9),
        ibu: findCol(['namaibu', 'ibu'], 10),
        hpOrtu: findCol(['nohporangtua', 'nohportu', 'hportu', 'wali'], 11),
        asal: findCol(['asalsekolah', 'asal'], 12),
        tahun: findCol(['tahunmasuk', 'angkatan'], 13),
        kelas: findCol(['namakelas', 'kelas', 'rombel'], 14),
        status: findCol(['status'], 15),
      };
      if (colIdx.nis < 0) colIdx.nis = 0;

      const kelasByName = new Map(
        db.KELAS.map((k) => [k.nama_kelas.trim().toLowerCase(), k.id_kelas])
      );
      const seenNisInFile = new Set<string>();
      const seenNisnInFile = new Set<string>();

      const parsed: ParsedImportRow[] = [];
      for (let i = 1; i < matrix.length; i++) {
        const line = matrix[i];
        if (!line || line.every((c) => !String(c).trim())) continue;
        const get = (idx: number) => String(line[idx] ?? '').trim();

        const nis = get(colIdx.nis);
        const nisn = get(colIdx.nisn);
        const nama = get(colIdx.nama);
        const rawJk = get(colIdx.jk).toUpperCase();
        const jk: Gender = rawJk.startsWith('P') ? 'P' : 'L';
        const rawTgl = get(colIdx.tgl);
        const isoTgl = normalizeDateToISO(rawTgl);
        const kelasNama = get(colIdx.kelas);
        const matchedKelasId = kelasNama ? kelasByName.get(kelasNama.toLowerCase()) || '' : '';
        const rawStatus = get(colIdx.status);
        const matchedStatus =
          VALID_STATUSES.find((s) => s.toLowerCase() === rawStatus.toLowerCase()) || 'Aktif';

        const errors: string[] = [];
        if (!nis) errors.push('NIS wajib diisi');
        if (!nisn) errors.push('NISN wajib diisi');
        if (!nama) errors.push('Nama lengkap wajib diisi');
        if (!rawJk || (!rawJk.startsWith('L') && !rawJk.startsWith('P'))) {
          errors.push('JK harus L atau P');
        }
        if (rawTgl && !isoTgl) {
          errors.push(`Format tanggal tidak valid (${rawTgl})`);
        }
        if (kelasNama && !matchedKelasId) {
          errors.push(`Kelas "${kelasNama}" belum terdaftar`);
        }

        const nisKey = nis.toLowerCase();
        const nisnKey = nisn.toLowerCase();
        if (nis && seenNisInFile.has(nisKey)) errors.push('NIS ganda di dalam file');
        if (nisn && seenNisnInFile.has(nisnKey)) errors.push('NISN ganda di dalam file');
        if (nis) seenNisInFile.add(nisKey);
        if (nisn) seenNisnInFile.add(nisnKey);

        const dupNis = nis ? existingByNis.get(nisKey) : undefined;
        const dupNisn = nisn ? existingByNisn.get(nisnKey) : undefined;
        if (dupNis && dupNisn && dupNis.id_siswa !== dupNisn.id_siswa) {
          errors.push('NIS dan NISN cocok dengan dua siswa berbeda');
        }
        const existingMatch = dupNis || dupNisn || null;

        parsed.push({
          rowNumber: i + 1,
          nis,
          nisn,
          nama_lengkap: nama,
          jenis_kelamin: jk,
          tempat_lahir: get(colIdx.tempat),
          tanggal_lahir: isoTgl,
          agama: get(colIdx.agama),
          alamat: get(colIdx.alamat),
          no_hp_siswa: get(colIdx.hpSiswa),
          nama_ayah: get(colIdx.ayah),
          nama_ibu: get(colIdx.ibu),
          no_hp_ortu: get(colIdx.hpOrtu),
          asal_sekolah: get(colIdx.asal),
          tahun_masuk: get(colIdx.tahun) || new Date().getFullYear().toString(),
          kelas_nama: kelasNama,
          id_kelas: matchedKelasId,
          status: matchedStatus,
          errors,
          duplicateExistingId: existingMatch ? existingMatch.id_siswa : null,
        });
      }

      setRows(parsed);
    } catch (err) {
      setRows([]);
      setParseError(
        err instanceof Error
          ? `Gagal membaca berkas: ${err.message}`
          : 'Gagal membaca berkas Excel/CSV.'
      );
    }
  };

  const summary = useMemo(() => {
    let validNew = 0;
    let duplicates = 0;
    let invalid = 0;
    for (const r of rows) {
      if (r.errors.length > 0) invalid++;
      else if (r.duplicateExistingId) duplicates++;
      else validNew++;
    }
    return { validNew, duplicates, invalid, total: rows.length };
  }, [rows]);

  const handleConfirmImport = async () => {
    const actionableNew = rows.filter((r) => r.errors.length === 0 && !r.duplicateExistingId);
    const actionableUpdate =
      duplicatePolicy === 'update'
        ? rows.filter((r) => r.errors.length === 0 && Boolean(r.duplicateExistingId))
        : [];
    if (actionableNew.length === 0 && actionableUpdate.length === 0) {
      pushToast('info', 'Tidak ada baris valid untuk diimpor.');
      return;
    }

    const now = nowTimestampID();
    const today = todayISO();
    const nextStudents = [...db.SISWA];
    const nextSiswaKelas: SiswaKelas[] = [...db.SISWA_KELAS];
    const usedIds = nextStudents.map((s) => s.id_siswa);

    for (const r of actionableNew) {
      const id = generateNextId('SIS', usedIds);
      usedIds.push(id);
      nextStudents.push({
        id_siswa: id,
        nis: r.nis,
        nisn: r.nisn,
        nama_lengkap: r.nama_lengkap,
        jenis_kelamin: r.jenis_kelamin,
        tempat_lahir: r.tempat_lahir,
        tanggal_lahir: r.tanggal_lahir,
        agama: r.agama,
        alamat: r.alamat,
        no_hp_siswa: r.no_hp_siswa,
        nama_ayah: r.nama_ayah,
        nama_ibu: r.nama_ibu,
        no_hp_ortu: r.no_hp_ortu,
        asal_sekolah: r.asal_sekolah,
        tahun_masuk: r.tahun_masuk,
        id_kelas: r.id_kelas,
        status: r.status,
        dibuat_pada: now,
        diperbarui_pada: now,
      });
      if (r.id_kelas) {
        nextSiswaKelas.push({
          id_siswa_kelas: generateUniqueId('SKL'),
          id_siswa: id,
          id_kelas: r.id_kelas,
          tahun_pelajaran: sekolah.tahun_pelajaran_aktif,
          status: 'Aktif',
          tanggal_masuk: today,
          tanggal_keluar: '',
          catatan: `Impor dari ${fileName}`,
          dibuat_pada: now,
          diperbarui_pada: now,
        });
      }
    }

    for (const r of actionableUpdate) {
      const idx = nextStudents.findIndex((s) => s.id_siswa === r.duplicateExistingId);
      if (idx >= 0) {
        nextStudents[idx] = {
          ...nextStudents[idx],
          nis: r.nis,
          nisn: r.nisn,
          nama_lengkap: r.nama_lengkap,
          jenis_kelamin: r.jenis_kelamin,
          tempat_lahir: r.tempat_lahir || nextStudents[idx].tempat_lahir,
          tanggal_lahir: r.tanggal_lahir || nextStudents[idx].tanggal_lahir,
          agama: r.agama || nextStudents[idx].agama,
          alamat: r.alamat || nextStudents[idx].alamat,
          no_hp_siswa: r.no_hp_siswa || nextStudents[idx].no_hp_siswa,
          nama_ayah: r.nama_ayah || nextStudents[idx].nama_ayah,
          nama_ibu: r.nama_ibu || nextStudents[idx].nama_ibu,
          no_hp_ortu: r.no_hp_ortu || nextStudents[idx].no_hp_ortu,
          asal_sekolah: r.asal_sekolah || nextStudents[idx].asal_sekolah,
          tahun_masuk: r.tahun_masuk || nextStudents[idx].tahun_masuk,
          id_kelas: r.id_kelas || nextStudents[idx].id_kelas,
          status: r.status,
          diperbarui_pada: now,
        };
      }
    }

    const skippedCount = rows.length - actionableNew.length - actionableUpdate.length;
    const saved = await commitSheets(
      { SISWA: nextStudents, SISWA_KELAS: nextSiswaKelas },
      {
        aktivitas: `Mengimpor data siswa dari ${fileName}`,
        modul: 'Data Siswa',
        jenis: 'Impor',
        detail: `${actionableNew.length} baru, ${actionableUpdate.length} diperbarui, ${skippedCount} dilewati`,
      },
      {
        title: 'Konfirmasi Impor Data Siswa',
        message: 'Data siswa valid akan disimpan di penyimpanan perangkat.',
        details: [
          `Siswa baru ditambahkan: ${actionableNew.length}`,
          `Siswa ganda diperbarui: ${actionableUpdate.length}`,
          `Baris dilewati / bermasalah: ${skippedCount}`,
        ],
        confirmLabel: 'Simpan Hasil Impor',
        cancelLabel: 'Batal',
      }
    );

    if (saved) {
      setImportResult({
        added: actionableNew.length,
        updated: actionableUpdate.length,
        skipped: skippedCount,
      });
      setRows([]);
      setFileName('');
      pushToast(
        'success',
        `Impor selesai: ${actionableNew.length} ditambahkan, ${actionableUpdate.length} diperbarui.`
      );
    }
  };

  const exportableStudents = useMemo(() => {
    return db.SISWA.filter((s) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(s.id_kelas)) return false;
      if (expKelas && s.id_kelas !== expKelas) return false;
      if (expTahunMasuk && s.tahun_masuk !== expTahunMasuk) {
        const kelas = kelasMap.get(s.id_kelas);
        if (!kelas || kelas.tahun_pelajaran !== expTahunMasuk) return false;
      }
      if (expStatus && s.status !== expStatus) return false;
      return true;
    });
  }, [allowedClassIds, db.SISWA, expKelas, expStatus, expTahunMasuk, kelasMap]);

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    setParseError('');
    setDownloadingTemplate(format);
    try {
      const sampleClass = db.KELAS[0]?.nama_kelas || 'X-1';
      const result =
        format === 'xlsx'
          ? await downloadStudentTemplateExcel(sampleClass)
          : await downloadStudentTemplateCSV(sampleClass);
      if (result.canceled) return;
      if (!result.ok) {
        const msg = result.error || 'Gagal mengunduh berkas template.';
        setParseError(msg);
        pushToast('error', msg);
        return;
      }
      if (result.method === 'android' || result.method === 'desktop') {
        pushToast('success', `Template tersimpan di: ${result.location}`);
      } else {
        pushToast('success', `Template ${result.location || format.toUpperCase()} sedang diunduh.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat berkas template.';
      setParseError(msg);
      pushToast('error', msg);
    } finally {
      setDownloadingTemplate(null);
    }
  };

  const handleExport = async () => {
    const { headers, rows: outRows } = mapStudentsForExport(exportableStudents, kelasMap);
    const stamp = formatDateID(todayISO()).replace(/\//g, '-');
    const name = `Data_Siswa_${stamp}`;
    const result =
      expFormat === 'xlsx'
        ? await exportRowsToExcel(name, 'DATA_SISWA', headers, outRows)
        : await exportRowsToCSV(name, headers, outRows);
    if (result.canceled) return;
    if (!result.ok) {
      pushToast('error', result.error || 'Gagal mengekspor data siswa.');
      return;
    }
    const detail =
      result.method === 'android' || result.method === 'desktop'
        ? ` Tersimpan di: ${result.location}`
        : '';
    pushToast(
      'success',
      `${exportableStudents.length} data siswa berhasil diekspor (${expFormat.toUpperCase()}).${detail}`
    );
  };

  const tahunOptions = useMemo(() => {
    const set = new Set<string>([
      ...settings.tahunPelajaranList,
      ...db.SISWA.map((s) => s.tahun_masuk).filter(Boolean),
    ]);
    return Array.from(set).sort().reverse();
  }, [db.SISWA, settings.tahunPelajaranList]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Impor & Ekspor Data Siswa"
      subtitle="Mendukung format Excel (.xlsx) dan CSV dengan validasi NIS/NISN ganda."
      size="2xl"
    >
      <div className="mb-5 inline-flex rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setMode('import')}
          className={`h-9 rounded-md px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'import' ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600 hover:text-[#0F2744]'
          }`}
        >
          Impor dari Excel / CSV
        </button>
        <button
          type="button"
          onClick={() => setMode('export')}
          className={`h-9 rounded-md px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'export' ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600 hover:text-[#0F2744]'
          }`}
        >
          Ekspor Data Siswa
        </button>
      </div>

      {mode === 'import' ? (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#0F2744]">
                Unggah berkas daftar siswa (.xlsx atau .csv)
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Kolom wajib: NIS, NISN, Nama Lengkap, dan Jenis Kelamin (L/P). Data yang sudah ada
                tidak akan ditimpa tanpa persetujuan Anda.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={downloadingTemplate !== null}
                onClick={() => void handleDownloadTemplate('xlsx')}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {downloadingTemplate === 'xlsx' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                )}
                <span>Template Excel</span>
              </button>
              <button
                type="button"
                disabled={downloadingTemplate !== null}
                onClick={() => void handleDownloadTemplate('csv')}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {downloadingTemplate === 'csv' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                ) : (
                  <Download className="h-4 w-4 text-[#2563EB]" />
                )}
                <span>Template CSV</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleFilePick(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>Pilih File</span>
              </button>
            </div>
          </div>

          {parseError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {parseError}
            </div>
          )}

          {importResult && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
              Impor berhasil disimpan.{' '}
              <span className="font-mono tabular-nums font-semibold">
                {importResult.added} baru · {importResult.updated} diperbarui ·{' '}
                {importResult.skipped} dilewati.
              </span>
            </div>
          )}

          {rows.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs font-mono tabular-nums text-slate-700">
                  Berkas <span className="font-sans font-semibold text-[#0F2744]">{fileName}</span>{' '}
                  · Total {summary.total} baris ·{' '}
                  <span className="font-semibold text-emerald-700">{summary.validNew} siap ditambah</span>{' '}
                  ·{' '}
                  <span className="font-semibold text-amber-700">{summary.duplicates} ganda</span> ·{' '}
                  <span className="font-semibold text-red-600">{summary.invalid} bermasalah</span>
                </div>

                {summary.duplicates > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <span>Jika NIS/NISN sudah ada:</span>
                    <select
                      value={duplicatePolicy}
                      onChange={(e) => setDuplicatePolicy(e.target.value as 'skip' | 'update')}
                      className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
                    >
                      <option value="skip">Lewati (jangan timpa)</option>
                      <option value="update">Perbarui data yang ada</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr className="border-b border-slate-200">
                      <th className="px-3 py-2">Baris</th>
                      <th className="px-3 py-2">NIS</th>
                      <th className="px-3 py-2">NISN</th>
                      <th className="px-3 py-2">Nama Lengkap</th>
                      <th className="px-3 py-2">JK</th>
                      <th className="px-3 py-2">Tgl Lahir</th>
                      <th className="px-3 py-2">Kelas</th>
                      <th className="px-3 py-2">Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.rowNumber} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-500">
                          {r.rowNumber}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums">{r.nis || '-'}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">{r.nisn || '-'}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {r.nama_lengkap || '-'}
                        </td>
                        <td className="px-3 py-2">{r.jenis_kelamin}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">
                          {formatDateID(r.tanggal_lahir)}
                        </td>
                        <td className="px-3 py-2">{r.kelas_nama || '-'}</td>
                        <td className="px-3 py-2">
                          {r.errors.length > 0 ? (
                            <span className="font-medium text-red-600">{r.errors.join('; ')}</span>
                          ) : r.duplicateExistingId ? (
                            <span className="font-medium text-amber-700">
                              NIS/NISN sudah ada (
                              {duplicatePolicy === 'skip' ? 'akan dilewati' : 'akan diperbarui'})
                            </span>
                          ) : (
                            <span className="font-medium text-emerald-700">Siap diimpor</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRows([]);
                    setFileName('');
                  }}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batalkan Pratinjau
                </button>
                <button
                  type="button"
                  disabled={
                    isMutating ||
                    (summary.validNew === 0 &&
                      (duplicatePolicy === 'skip' || summary.duplicates === 0))
                  }
                  onClick={() => void handleConfirmImport()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
                >
                  {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Impor Data Valid</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Format File</label>
              <select
                value={expFormat}
                onChange={(e) => setExpFormat(e.target.value as 'xlsx' | 'csv')}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kelas</label>
              <select
                value={expKelas}
                onChange={(e) => setExpKelas(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Seluruh Kelas</option>
                {visibleClasses.map((k) => (
                  <option key={k.id_kelas} value={k.id_kelas}>
                    {k.nama_kelas}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Tahun Pelajaran / Masuk
              </label>
              <select
                value={expTahunMasuk}
                onChange={(e) => setExpTahunMasuk(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
              >
                <option value="">Semua Tahun</option>
                {tahunOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status Siswa</label>
              <select
                value={expStatus}
                onChange={(e) => setExpStatus(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Semua Status</option>
                {VALID_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              Jumlah siswa yang akan diekspor:{' '}
              <span className="font-mono font-semibold tabular-nums text-[#0F2744]">
                {exportableStudents.length}
              </span>
            </p>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>Unduh {expFormat === 'xlsx' ? 'Excel' : 'CSV'}</span>
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
