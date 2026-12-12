import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  Guru,
  Kelas,
  MataPelajaran,
  NilaiHarian,
  NilaiTugas,
  NilaiUjian,
  RekapNilai,
  SemesterType,
  SheetName,
  Siswa,
} from '../../types';
import {
  downloadGradeTemplateCSV,
  downloadGradeTemplateExcel,
  exportRowsToCSV,
  exportRowsToExcel,
  exportWorkbookSheetsToExcel,
  parseSpreadsheetFile,
  type ExcelSheetInput,
} from '../../lib/exportUtils';
import {
  calculateWeightedFinal,
  formatDateID,
  formatScore,
  generateUniqueId,
  getPredicate,
  nowTimestampID,
  parseNumber,
  todayISO,
} from '../../lib/utils';
import { Modal } from '../ui/Modal';

export type GradeTabMode = 'harian' | 'tugas' | 'nilai' | 'psat' | 'asas' | 'rekap';
type ImportTargetType = 'harian' | 'tugas' | 'psat' | 'asas' | 'komponen';
type ExportScope = 'active_tab' | 'rekap_mapel' | 'all_mapel_detail' | 'all_subjects_class';

interface ParsedGradeRow {
  rowNumber: number;
  rawIdSiswa: string;
  rawNis: string;
  rawNisn: string;
  rawNama: string;
  matchedStudent: Siswa | null;
  nilai: number | null;
  harian: number | null;
  tugas: number | null;
  psat: number | null;
  asas: number | null;
  lainnya: number | null;
  catatan: string;
  hasExistingValue: boolean;
  errors: string[];
}

interface RecapSnapshotRow {
  siswa: Siswa;
  rataHarian: number | null;
  rataTugas: number | null;
  nilaiPsat: number | null;
  nilaiAsas: number | null;
  nilaiLain: number | null;
  nilaiAkhir: number | null;
  predikat: string;
  keterangan: string;
}

interface Props {
  open: boolean;
  initialMode: 'import' | 'export';
  onClose: () => void;
  activeTab: GradeTabMode;
  tahun: string;
  semester: SemesterType;
  activeKelas: Kelas | null;
  activeMapel: MataPelajaran | null;
  activeGuru: Guru | null;
  roster: Siswa[];
  visibleSubjects: MataPelajaran[];
  effectiveKkm: number;
  selectedSessionTitle: string;
  selectedSessionDate: string;
  scoreDraft: Record<string, { nilai: string; catatan: string }>;
  computedRecap: RecapSnapshotRow[];
  onImported?: (info: {
    target: ImportTargetType;
    sessionKey?: string;
    title?: string;
    tanggal?: string;
  }) => void;
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export const GradeImportExportModal: React.FC<Props> = ({
  open,
  initialMode,
  onClose,
  activeTab,
  tahun,
  semester,
  activeKelas,
  activeMapel,
  activeGuru,
  roster,
  visibleSubjects,
  effectiveKkm,
  selectedSessionTitle,
  selectedSessionDate,
  scoreDraft,
  computedRecap,
  onImported,
}) => {
  const { db, settings, isMutating, commitSheets, pushToast } = useApp();
  const gc = settings.grading;

  const defaultImportTarget: ImportTargetType =
    activeTab === 'tugas'
      ? 'tugas'
      : activeTab === 'psat'
        ? 'psat'
        : activeTab === 'asas'
          ? 'asas'
          : activeTab === 'nilai' || activeTab === 'rekap'
            ? 'komponen'
            : 'harian';

  const [mode, setMode] = useState<'import' | 'export'>(initialMode);
  const [importTarget, setImportTarget] = useState<ImportTargetType>(defaultImportTarget);
  const [sessionTitle, setSessionTitle] = useState(selectedSessionTitle);
  const [sessionDate, setSessionDate] = useState(selectedSessionDate || todayISO());
  const [existingPolicy, setExistingPolicy] = useState<'overwrite' | 'fill_empty'>('overwrite');

  const [fileName, setFileName] = useState('');
  const [rawMatrix, setRawMatrix] = useState<string[][]>([]);
  const [parseError, setParseError] = useState('');
  const [downloadingTemplate, setDownloadingTemplate] = useState<'xlsx' | 'csv' | null>(null);
  const [importResult, setImportResult] = useState<{ saved: number; skipped: number } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Export state
  const [exportScope, setExportScope] = useState<ExportScope>('active_tab');
  const [exportFormat, setExportFormat] = useState<'xlsx' | 'csv'>('xlsx');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setImportTarget(defaultImportTarget);
    setSessionTitle(selectedSessionTitle);
    setSessionDate(selectedSessionDate || todayISO());
    setParseError('');
    setImportResult(null);
    setRawMatrix([]);
    setFileName('');
    setExportScope(activeTab === 'rekap' || activeTab === 'nilai' ? 'rekap_mapel' : 'active_tab');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialMode]);

  const studentLookup = useMemo(() => {
    const byId = new Map<string, Siswa>();
    const byNis = new Map<string, Siswa>();
    const byNisn = new Map<string, Siswa>();
    const byName = new Map<string, Siswa[]>();

    for (const s of roster) {
      byId.set(s.id_siswa.trim().toLowerCase(), s);
      if (s.nis.trim()) byNis.set(s.nis.trim().toLowerCase(), s);
      if (s.nisn.trim()) byNisn.set(s.nisn.trim().toLowerCase(), s);
      const nm = normalizeName(s.nama_lengkap);
      if (nm) {
        const list = byName.get(nm) || [];
        list.push(s);
        byName.set(nm, list);
      }
    }
    return { byId, byNis, byNisn, byName };
  }, [roster]);

  // Precompute existing scores in scope for duplicate/existing awareness
  const existingScores = useMemo(() => {
    const singleSet = new Set<string>();
    const harianSet = new Set<string>();
    const tugasSet = new Set<string>();
    const psatSet = new Set<string>();
    const asasSet = new Set<string>();
    const lainSet = new Set<string>();
    if (!activeKelas || !activeMapel) {
      return { singleSet, harianSet, tugasSet, psatSet, asasSet, lainSet };
    }

    const cleanTitle = sessionTitle.trim();
    const matchScope = (r: {
      tahun_pelajaran: string;
      semester: string;
      id_kelas: string;
      id_mapel: string;
    }) =>
      r.tahun_pelajaran === tahun &&
      r.semester === semester &&
      r.id_kelas === activeKelas.id_kelas &&
      r.id_mapel === activeMapel.id_mapel;

    if (importTarget === 'harian') {
      db.NILAI_HARIAN.forEach((r) => {
        if (matchScope(r) && r.tanggal === sessionDate && r.materi === cleanTitle && r.nilai.trim() !== '') {
          singleSet.add(r.id_siswa);
        }
      });
    } else if (importTarget === 'tugas') {
      db.NILAI_TUGAS.forEach((r) => {
        if (matchScope(r) && r.tanggal === sessionDate && r.nama_tugas === cleanTitle && r.nilai.trim() !== '') {
          singleSet.add(r.id_siswa);
        }
      });
    } else if (importTarget === 'psat') {
      db.NILAI_PSAT.forEach((r) => {
        if (matchScope(r) && r.nilai.trim() !== '') {
          singleSet.add(r.id_siswa);
        }
      });
    } else if (importTarget === 'asas') {
      db.NILAI_ASAS.forEach((r) => {
        if (matchScope(r) && r.nilai.trim() !== '') {
          singleSet.add(r.id_siswa);
        }
      });
    } else if (importTarget === 'komponen') {
      const harianTitle = cleanTitle || `Impor ${gc.labelHarian}`;
      const tugasTitle = cleanTitle || `Impor ${gc.labelTugas}`;
      db.NILAI_HARIAN.forEach((r) => {
        if (matchScope(r) && r.tanggal === sessionDate && r.materi === harianTitle && r.nilai.trim() !== '') {
          harianSet.add(r.id_siswa);
        }
      });
      db.NILAI_TUGAS.forEach((r) => {
        if (matchScope(r) && r.tanggal === sessionDate && r.nama_tugas === tugasTitle && r.nilai.trim() !== '') {
          tugasSet.add(r.id_siswa);
        }
      });
      db.NILAI_PSAT.forEach((r) => {
        if (matchScope(r) && r.nilai.trim() !== '') {
          psatSet.add(r.id_siswa);
        }
      });
      db.NILAI_ASAS.forEach((r) => {
        if (matchScope(r) && r.nilai.trim() !== '') {
          asasSet.add(r.id_siswa);
        }
      });
      db.REKAP_NILAI.forEach((r) => {
        if (matchScope(r) && r.nilai_lain.trim() !== '') {
          lainSet.add(r.id_siswa);
        }
      });
    }
    return { singleSet, harianSet, tugasSet, psatSet, asasSet, lainSet };
  }, [
    activeKelas,
    activeMapel,
    db.NILAI_ASAS,
    db.NILAI_HARIAN,
    db.NILAI_PSAT,
    db.NILAI_TUGAS,
    db.REKAP_NILAI,
    gc.labelHarian,
    gc.labelTugas,
    importTarget,
    semester,
    sessionDate,
    sessionTitle,
    tahun,
  ]);

  const parsedRows = useMemo<ParsedGradeRow[]>(() => {
    if (rawMatrix.length < 2) return [];
    const normHeader = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const rawHeader = rawMatrix[0].map((h) => normHeader(h));

    const findExactOrIncludes = (patterns: string[]): number => {
      const cleanPatterns = patterns.filter(Boolean);
      for (const p of cleanPatterns) {
        const exact = rawHeader.findIndex((h) => h === p);
        if (exact >= 0) return exact;
      }
      for (const p of cleanPatterns) {
        const partial = rawHeader.findIndex((h) => h.includes(p));
        if (partial >= 0) return partial;
      }
      return -1;
    };

    const colId = findExactOrIncludes(['idsiswa']);
    const colNis = rawHeader.findIndex((h) => h === 'nis' || (h.startsWith('nis') && !h.includes('nisn')));
    const colNisn = findExactOrIncludes(['nisn']);
    const colNama = findExactOrIncludes(['namalengkap', 'namasiswa', 'nama']);
    const colCatatan = findExactOrIncludes(['catatan', 'keterangan', 'ket']);

    const colNilai = findExactOrIncludes(['nilaiangka', 'nilaisiswa', 'nilai', 'skor', 'score']);
    const colHarian = findExactOrIncludes([normHeader(gc.labelHarian), 'nilaiharian', 'rataharian', 'harian']);
    const colTugas = findExactOrIncludes([normHeader(gc.labelTugas), 'nilaitugas', 'ratatugas', 'tugas']);
    const colPsat = findExactOrIncludes([normHeader(gc.labelPsat), 'nilaipsat', 'psat', 'pts', 'uts']);
    const colAsas = findExactOrIncludes([normHeader(gc.labelAsas), 'nilaiasas', 'asas', 'pas', 'uas']);
    const colLain = findExactOrIncludes([normHeader(gc.labelLainnya), 'nilailainnya', 'nilailain', 'praktik', 'proyek']);

    const validateScore = (raw: string, label: string, errs: string[]): number | null => {
      if (!raw.trim()) return null;
      const num = parseNumber(raw);
      if (num === null) {
        errs.push(`${label} harus angka`);
        return null;
      }
      if (num < gc.nilaiMin || num > gc.nilaiMax) {
        errs.push(`${label} di luar ${gc.nilaiMin}–${gc.nilaiMax}`);
        return null;
      }
      return Math.round(num * 100) / 100;
    };

    const seenStudentIds = new Set<string>();
    const out: ParsedGradeRow[] = [];

    for (let i = 1; i < rawMatrix.length; i++) {
      const line = rawMatrix[i];
      if (!line || line.every((c) => !String(c).trim())) continue;
      const get = (idx: number) => (idx >= 0 ? String(line[idx] ?? '').trim() : '');

      const rawIdSiswa = get(colId);
      const rawNis = get(colNis);
      const rawNisn = get(colNisn);
      const rawNama = get(colNama);
      const catatan = get(colCatatan);

      const errs: string[] = [];
      let matched: Siswa | null = null;

      if (rawIdSiswa) {
        matched = studentLookup.byId.get(rawIdSiswa.toLowerCase()) || null;
      }
      if (!matched && rawNis) {
        matched = studentLookup.byNis.get(rawNis.toLowerCase()) || null;
      }
      if (!matched && rawNisn) {
        matched = studentLookup.byNisn.get(rawNisn.toLowerCase()) || null;
      }
      if (!matched && rawNama) {
        const candidates = studentLookup.byName.get(normalizeName(rawNama)) || [];
        if (candidates.length === 1) {
          matched = candidates[0];
        } else if (candidates.length > 1) {
          errs.push('Nama siswa ganda di kelas ini (sertakan ID/NIS/NISN)');
        }
      }

      if (!matched && errs.length === 0) {
        errs.push('Siswa tidak ditemukan pada kelas ini');
      }
      if (matched) {
        if (seenStudentIds.has(matched.id_siswa)) {
          errs.push('Siswa tercantum ganda di dalam berkas');
        } else {
          seenStudentIds.add(matched.id_siswa);
        }
      }

      let nilai: number | null = null;
      let harian: number | null = null;
      let tugas: number | null = null;
      let psat: number | null = null;
      let asas: number | null = null;
      let lainnya: number | null = null;

      if (importTarget === 'komponen') {
        harian = validateScore(get(colHarian), gc.labelHarian, errs);
        tugas = validateScore(get(colTugas), gc.labelTugas, errs);
        psat = validateScore(get(colPsat), gc.labelPsat, errs);
        asas = validateScore(get(colAsas), gc.labelAsas, errs);
        if (gc.aktifkanLainnya) {
          lainnya = validateScore(get(colLain), gc.labelLainnya, errs);
        }
        if (
          harian === null &&
          tugas === null &&
          psat === null &&
          asas === null &&
          lainnya === null &&
          colHarian < 0 &&
          colTugas < 0 &&
          colPsat < 0 &&
          colAsas < 0
        ) {
          errs.push('Kolom komponen nilai (Harian/Tugas/PSAT/ASAS) tidak ditemukan di header');
        }
      } else {
        const targetCol =
          colNilai >= 0
            ? colNilai
            : importTarget === 'harian'
              ? colHarian
              : importTarget === 'tugas'
                ? colTugas
                : importTarget === 'psat'
                  ? colPsat
                  : colAsas;
        if (targetCol < 0) {
          errs.push('Kolom "Nilai" tidak ditemukan di baris header');
        } else {
          nilai = validateScore(get(targetCol), 'Nilai', errs);
        }
      }

      const hasAnyValue =
        importTarget === 'komponen'
          ? harian !== null || tugas !== null || psat !== null || asas !== null || lainnya !== null
          : nilai !== null;

      const hasExistingValue = matched
        ? importTarget === 'komponen'
          ? (harian !== null && existingScores.harianSet.has(matched.id_siswa)) ||
            (tugas !== null && existingScores.tugasSet.has(matched.id_siswa)) ||
            (psat !== null && existingScores.psatSet.has(matched.id_siswa)) ||
            (asas !== null && existingScores.asasSet.has(matched.id_siswa)) ||
            (lainnya !== null && existingScores.lainSet.has(matched.id_siswa))
          : existingScores.singleSet.has(matched.id_siswa)
        : false;

      out.push({
        rowNumber: i + 1,
        rawIdSiswa,
        rawNis,
        rawNisn,
        rawNama,
        matchedStudent: matched,
        nilai,
        harian,
        tugas,
        psat,
        asas,
        lainnya,
        catatan,
        hasExistingValue,
        errors: hasAnyValue || errs.length > 0 ? errs : ['Nilai kosong (akan dilewati)'],
      });
    }

    return out;
  }, [
    existingScores,
    gc.aktifkanLainnya,
    gc.labelAsas,
    gc.labelHarian,
    gc.labelLainnya,
    gc.labelPsat,
    gc.labelTugas,
    gc.nilaiMax,
    gc.nilaiMin,
    importTarget,
    rawMatrix,
    studentLookup,
  ]);

  const importSummary = useMemo(() => {
    let readyNew = 0;
    let readyUpdate = 0;
    let skippedExisting = 0;
    let invalidOrEmpty = 0;

    for (const r of parsedRows) {
      if (r.errors.length > 0 || !r.matchedStudent) {
        invalidOrEmpty++;
      } else if (r.hasExistingValue) {
        if (existingPolicy === 'overwrite') readyUpdate++;
        else skippedExisting++;
      } else {
        readyNew++;
      }
    }
    return {
      total: parsedRows.length,
      readyNew,
      readyUpdate,
      skippedExisting,
      invalidOrEmpty,
      actionable: readyNew + readyUpdate,
    };
  }, [existingPolicy, parsedRows]);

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
        setRawMatrix([]);
        setParseError('Berkas tidak memiliki baris nilai (minimal 1 header dan 1 baris data).');
        return;
      }
      setRawMatrix(matrix);
    } catch (err) {
      setRawMatrix([]);
      setParseError(
        err instanceof Error
          ? `Gagal membaca berkas: ${err.message}`
          : 'Gagal membaca berkas Excel/CSV.'
      );
    }
  };

  const handleDownloadTemplate = async (format: 'xlsx' | 'csv') => {
    if (!activeKelas || !activeMapel) return;
    setParseError('');
    setDownloadingTemplate(format);
    try {
      const isMulti = importTarget === 'komponen';
      const headers = isMulti
        ? [
            'No',
            'ID Siswa',
            'NIS',
            'NISN',
            'Nama Lengkap',
            gc.labelHarian,
            gc.labelTugas,
            gc.labelPsat,
            gc.labelAsas,
            ...(gc.aktifkanLainnya ? [gc.labelLainnya] : []),
          ]
        : ['No', 'ID Siswa', 'NIS', 'NISN', 'Nama Lengkap', 'Nilai', 'Catatan'];

      const sampleRows: Array<Array<string | number>> =
        roster.length > 0
          ? roster.map((s, idx) =>
              isMulti
                ? [
                    idx + 1,
                    s.id_siswa,
                    s.nis,
                    s.nisn,
                    s.nama_lengkap,
                    '',
                    '',
                    '',
                    '',
                    ...(gc.aktifkanLainnya ? [''] : []),
                  ]
                : [idx + 1, s.id_siswa, s.nis, s.nisn, s.nama_lengkap, '', '']
            )
          : [
              isMulti
                ? [
                    1,
                    'SIS-0001',
                    '2026001',
                    '',
                    'Contoh Nama Siswa',
                    85,
                    88,
                    82,
                    86,
                    ...(gc.aktifkanLainnya ? [84] : []),
                  ]
                : [1, 'SIS-0001', '2026001', '', 'Contoh Nama Siswa', 85, ''],
            ];

      const labelPart =
        importTarget === 'komponen'
          ? 'Komponen'
          : importTarget === 'harian'
            ? 'Harian'
            : importTarget === 'tugas'
              ? 'Tugas'
              : importTarget === 'psat'
                ? 'PSAT'
                : 'ASAS';
      const baseName = `Template_Nilai_${labelPart}_${sanitizeFilenamePart(activeKelas.nama_kelas)}_${sanitizeFilenamePart(activeMapel.nama_mapel)}`;

      const result =
        format === 'xlsx'
          ? await downloadGradeTemplateExcel({
              filename: `${baseName}.xlsx`,
              headers,
              rows: sampleRows,
              guideRows: [
                [
                  'Kelas & Mapel',
                  `${activeKelas.nama_kelas} — ${activeMapel.nama_mapel} (TA ${tahun} Semester ${semester})`,
                ],
                [
                  'Identitas Siswa',
                  'Jangan ubah ID Siswa / Nama Lengkap agar pencocokan berjalan otomatis (NIS/NISN boleh kosong).',
                ],
                [
                  'Rentang Nilai',
                  `Isi angka antara ${gc.nilaiMin} sampai ${gc.nilaiMax}. Desimal boleh memakai titik (85.5) atau koma (85,5).`,
                ],
                [
                  'Baris Kosong',
                  'Sel nilai yang dibiarkan kosong tidak akan menimpa nilai siswa yang sudah ada.',
                ],
              ],
            })
          : await downloadGradeTemplateCSV(`${baseName}.csv`, headers, sampleRows);

      if (result.canceled) return;
      if (!result.ok) {
        const msg = result.error || 'Gagal mengunduh template nilai.';
        setParseError(msg);
        pushToast('error', msg);
        return;
      }
      if (result.method === 'android' || result.method === 'desktop') {
        pushToast('success', `Template nilai tersimpan di: ${result.location}`);
      } else {
        pushToast(
          'success',
          `Template nilai ${result.location || format.toUpperCase()} sedang diunduh.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat berkas template nilai.';
      setParseError(msg);
      pushToast('error', msg);
    } finally {
      setDownloadingTemplate(null);
    }
  };

  const handleConfirmImport = async () => {
    if (!activeKelas || !activeMapel) return;
    const needsTitle = importTarget === 'harian' || importTarget === 'tugas';
    const cleanTitle = sessionTitle.trim() || (importTarget === 'komponen' ? 'Impor Nilai' : '');
    if (needsTitle && !cleanTitle) {
      pushToast(
        'error',
        importTarget === 'harian'
          ? 'Masukkan nama materi / kompetensi penilaian harian.'
          : 'Masukkan nama tugas terlebih dahulu.'
      );
      return;
    }

    const validRows = parsedRows.filter((r) => {
      if (r.errors.length > 0 || !r.matchedStudent) return false;
      if (r.hasExistingValue && existingPolicy === 'fill_empty') return false;
      return true;
    });

    if (validRows.length === 0) {
      pushToast('info', 'Tidak ada baris nilai valid untuk diimpor.');
      return;
    }

    const now = nowTimestampID();
    const usedGuruId = activeGuru?.id_guru || '';
    const updates: Partial<{ [K in SheetName]: (typeof db)[K] }> = {};

    const matchBase = (r: {
      tahun_pelajaran: string;
      semester: string;
      id_kelas: string;
      id_mapel: string;
    }) =>
      r.tahun_pelajaran === tahun &&
      r.semester === semester &&
      r.id_kelas === activeKelas.id_kelas &&
      r.id_mapel === activeMapel.id_mapel;

    if (importTarget === 'harian') {
      const importedByStudent = new Map(
        validRows.map((r) => [r.matchedStudent!.id_siswa, r])
      );
      const next = db.NILAI_HARIAN.filter(
        (r) =>
          !(
            matchBase(r) &&
            r.tanggal === sessionDate &&
            r.materi === cleanTitle &&
            importedByStudent.has(r.id_siswa)
          )
      );
      validRows.forEach((r) => {
        if (r.nilai === null || !r.matchedStudent) return;
        next.push({
          id_nilai: generateUniqueId('NHR'),
          tahun_pelajaran: tahun,
          semester,
          id_kelas: activeKelas.id_kelas,
          id_mapel: activeMapel.id_mapel,
          id_guru: usedGuruId,
          tanggal: sessionDate,
          materi: cleanTitle,
          id_siswa: r.matchedStudent.id_siswa,
          nilai: String(r.nilai),
          catatan: r.catatan,
          dibuat_pada: now,
          diperbarui_pada: now,
        });
      });
      updates.NILAI_HARIAN = next;
    } else if (importTarget === 'tugas') {
      const importedByStudent = new Map(
        validRows.map((r) => [r.matchedStudent!.id_siswa, r])
      );
      const next = db.NILAI_TUGAS.filter(
        (r) =>
          !(
            matchBase(r) &&
            r.tanggal === sessionDate &&
            r.nama_tugas === cleanTitle &&
            importedByStudent.has(r.id_siswa)
          )
      );
      validRows.forEach((r) => {
        if (r.nilai === null || !r.matchedStudent) return;
        next.push({
          id_nilai: generateUniqueId('NTG'),
          tahun_pelajaran: tahun,
          semester,
          id_kelas: activeKelas.id_kelas,
          id_mapel: activeMapel.id_mapel,
          id_guru: usedGuruId,
          tanggal: sessionDate,
          nama_tugas: cleanTitle,
          id_siswa: r.matchedStudent.id_siswa,
          nilai: String(r.nilai),
          catatan: r.catatan,
          dibuat_pada: now,
          diperbarui_pada: now,
        });
      });
      updates.NILAI_TUGAS = next;
    } else if (importTarget === 'psat' || importTarget === 'asas') {
      const sheetName = importTarget === 'psat' ? 'NILAI_PSAT' : 'NILAI_ASAS';
      const prefix = importTarget === 'psat' ? 'PST' : 'ASS';
      const importedByStudent = new Map(
        validRows.map((r) => [r.matchedStudent!.id_siswa, r])
      );
      const next: NilaiUjian[] = db[sheetName].filter(
        (r) => !(matchBase(r) && importedByStudent.has(r.id_siswa))
      );
      validRows.forEach((r) => {
        if (r.nilai === null || !r.matchedStudent) return;
        next.push({
          id_nilai: generateUniqueId(prefix),
          tahun_pelajaran: tahun,
          semester,
          id_kelas: activeKelas.id_kelas,
          id_mapel: activeMapel.id_mapel,
          id_guru: usedGuruId,
          tanggal: sessionDate,
          id_siswa: r.matchedStudent.id_siswa,
          nilai: String(r.nilai),
          catatan: r.catatan,
          dibuat_pada: now,
          diperbarui_pada: now,
        });
      });
      updates[sheetName] = next;
    } else {
      // komponen multi-column import
      const harianTitle = cleanTitle || `Impor ${gc.labelHarian}`;
      const tugasTitle = cleanTitle || `Impor ${gc.labelTugas}`;

      const harianIds = new Set(
        validRows.filter((r) => r.harian !== null && r.matchedStudent).map((r) => r.matchedStudent!.id_siswa)
      );
      if (harianIds.size > 0) {
        const nextHarian: NilaiHarian[] = db.NILAI_HARIAN.filter(
          (r) => !(matchBase(r) && r.tanggal === sessionDate && r.materi === harianTitle && harianIds.has(r.id_siswa))
        );
        validRows.forEach((r) => {
          if (r.harian === null || !r.matchedStudent) return;
          nextHarian.push({
            id_nilai: generateUniqueId('NHR'),
            tahun_pelajaran: tahun,
            semester,
            id_kelas: activeKelas.id_kelas,
            id_mapel: activeMapel.id_mapel,
            id_guru: usedGuruId,
            tanggal: sessionDate,
            materi: harianTitle,
            id_siswa: r.matchedStudent.id_siswa,
            nilai: String(r.harian),
            catatan: r.catatan,
            dibuat_pada: now,
            diperbarui_pada: now,
          });
        });
        updates.NILAI_HARIAN = nextHarian;
      }

      const tugasIds = new Set(
        validRows.filter((r) => r.tugas !== null && r.matchedStudent).map((r) => r.matchedStudent!.id_siswa)
      );
      if (tugasIds.size > 0) {
        const nextTugas: NilaiTugas[] = db.NILAI_TUGAS.filter(
          (r) => !(matchBase(r) && r.tanggal === sessionDate && r.nama_tugas === tugasTitle && tugasIds.has(r.id_siswa))
        );
        validRows.forEach((r) => {
          if (r.tugas === null || !r.matchedStudent) return;
          nextTugas.push({
            id_nilai: generateUniqueId('NTG'),
            tahun_pelajaran: tahun,
            semester,
            id_kelas: activeKelas.id_kelas,
            id_mapel: activeMapel.id_mapel,
            id_guru: usedGuruId,
            tanggal: sessionDate,
            nama_tugas: tugasTitle,
            id_siswa: r.matchedStudent.id_siswa,
            nilai: String(r.tugas),
            catatan: r.catatan,
            dibuat_pada: now,
            diperbarui_pada: now,
          });
        });
        updates.NILAI_TUGAS = nextTugas;
      }

      const psatIds = new Set(
        validRows.filter((r) => r.psat !== null && r.matchedStudent).map((r) => r.matchedStudent!.id_siswa)
      );
      if (psatIds.size > 0) {
        const nextPsat: NilaiUjian[] = db.NILAI_PSAT.filter(
          (r) => !(matchBase(r) && psatIds.has(r.id_siswa))
        );
        validRows.forEach((r) => {
          if (r.psat === null || !r.matchedStudent) return;
          nextPsat.push({
            id_nilai: generateUniqueId('PST'),
            tahun_pelajaran: tahun,
            semester,
            id_kelas: activeKelas.id_kelas,
            id_mapel: activeMapel.id_mapel,
            id_guru: usedGuruId,
            tanggal: sessionDate,
            id_siswa: r.matchedStudent.id_siswa,
            nilai: String(r.psat),
            catatan: r.catatan,
            dibuat_pada: now,
            diperbarui_pada: now,
          });
        });
        updates.NILAI_PSAT = nextPsat;
      }

      const asasIds = new Set(
        validRows.filter((r) => r.asas !== null && r.matchedStudent).map((r) => r.matchedStudent!.id_siswa)
      );
      if (asasIds.size > 0) {
        const nextAsas: NilaiUjian[] = db.NILAI_ASAS.filter(
          (r) => !(matchBase(r) && asasIds.has(r.id_siswa))
        );
        validRows.forEach((r) => {
          if (r.asas === null || !r.matchedStudent) return;
          nextAsas.push({
            id_nilai: generateUniqueId('ASS'),
            tahun_pelajaran: tahun,
            semester,
            id_kelas: activeKelas.id_kelas,
            id_mapel: activeMapel.id_mapel,
            id_guru: usedGuruId,
            tanggal: sessionDate,
            id_siswa: r.matchedStudent.id_siswa,
            nilai: String(r.asas),
            catatan: r.catatan,
            dibuat_pada: now,
            diperbarui_pada: now,
          });
        });
        updates.NILAI_ASAS = nextAsas;
      }

      const lainMap = new Map<string, number>();
      validRows.forEach((r) => {
        if (r.lainnya !== null && r.matchedStudent) {
          lainMap.set(r.matchedStudent.id_siswa, r.lainnya);
        }
      });
      if (lainMap.size > 0) {
        const nextRekap: RekapNilai[] = db.REKAP_NILAI.filter(
          (r) => !(matchBase(r) && lainMap.has(r.id_siswa))
        );
        lainMap.forEach((val, idSiswa) => {
          const prev = db.REKAP_NILAI.find((r) => matchBase(r) && r.id_siswa === idSiswa);
          nextRekap.push({
            id_rekap: prev?.id_rekap || generateUniqueId('RKP'),
            tahun_pelajaran: tahun,
            semester,
            id_kelas: activeKelas.id_kelas,
            id_mapel: activeMapel.id_mapel,
            id_siswa: idSiswa,
            rata_harian: prev?.rata_harian || '',
            rata_tugas: prev?.rata_tugas || '',
            nilai_psat: prev?.nilai_psat || '',
            nilai_asas: prev?.nilai_asas || '',
            nilai_lain: String(val),
            nilai_akhir: prev?.nilai_akhir || '',
            kkm: prev?.kkm || String(effectiveKkm),
            predikat: prev?.predikat || '',
            keterangan: prev?.keterangan || '',
            diperbarui_pada: now,
          });
        });
        updates.REKAP_NILAI = nextRekap;
      }
    }

    const jenisLabel =
      importTarget === 'harian'
        ? gc.labelHarian
        : importTarget === 'tugas'
          ? gc.labelTugas
          : importTarget === 'psat'
            ? gc.labelPsat
            : importTarget === 'asas'
              ? gc.labelAsas
              : 'Semua Komponen Nilai';
    const skippedCount = parsedRows.length - validRows.length;

    const ok = await commitSheets(
      updates,
      {
        aktivitas: `Mengimpor ${jenisLabel} ${activeMapel.nama_mapel} (${activeKelas.nama_kelas}) dari ${fileName}`,
        modul: 'Penilaian',
        jenis: 'Impor',
        detail: `${validRows.length} siswa disimpan · ${skippedCount} dilewati`,
      },
      {
        title: `Konfirmasi Impor ${jenisLabel}`,
        message: `Simpan nilai hasil impor untuk kelas ${activeKelas.nama_kelas} mata pelajaran ${activeMapel.nama_mapel}?`,
        details: [
          `Nilai siswa valid disimpan: ${validRows.length}`,
          `Baris dilewati / bermasalah: ${skippedCount}`,
          ...(needsTitle ? [`Sesi: ${cleanTitle} (${formatDateID(sessionDate)})`] : []),
        ],
        confirmLabel: 'Simpan Nilai Impor',
        cancelLabel: 'Batal',
      }
    );

    if (ok) {
      setImportResult({ saved: validRows.length, skipped: skippedCount });
      setRawMatrix([]);
      setFileName('');
      pushToast('success', `Impor nilai selesai: ${validRows.length} siswa berhasil disimpan.`);
      onImported?.({
        target: importTarget,
        sessionKey: needsTitle ? `${sessionDate}||${cleanTitle}` : undefined,
        title: cleanTitle,
        tanggal: sessionDate,
      });
    }
  };

  // Export calculation & execution
  const exportPreviewCount = useMemo(() => {
    if (!activeKelas || !activeMapel) return 0;
    if (exportScope === 'all_subjects_class') {
      return roster.length * Math.max(1, visibleSubjects.length);
    }
    if (exportScope === 'all_mapel_detail') {
      return roster.length;
    }
    return roster.length;
  }, [activeKelas, activeMapel, exportScope, roster.length, visibleSubjects.length]);

  const handleConfirmExport = async () => {
    if (!activeKelas || !activeMapel) return;
    setExporting(true);
    try {
      const stamp = formatDateID(todayISO()).replace(/\//g, '-');
      const kelasSlug = sanitizeFilenamePart(activeKelas.nama_kelas);
      const mapelSlug = sanitizeFilenamePart(activeMapel.nama_mapel);

      let result;

      if (exportScope === 'active_tab' && (activeTab === 'harian' || activeTab === 'tugas' || activeTab === 'psat' || activeTab === 'asas')) {
        const kindLabel =
          activeTab === 'harian'
            ? `${gc.labelHarian}_${selectedSessionTitle || 'Sesi'}`
            : activeTab === 'tugas'
              ? `${gc.labelTugas}_${selectedSessionTitle || 'Sesi'}`
              : activeTab === 'psat'
                ? gc.labelPsat
                : gc.labelAsas;
        const headers = ['No', 'ID Siswa', 'NIS', 'NISN', 'Nama Siswa', 'JK', 'Nilai', 'Catatan'];
        const rows = roster.map((s, idx) => [
          idx + 1,
          s.id_siswa,
          s.nis || '-',
          s.nisn || '-',
          s.nama_lengkap,
          s.jenis_kelamin,
          scoreDraft[s.id_siswa]?.nilai || '',
          scoreDraft[s.id_siswa]?.catatan || '',
        ]);
        const filename = `Nilai_${sanitizeFilenamePart(kindLabel)}_${kelasSlug}_${mapelSlug}_${stamp}`;
        result =
          exportFormat === 'xlsx'
            ? await exportRowsToExcel(filename, kindLabel, headers, rows)
            : await exportRowsToCSV(filename, headers, rows);
      } else if (exportScope === 'rekap_mapel' || exportScope === 'active_tab') {
        const headers = [
          'No',
          'ID Siswa',
          'NIS',
          'NISN',
          'Nama Siswa',
          `${gc.labelHarian} (${gc.bobotHarian}%)`,
          `${gc.labelTugas} (${gc.bobotTugas}%)`,
          `${gc.labelPsat} (${gc.bobotPsat}%)`,
          `${gc.labelAsas} (${gc.bobotAsas}%)`,
          ...(gc.aktifkanLainnya ? [`${gc.labelLainnya} (${gc.bobotLainnya}%)`] : []),
          'Nilai Akhir',
          'Predikat',
          'Keterangan',
        ];
        const rows = computedRecap.map((r, i) => [
          i + 1,
          r.siswa.id_siswa,
          r.siswa.nis || '-',
          r.siswa.nisn || '-',
          r.siswa.nama_lengkap,
          formatScore(r.rataHarian),
          formatScore(r.rataTugas),
          formatScore(r.nilaiPsat),
          formatScore(r.nilaiAsas),
          ...(gc.aktifkanLainnya ? [formatScore(r.nilaiLain)] : []),
          formatScore(r.nilaiAkhir),
          r.predikat,
          r.keterangan,
        ]);
        const filename = `Rekap_Nilai_${kelasSlug}_${mapelSlug}_${stamp}`;
        result =
          exportFormat === 'xlsx'
            ? await exportRowsToExcel(filename, 'REKAP_NILAI', headers, rows)
            : await exportRowsToCSV(filename, headers, rows);
      } else if (exportScope === 'all_mapel_detail') {
        const scopeFilter = (r: {
          tahun_pelajaran: string;
          semester: string;
          id_kelas: string;
          id_mapel: string;
        }) =>
          r.tahun_pelajaran === tahun &&
          r.semester === semester &&
          r.id_kelas === activeKelas.id_kelas &&
          r.id_mapel === activeMapel.id_mapel;

        const studentMap = new Map(roster.map((s) => [s.id_siswa, s]));
        const hRows = db.NILAI_HARIAN.filter(scopeFilter);
        const tRows = db.NILAI_TUGAS.filter(scopeFilter);
        const pRows = db.NILAI_PSAT.filter(scopeFilter);
        const aRows = db.NILAI_ASAS.filter(scopeFilter);

        if (exportFormat === 'xlsx') {
          const sheets: ExcelSheetInput[] = [
            {
              name: 'REKAP_AKHIR',
              headers: [
                'No',
                'ID Siswa',
                'NIS',
                'Nama Siswa',
                gc.labelHarian,
                gc.labelTugas,
                gc.labelPsat,
                gc.labelAsas,
                ...(gc.aktifkanLainnya ? [gc.labelLainnya] : []),
                'Nilai Akhir',
                'Predikat',
                'Keterangan',
              ],
              rows: computedRecap.map((r, i) => [
                i + 1,
                r.siswa.id_siswa,
                r.siswa.nis || '-',
                r.siswa.nama_lengkap,
                formatScore(r.rataHarian),
                formatScore(r.rataTugas),
                formatScore(r.nilaiPsat),
                formatScore(r.nilaiAsas),
                ...(gc.aktifkanLainnya ? [formatScore(r.nilaiLain)] : []),
                formatScore(r.nilaiAkhir),
                r.predikat,
                r.keterangan,
              ]),
            },
            {
              name: 'NILAI_HARIAN',
              headers: ['Tanggal', 'Materi / Kompetensi', 'ID Siswa', 'NIS', 'Nama Siswa', 'Nilai', 'Catatan'],
              rows: hRows.map((r) => {
                const st = studentMap.get(r.id_siswa);
                return [
                  formatDateID(r.tanggal),
                  r.materi,
                  r.id_siswa,
                  st?.nis || '-',
                  st?.nama_lengkap || r.id_siswa,
                  r.nilai,
                  r.catatan,
                ];
              }),
            },
            {
              name: 'NILAI_TUGAS',
              headers: ['Tanggal', 'Nama Tugas', 'ID Siswa', 'NIS', 'Nama Siswa', 'Nilai', 'Catatan'],
              rows: tRows.map((r) => {
                const st = studentMap.get(r.id_siswa);
                return [
                  formatDateID(r.tanggal),
                  r.nama_tugas,
                  r.id_siswa,
                  st?.nis || '-',
                  st?.nama_lengkap || r.id_siswa,
                  r.nilai,
                  r.catatan,
                ];
              }),
            },
            {
              name: 'UJIAN_PSAT_ASAS',
              headers: ['Jenis', 'Tanggal', 'ID Siswa', 'NIS', 'Nama Siswa', 'Nilai', 'Catatan'],
              rows: [
                ...pRows.map((r) => {
                  const st = studentMap.get(r.id_siswa);
                  return [
                    gc.labelPsat,
                    formatDateID(r.tanggal),
                    r.id_siswa,
                    st?.nis || '-',
                    st?.nama_lengkap || r.id_siswa,
                    r.nilai,
                    r.catatan,
                  ];
                }),
                ...aRows.map((r) => {
                  const st = studentMap.get(r.id_siswa);
                  return [
                    gc.labelAsas,
                    formatDateID(r.tanggal),
                    r.id_siswa,
                    st?.nis || '-',
                    st?.nama_lengkap || r.id_siswa,
                    r.nilai,
                    r.catatan,
                  ];
                }),
              ],
            },
          ];
          result = await exportWorkbookSheetsToExcel(
            `Lengkap_Nilai_${kelasSlug}_${mapelSlug}_${stamp}`,
            sheets
          );
        } else {
          const headers = ['Komponen', 'Tanggal', 'Judul Sesi', 'ID Siswa', 'NIS', 'Nama Siswa', 'Nilai', 'Catatan'];
          const rows: Array<Array<string | number>> = [
            ...hRows.map((r) => {
              const st = studentMap.get(r.id_siswa);
              return [gc.labelHarian, formatDateID(r.tanggal), r.materi, r.id_siswa, st?.nis || '-', st?.nama_lengkap || r.id_siswa, r.nilai, r.catatan];
            }),
            ...tRows.map((r) => {
              const st = studentMap.get(r.id_siswa);
              return [gc.labelTugas, formatDateID(r.tanggal), r.nama_tugas, r.id_siswa, st?.nis || '-', st?.nama_lengkap || r.id_siswa, r.nilai, r.catatan];
            }),
            ...pRows.map((r) => {
              const st = studentMap.get(r.id_siswa);
              return [gc.labelPsat, formatDateID(r.tanggal), gc.labelPsat, r.id_siswa, st?.nis || '-', st?.nama_lengkap || r.id_siswa, r.nilai, r.catatan];
            }),
            ...aRows.map((r) => {
              const st = studentMap.get(r.id_siswa);
              return [gc.labelAsas, formatDateID(r.tanggal), gc.labelAsas, r.id_siswa, st?.nis || '-', st?.nama_lengkap || r.id_siswa, r.nilai, r.catatan];
            }),
          ];
          result = await exportRowsToCSV(
            `Rincian_Nilai_${kelasSlug}_${mapelSlug}_${stamp}`,
            headers,
            rows
          );
        }
      } else {
        // all_subjects_class: Rekap semua mata pelajaran untuk kelas aktif
        const headers = [
          'Mata Pelajaran',
          'ID Siswa',
          'NIS',
          'Nama Siswa',
          gc.labelHarian,
          gc.labelTugas,
          gc.labelPsat,
          gc.labelAsas,
          ...(gc.aktifkanLainnya ? [gc.labelLainnya] : []),
          'Nilai Akhir',
          'Predikat',
          'Keterangan',
        ];
        const allRows: Array<Array<string | number>> = [];
        const avgFor = (vals: Array<number | null>) => {
          const valid = vals.filter((v): v is number => v !== null);
          if (valid.length === 0) return null;
          return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 100) / 100;
        };

        for (const m of visibleSubjects) {
          const kkmMapel = parseNumber(m.kkm) ?? gc.kkmDefault;
          const matchSub = (r: {
            tahun_pelajaran: string;
            semester: string;
            id_kelas: string;
            id_mapel: string;
          }) =>
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === m.id_mapel;

          const hList = db.NILAI_HARIAN.filter(matchSub);
          const tList = db.NILAI_TUGAS.filter(matchSub);
          const pMap = new Map(db.NILAI_PSAT.filter(matchSub).map((r) => [r.id_siswa, parseNumber(r.nilai)]));
          const aMap = new Map(db.NILAI_ASAS.filter(matchSub).map((r) => [r.id_siswa, parseNumber(r.nilai)]));
          const lMap = new Map(db.REKAP_NILAI.filter(matchSub).map((r) => [r.id_siswa, parseNumber(r.nilai_lain)]));

          for (const s of roster) {
            const rataH = avgFor(hList.filter((r) => r.id_siswa === s.id_siswa).map((r) => parseNumber(r.nilai)));
            const rataT = avgFor(tList.filter((r) => r.id_siswa === s.id_siswa).map((r) => parseNumber(r.nilai)));
            const psat = pMap.get(s.id_siswa) ?? null;
            const asas = aMap.get(s.id_siswa) ?? null;
            const lain = gc.aktifkanLainnya ? lMap.get(s.id_siswa) ?? null : null;
            const akhir = calculateWeightedFinal(
              { harian: rataH, tugas: rataT, psat, asas, lainnya: lain },
              gc
            );
            const pred = getPredicate(akhir, gc);
            const ket =
              akhir === null
                ? 'Belum Lengkap'
                : !gc.sudahDikonfigurasi
                  ? `Perlu Verifikasi ${gc.istilahKetuntasan}`
                  : akhir >= kkmMapel
                    ? 'Tuntas'
                    : 'Belum Tuntas';
            allRows.push([
              m.nama_mapel,
              s.id_siswa,
              s.nis || '-',
              s.nama_lengkap,
              formatScore(rataH),
              formatScore(rataT),
              formatScore(psat),
              formatScore(asas),
              ...(gc.aktifkanLainnya ? [formatScore(lain)] : []),
              formatScore(akhir),
              pred,
              ket,
            ]);
          }
        }

        const filename = `Rekap_Semua_Mapel_${kelasSlug}_${stamp}`;
        result =
          exportFormat === 'xlsx'
            ? await exportRowsToExcel(filename, 'REKAP_SEMUA_MAPEL', headers, allRows)
            : await exportRowsToCSV(filename, headers, allRows);
      }

      if (result.canceled) return;
      if (!result.ok) {
        pushToast('error', result.error || 'Gagal mengekspor data penilaian.');
        return;
      }
      const locNote =
        result.method === 'android' || result.method === 'desktop'
          ? ` Tersimpan di: ${result.location}`
          : '';
      pushToast(
        'success',
        `Data penilaian berhasil diekspor (${exportFormat.toUpperCase()}).${locNote}`
      );
    } finally {
      setExporting(false);
    }
  };

  const needsSessionMeta = importTarget === 'harian' || importTarget === 'tugas';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Impor & Ekspor Penilaian"
      subtitle={
        activeKelas && activeMapel
          ? `${activeKelas.nama_kelas} · ${activeMapel.nama_mapel} · TA ${tahun} (${semester})`
          : 'Pilih kelas dan mata pelajaran terlebih dahulu.'
      }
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
          Ekspor Nilai
        </button>
      </div>

      {!activeKelas || !activeMapel ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
          Pilih kelas dan mata pelajaran di halaman penilaian terlebih dahulu.
        </div>
      ) : mode === 'import' ? (
        <div className="space-y-4">
          {/* Import target & metadata */}
          <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Jenis Penilaian</label>
              <select
                value={importTarget}
                onChange={(e) => {
                  setImportTarget(e.target.value as ImportTargetType);
                  setImportResult(null);
                }}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F2744]"
              >
                <option value="harian">{gc.labelHarian}</option>
                <option value="tugas">{gc.labelTugas}</option>
                <option value="psat">{gc.labelPsat}</option>
                <option value="asas">{gc.labelAsas}</option>
                <option value="komponen">Semua Komponen Sekaligus</option>
              </select>
            </div>

            {needsSessionMeta ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {importTarget === 'harian' ? 'Materi / Kompetensi' : 'Nama Tugas'}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder={
                    importTarget === 'harian' ? 'Contoh: UH 1 Bab 1' : 'Contoh: Tugas 1'
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            ) : importTarget === 'komponen' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Label Sesi Harian / Tugas (opsional)
                </label>
                <input
                  type="text"
                  value={sessionTitle}
                  onChange={(e) => setSessionTitle(e.target.value)}
                  placeholder="Default: Impor Nilai"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Tanggal Penilaian ({formatDateID(sessionDate)})
              </label>
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Template & upload box */}
          <div className="flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-[#0F2744]">
                Unduh template daftar siswa {activeKelas.nama_kelas} lalu unggah hasil pengisian
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Pencocokan otomatis memakai ID Siswa, NIS, NISN, atau Nama Lengkap ({gc.nilaiMin}–
                {gc.nilaiMax}).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={downloadingTemplate !== null}
                onClick={() => void handleDownloadTemplate('xlsx')}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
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
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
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
              Impor nilai berhasil disimpan.{' '}
              <span className="font-mono tabular-nums font-semibold">
                {importResult.saved} disimpan · {importResult.skipped} dilewati.
              </span>
            </div>
          )}

          {parsedRows.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs font-mono tabular-nums text-slate-700">
                  Berkas <span className="font-sans font-semibold text-[#0F2744]">{fileName}</span>{' '}
                  · Total {importSummary.total} baris ·{' '}
                  <span className="font-semibold text-emerald-700">
                    {importSummary.actionable} siap disimpan
                  </span>{' '}
                  ·{' '}
                  <span className="font-semibold text-red-600">
                    {importSummary.invalidOrEmpty + importSummary.skippedExisting} dilewati
                  </span>
                </div>

                {(importSummary.readyUpdate > 0 || importSummary.skippedExisting > 0) && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                    <span>Jika nilai sudah ada:</span>
                    <select
                      value={existingPolicy}
                      onChange={(e) =>
                        setExistingPolicy(e.target.value as 'overwrite' | 'fill_empty')
                      }
                      className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
                    >
                      <option value="overwrite">Timpa dengan nilai baru</option>
                      <option value="fill_empty">Hanya isi yang kosong</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 text-slate-600">
                    <tr className="border-b border-slate-200">
                      <th className="px-3 py-2">Baris</th>
                      <th className="px-3 py-2">NIS / ID</th>
                      <th className="px-3 py-2">Siswa di Kelas</th>
                      <th className="px-3 py-2 text-right">Nilai</th>
                      <th className="px-3 py-2">Catatan</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((r) => {
                      const nilaiDisplay =
                        importTarget === 'komponen'
                          ? [
                              r.harian !== null ? `H:${formatScore(r.harian)}` : '',
                              r.tugas !== null ? `T:${formatScore(r.tugas)}` : '',
                              r.psat !== null ? `P:${formatScore(r.psat)}` : '',
                              r.asas !== null ? `A:${formatScore(r.asas)}` : '',
                              r.lainnya !== null ? `L:${formatScore(r.lainnya)}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '-'
                          : formatScore(r.nilai);

                      return (
                        <tr key={r.rowNumber} className="hover:bg-slate-50/80">
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-500">
                            {r.rowNumber}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                            {r.matchedStudent?.nis || r.rawNis || r.rawIdSiswa || '-'}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#0F2744]">
                            {r.matchedStudent ? r.matchedStudent.nama_lengkap : r.rawNama || '-'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                            {nilaiDisplay}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{r.catatan || '-'}</td>
                          <td className="px-3 py-2">
                            {r.errors.length > 0 ? (
                              <span className="font-medium text-red-600">{r.errors.join('; ')}</span>
                            ) : r.hasExistingValue ? (
                              <span className="font-medium text-amber-700">
                                {existingPolicy === 'overwrite'
                                  ? 'Akan memperbarui nilai'
                                  : 'Dilewati (sudah ada nilai)'}
                              </span>
                            ) : (
                              <span className="font-medium text-emerald-700">Siap diimpor</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRawMatrix([]);
                    setFileName('');
                  }}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batalkan Pratinjau
                </button>
                <button
                  type="button"
                  disabled={isMutating || importSummary.actionable === 0}
                  onClick={() => void handleConfirmImport()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
                >
                  {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Impor {importSummary.actionable} Nilai</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Cakupan Ekspor</label>
              <select
                value={exportScope}
                onChange={(e) => setExportScope(e.target.value as ExportScope)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {(activeTab === 'harian' ||
                  activeTab === 'tugas' ||
                  activeTab === 'psat' ||
                  activeTab === 'asas') && (
                  <option value="active_tab">
                    Sesi / Tab Aktif (
                    {activeTab === 'harian'
                      ? `${gc.labelHarian}${selectedSessionTitle ? `: ${selectedSessionTitle}` : ''}`
                      : activeTab === 'tugas'
                        ? `${gc.labelTugas}${selectedSessionTitle ? `: ${selectedSessionTitle}` : ''}`
                        : activeTab === 'psat'
                          ? gc.labelPsat
                          : gc.labelAsas}
                    )
                  </option>
                )}
                <option value="rekap_mapel">
                  Rekap Nilai Akhir ({activeMapel.nama_mapel} · {activeKelas.nama_kelas})
                </option>
                <option value="all_mapel_detail">
                  Lengkap Semua Sesi & Rekap ({activeMapel.nama_mapel} · {activeKelas.nama_kelas})
                </option>
                <option value="all_subjects_class">
                  Rekap Semua Mata Pelajaran ({activeKelas.nama_kelas})
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Format Berkas</label>
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as 'xlsx' | 'csv')}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
            {exportScope === 'all_mapel_detail' && exportFormat === 'xlsx'
              ? 'Berkas Excel akan berisi 4 lembar kerja: Rekap Akhir, Nilai Harian, Nilai Tugas, dan Nilai PSAT/ASAS.'
              : exportScope === 'all_subjects_class'
                ? `Mengekspor rekap komponen nilai untuk ${visibleSubjects.length} mata pelajaran pada kelas ${activeKelas.nama_kelas}.`
                : `Mengekspor data nilai ${roster.length} siswa aktif pada kelas ${activeKelas.nama_kelas}.`}
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              Estimasi baris data:{' '}
              <span className="font-mono font-semibold tabular-nums text-[#0F2744]">
                {exportPreviewCount}
              </span>
            </p>
            <button
              type="button"
              disabled={exporting || roster.length === 0}
              onClick={() => void handleConfirmExport()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Unduh {exportFormat === 'xlsx' ? 'Excel' : 'CSV'}</span>
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
