import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  Guru,
  JenisPerangkat,
  Kelas,
  MataPelajaran,
  PerangkatPembelajaran,
  SemesterType,
  StatusPerangkat,
} from '../../types';
import {
  downloadPerangkatTemplateCSV,
  downloadPerangkatTemplateExcel,
  exportPerangkatAttachmentsZip,
  exportPerangkatBundleZip,
  exportPerangkatListToCSV,
  exportPerangkatListToExcel,
  exportPerangkatListToPDF,
  exportPerangkatToMarkdown,
  exportPerangkatToPDF,
  exportPerangkatToWordDocx,
  extractDocumentFromFile,
  JENIS_PERANGKAT_LIST,
  STATUS_PERANGKAT_LIST,
  TINGKAT_PERANGKAT_LIST,
  type ExtractedDocumentDraft,
  type PerangkatExportContext,
} from '../../lib/documentUtils';
import { parseSpreadsheetFile } from '../../lib/exportUtils';
import { deleteLocalDocumentFile, formatBytes, saveLocalDocumentFile } from '../../lib/localDb';
import { generateUniqueId, nowTimestampID } from '../../lib/utils';
import { Modal } from '../ui/Modal';

interface QueuedDocItem extends ExtractedDocumentDraft {
  queueId: string;
  id_kelas: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  id_guru: string;
  status: StatusPerangkat;
}

interface ParsedSpreadsheetRow {
  rowNumber: number;
  jenis_perangkat: JenisPerangkat;
  judul: string;
  id_mapel: string;
  mapelLabel: string;
  tingkat: string;
  id_kelas: string;
  kelasLabel: string;
  fase: string;
  tahun_pelajaran: string;
  semester: SemesterType;
  alokasi_waktu: string;
  pertemuan_ke: string;
  id_guru: string;
  guruLabel: string;
  tujuan_pembelajaran: string;
  materi_pokok: string;
  kegiatan_pembelajaran: string;
  asesmen: string;
  media_sumber: string;
  catatan: string;
  status: StatusPerangkat;
  errors: string[];
}

type ExportScope = 'filtered' | 'all_period' | 'single';
type ExportFormat = 'docx' | 'pdf' | 'md' | 'xlsx' | 'csv' | 'attachments_zip';

interface Props {
  open: boolean;
  initialMode: 'import' | 'export';
  onClose: () => void;
  tahun: string;
  semester: SemesterType;
  visibleSubjects: MataPelajaran[];
  visibleClasses: Kelas[];
  allGuru: Guru[];
  filteredItems: PerangkatPembelajaran[];
  periodItems: PerangkatPembelajaran[];
  exportCtx: PerangkatExportContext;
  selectedSingleId?: string;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeJenis(raw: string): JenisPerangkat | null {
  const q = raw.trim().toLowerCase();
  if (!q) return null;
  const exact = JENIS_PERANGKAT_LIST.find((j) => j.toLowerCase() === q);
  if (exact) return exact;
  if (q.includes('modul') || q.includes('rpp')) return 'Modul Ajar / RPP';
  if (q.includes('atp') || q.includes('silabus')) return 'ATP / Silabus';
  if (q.includes('capaian') || q === 'cp') return 'Capaian Pembelajaran (CP)';
  if (q.includes('prota') || q.includes('tahunan')) return 'Program Tahunan (Prota)';
  if (q.includes('promes') || q.includes('prosem') || q.includes('semester'))
    return 'Program Semester (Promes)';
  if (q.includes('kktp') || q.includes('kkm')) return 'KKTP / KKM';
  if (q.includes('lkpd') || q.includes('bahan ajar')) return 'LKPD / Bahan Ajar';
  if (q.includes('asesmen') || q.includes('kisi') || q.includes('soal'))
    return 'Instrumen Asesmen';
  if (q.includes('lain')) return 'Lainnya';
  return null;
}

function normalizeStatus(raw: string): StatusPerangkat {
  const q = raw.trim().toLowerCase();
  if (q.includes('sah') || q.includes('setuju') || q.includes('final')) return 'Disahkan';
  if (q.includes('siap')) return 'Siap Digunakan';
  if (q.includes('arsip')) return 'Arsip';
  if (q.includes('draf')) return 'Draf';
  return 'Siap Digunakan';
}

export const PerangkatImportExportModal: React.FC<Props> = ({
  open,
  initialMode,
  onClose,
  tahun,
  semester,
  visibleSubjects,
  visibleClasses,
  allGuru,
  filteredItems,
  periodItems,
  exportCtx,
  selectedSingleId,
}) => {
  const { db, currentUserRecord, isMutating, commitSheets, pushToast } = useApp();

  const [mode, setMode] = useState<'import' | 'export'>(initialMode);
  const [importKind, setImportKind] = useState<'document' | 'spreadsheet'>('document');

  // Document file import state
  const [docQueue, setDocQueue] = useState<QueuedDocItem[]>([]);
  const [readingDocs, setReadingDocs] = useState(false);
  const [savingDocs, setSavingDocs] = useState(false);
  const [docError, setDocError] = useState('');
  const [defaultGuruId, setDefaultGuruId] = useState(currentUserRecord?.id_guru || '');
  const docFileRef = useRef<HTMLInputElement | null>(null);

  // Spreadsheet batch import state
  const [sheetFileName, setSheetFileName] = useState('');
  const [rawMatrix, setRawMatrix] = useState<string[][]>([]);
  const [sheetError, setSheetError] = useState('');
  const [downloadingTemplate, setDownloadingTemplate] = useState<'xlsx' | 'csv' | null>(null);
  const sheetFileRef = useRef<HTMLInputElement | null>(null);

  // Export state
  const [exportScope, setExportScope] = useState<ExportScope>(
    selectedSingleId ? 'single' : 'filtered'
  );
  const [singleTargetId, setSingleTargetId] = useState(
    selectedSingleId || filteredItems[0]?.id_perangkat || periodItems[0]?.id_perangkat || ''
  );
  const [exportFormat, setExportFormat] = useState<ExportFormat>('docx');
  const [exporting, setExporting] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setMode(initialMode);
    setDocError('');
    setSheetError('');
    setDefaultGuruId(currentUserRecord?.id_guru || allGuru[0]?.id_guru || '');
    if (selectedSingleId) {
      setExportScope('single');
      setSingleTargetId(selectedSingleId);
    } else {
      setExportScope(filteredItems.length > 0 ? 'filtered' : 'all_period');
      setSingleTargetId(filteredItems[0]?.id_perangkat || periodItems[0]?.id_perangkat || '');
    }
  }, [
    allGuru,
    currentUserRecord?.id_guru,
    filteredItems,
    initialMode,
    open,
    periodItems,
    selectedSingleId,
  ]);

  const handlePickDocuments = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setDocError('');
    setReadingDocs(true);
    try {
      const nextItems: QueuedDocItem[] = [];
      const errs: string[] = [];

      for (const file of files) {
        try {
          const parsed = await extractDocumentFromFile(file, visibleSubjects);
          nextItems.push({
            ...parsed,
            queueId: generateUniqueId('QDOC'),
            id_kelas: '',
            tahun_pelajaran: tahun,
            semester,
            id_guru: defaultGuruId || '',
            status: 'Siap Digunakan',
          });
        } catch (err) {
          errs.push(
            err instanceof Error ? err.message : `Gagal memproses file "${file.name}".`
          );
        }
      }

      if (nextItems.length > 0) {
        setDocQueue((prev) => [...prev, ...nextItems]);
      }
      if (errs.length > 0) {
        setDocError(errs.join(' '));
      }
    } finally {
      setReadingDocs(false);
    }
  };

  const updateQueuedItem = (queueId: string, patch: Partial<QueuedDocItem>) => {
    setDocQueue((prev) =>
      prev.map((item) => (item.queueId === queueId ? { ...item, ...patch } : item))
    );
  };

  const removeQueuedItem = (queueId: string) => {
    setDocQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  };

  const handleConfirmDocumentImport = async () => {
    if (docQueue.length === 0) {
      pushToast('info', 'Pilih minimal satu file dokumen terlebih dahulu.');
      return;
    }
    const invalid = docQueue.find((d) => !d.judul.trim());
    if (invalid) {
      pushToast('error', `Judul perangkat untuk berkas "${invalid.fileName}" wajib diisi.`);
      return;
    }

    setSavingDocs(true);
    const savedDocIds: string[] = [];
    try {
      const now = nowTimestampID();
      const newRecords: PerangkatPembelajaran[] = [];

      for (const item of docQueue) {
        const storedFile = await saveLocalDocumentFile({
          name: item.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          dataUrl: item.dataUrl,
        });
        savedDocIds.push(storedFile.id);

        newRecords.push({
          id_perangkat: generateUniqueId('PRG'),
          tahun_pelajaran: item.tahun_pelajaran || tahun,
          semester: item.semester || semester,
          jenis_perangkat: item.jenis_perangkat,
          judul: item.judul.trim(),
          id_mapel: item.id_mapel,
          tingkat: item.tingkat || 'X',
          id_kelas: item.id_kelas,
          id_guru: item.id_guru || defaultGuruId,
          fase: item.fase || 'Fase E',
          alokasi_waktu: item.alokasi_waktu,
          pertemuan_ke: '',
          tujuan_pembelajaran: item.tujuan_pembelajaran,
          materi_pokok: item.materi_pokok,
          kegiatan_pembelajaran: item.kegiatan_pembelajaran,
          asesmen: item.asesmen,
          media_sumber: item.media_sumber,
          catatan: item.catatan,
          status: item.status,
          lampiran_id: storedFile.id,
          lampiran_nama: storedFile.name,
          lampiran_mime: storedFile.mimeType,
          lampiran_ukuran: String(storedFile.sizeBytes),
          dibuat_pada: now,
          diperbarui_pada: now,
        });
      }

      const ok = await commitSheets(
        {
          PERANGKAT_PEMBELAJARAN: [...newRecords, ...db.PERANGKAT_PEMBELAJARAN],
        },
        {
          aktivitas: `Mengimpor ${newRecords.length} dokumen perangkat pembelajaran`,
          modul: 'Perangkat Pembelajaran',
          jenis: 'Impor',
          detail: newRecords.map((r) => r.lampiran_nama || r.judul).slice(0, 4).join(', '),
        },
        {
          title: 'Konfirmasi Impor File Dokumen',
          message: `Simpan ${newRecords.length} dokumen perangkat pembelajaran ke penyimpanan perangkat?`,
          details: newRecords
            .slice(0, 5)
            .map((r) => `${r.jenis_perangkat}: ${r.judul} (${r.lampiran_nama})`),
          confirmLabel: `Simpan ${newRecords.length} Dokumen`,
          cancelLabel: 'Batal',
        }
      );

      if (ok) {
        pushToast(
          'success',
          `${newRecords.length} dokumen perangkat pembelajaran berhasil diimpor.`
        );
        setDocQueue([]);
        onClose();
      } else if (savedDocIds.length > 0) {
        await Promise.allSettled(savedDocIds.map((id) => deleteLocalDocumentFile(id)));
      }
    } catch (err) {
      if (savedDocIds.length > 0) {
        await Promise.allSettled(savedDocIds.map((id) => deleteLocalDocumentFile(id)));
      }
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Gagal menyimpan file dokumen perangkat.'
      );
    } finally {
      setSavingDocs(false);
    }
  };

  // Spreadsheet batch import parsing
  const parsedSheetRows = useMemo<ParsedSpreadsheetRow[]>(() => {
    if (rawMatrix.length < 2) return [];
    const header = rawMatrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));

    const col = (patterns: string[]): number => {
      for (const p of patterns) {
        const exact = header.findIndex((h) => h === p);
        if (exact >= 0) return exact;
      }
      for (const p of patterns) {
        const partial = header.findIndex((h) => h.includes(p));
        if (partial >= 0) return partial;
      }
      return -1;
    };

    const cJenis = col(['jenisperangkat', 'jenis']);
    const cJudul = col(['judulperangkat', 'judul', 'topik']);
    const cMapel = col(['matapelajaran', 'mapel']);
    const cTingkat = col(['tingkat']);
    const cKelas = col(['kelas', 'rombel']);
    const cFase = col(['fase']);
    const cTahun = col(['tahunpelajaran', 'tahun']);
    const cSem = col(['semester']);
    const cAlokasi = col(['alokasiwaktu', 'alokasi', 'jp']);
    const cPertemuan = col(['pertemuanke', 'pertemuan']);
    const cGuru = col(['gurupengampu', 'guru']);
    const cTujuan = col(['tujuanpembelajaran', 'tujuan', 'cp']);
    const cMateri = col(['materipokok', 'materi']);
    const cKegiatan = col(['kegiatanpembelajaran', 'kegiatan', 'langkah']);
    const cAsesmen = col(['asesmen', 'penilaian']);
    const cMedia = col(['mediasumber', 'media', 'sumberbelajar']);
    const cCatatan = col(['catatan', 'refleksi']);
    const cStatus = col(['status']);

    const mapelByName = new Map<string, MataPelajaran>();
    visibleSubjects.forEach((m) => {
      mapelByName.set(normalizeText(m.nama_mapel), m);
      if (m.kode_mapel) mapelByName.set(normalizeText(m.kode_mapel), m);
    });

    const kelasByName = new Map<string, Kelas>();
    visibleClasses.forEach((k) => {
      kelasByName.set(normalizeText(k.nama_kelas), k);
    });

    const guruByName = new Map<string, Guru>();
    allGuru.forEach((g) => {
      guruByName.set(normalizeText(g.nama_lengkap), g);
      if (g.nip) guruByName.set(normalizeText(g.nip), g);
    });

    const out: ParsedSpreadsheetRow[] = [];
    for (let i = 1; i < rawMatrix.length; i++) {
      const line = rawMatrix[i];
      if (!line || line.every((cell) => !String(cell).trim())) continue;
      const get = (idx: number) => (idx >= 0 ? String(line[idx] ?? '').trim() : '');

      const rawJenis = get(cJenis);
      const jenis = normalizeJenis(rawJenis) || 'Modul Ajar / RPP';
      const judul = get(cJudul);
      const rawMapel = get(cMapel);
      const matchedMapel = rawMapel ? mapelByName.get(normalizeText(rawMapel)) : undefined;
      const rawTingkat = get(cTingkat).toUpperCase();
      const matchedTingkat = TINGKAT_PERANGKAT_LIST.find((t) => t.toUpperCase() === rawTingkat);
      const tingkat = matchedTingkat
        ? matchedTingkat
        : rawTingkat === '10'
          ? 'X'
          : rawTingkat === '11'
            ? 'XI'
            : rawTingkat === '12'
              ? 'XII'
              : rawTingkat === 'UMUM'
                ? 'Semua'
                : 'X';
      const rawKelas = get(cKelas);
      const matchedKelas = rawKelas ? kelasByName.get(normalizeText(rawKelas)) : undefined;
      const fase = get(cFase) || (tingkat === 'XI' || tingkat === 'XII' ? 'Fase F' : 'Fase E');
      const rowTahun = get(cTahun) || tahun;
      const rawSem = get(cSem).toLowerCase();
      const rowSem: SemesterType = rawSem.includes('genap') ? 'Genap' : rawSem.includes('ganjil') ? 'Ganjil' : semester;
      const rawGuru = get(cGuru);
      const matchedGuru = rawGuru ? guruByName.get(normalizeText(rawGuru)) : undefined;

      const errors: string[] = [];
      if (!judul) errors.push('Judul perangkat kosong');
      if (rawJenis && !normalizeJenis(rawJenis)) {
        errors.push(`Jenis "${rawJenis}" tidak dikenali`);
      }

      out.push({
        rowNumber: i + 1,
        jenis_perangkat: jenis,
        judul,
        id_mapel: matchedMapel?.id_mapel || visibleSubjects[0]?.id_mapel || '',
        mapelLabel: matchedMapel?.nama_mapel || rawMapel || '-',
        tingkat,
        id_kelas: matchedKelas?.id_kelas || '',
        kelasLabel: matchedKelas?.nama_kelas || rawKelas || 'Semua Rombel',
        fase,
        tahun_pelajaran: rowTahun,
        semester: rowSem,
        alokasi_waktu: get(cAlokasi),
        pertemuan_ke: get(cPertemuan),
        id_guru: matchedGuru?.id_guru || defaultGuruId || '',
        guruLabel: matchedGuru?.nama_lengkap || rawGuru || '-',
        tujuan_pembelajaran: get(cTujuan),
        materi_pokok: get(cMateri),
        kegiatan_pembelajaran: get(cKegiatan),
        asesmen: get(cAsesmen),
        media_sumber: get(cMedia),
        catatan: get(cCatatan),
        status: normalizeStatus(get(cStatus)),
        errors,
      });
    }
    return out;
  }, [
    allGuru,
    defaultGuruId,
    rawMatrix,
    semester,
    tahun,
    visibleClasses,
    visibleSubjects,
  ]);

  const sheetSummary = useMemo(() => {
    const valid = parsedSheetRows.filter((r) => r.errors.length === 0).length;
    return {
      total: parsedSheetRows.length,
      valid,
      invalid: parsedSheetRows.length - valid,
    };
  }, [parsedSheetRows]);

  const handleDownloadTemplate = async (fmt: 'xlsx' | 'csv') => {
    setSheetError('');
    setDownloadingTemplate(fmt);
    try {
      const opts = {
        sampleMapel: visibleSubjects[0]?.nama_mapel || 'Matematika',
        sampleGuru:
          allGuru.find((g) => g.id_guru === defaultGuruId)?.nama_lengkap ||
          allGuru[0]?.nama_lengkap ||
          '',
        tahun,
        semester,
      };
      const result =
        fmt === 'xlsx'
          ? await downloadPerangkatTemplateExcel(opts)
          : await downloadPerangkatTemplateCSV(opts);
      if (result.canceled) return;
      if (!result.ok) {
        const msg = result.error || 'Gagal mengunduh template.';
        setSheetError(msg);
        pushToast('error', msg);
        return;
      }
      pushToast(
        'success',
        result.method === 'android' || result.method === 'desktop'
          ? `Template tersimpan di: ${result.location}`
          : `Template ${fmt.toUpperCase()} mulai diunduh.`
      );
    } finally {
      setDownloadingTemplate(null);
    }
  };

  const handlePickSpreadsheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSheetError('');
    setSheetFileName(file.name);
    try {
      const matrix = await parseSpreadsheetFile(file);
      if (matrix.length < 2) {
        setRawMatrix([]);
        setSheetError('Berkas tidak memuat baris data (minimal 1 header + 1 baris data).');
        return;
      }
      setRawMatrix(matrix);
    } catch (err) {
      setRawMatrix([]);
      setSheetError(
        err instanceof Error ? `Gagal membaca berkas: ${err.message}` : 'Gagal membaca Excel/CSV.'
      );
    }
  };

  const handleConfirmSheetImport = async () => {
    const validRows = parsedSheetRows.filter((r) => r.errors.length === 0);
    if (validRows.length === 0) {
      pushToast('info', 'Tidak ada baris valid untuk diimpor.');
      return;
    }

    const now = nowTimestampID();
    const newRecords: PerangkatPembelajaran[] = validRows.map((r) => ({
      id_perangkat: generateUniqueId('PRG'),
      tahun_pelajaran: r.tahun_pelajaran,
      semester: r.semester,
      jenis_perangkat: r.jenis_perangkat,
      judul: r.judul,
      id_mapel: r.id_mapel,
      tingkat: r.tingkat,
      id_kelas: r.id_kelas,
      id_guru: r.id_guru,
      fase: r.fase,
      alokasi_waktu: r.alokasi_waktu,
      pertemuan_ke: r.pertemuan_ke,
      tujuan_pembelajaran: r.tujuan_pembelajaran,
      materi_pokok: r.materi_pokok,
      kegiatan_pembelajaran: r.kegiatan_pembelajaran,
      asesmen: r.asesmen,
      media_sumber: r.media_sumber,
      catatan: r.catatan,
      status: r.status,
      lampiran_id: '',
      lampiran_nama: '',
      lampiran_mime: '',
      lampiran_ukuran: '',
      dibuat_pada: now,
      diperbarui_pada: now,
    }));

    const ok = await commitSheets(
      { PERANGKAT_PEMBELAJARAN: [...newRecords, ...db.PERANGKAT_PEMBELAJARAN] },
      {
        aktivitas: `Mengimpor ${newRecords.length} perangkat pembelajaran dari ${sheetFileName}`,
        modul: 'Perangkat Pembelajaran',
        jenis: 'Impor',
        detail: `${newRecords.length} disimpan · ${sheetSummary.invalid} dilewati`,
      },
      {
        title: 'Konfirmasi Impor Daftar Perangkat',
        message: `Simpan ${newRecords.length} perangkat pembelajaran dari berkas "${sheetFileName}"?`,
        confirmLabel: 'Simpan Data Impor',
        cancelLabel: 'Batal',
      }
    );

    if (ok) {
      pushToast('success', `${newRecords.length} perangkat pembelajaran berhasil diimpor.`);
      setRawMatrix([]);
      setSheetFileName('');
      onClose();
    }
  };

  // Export targets
  const exportTargets = useMemo(() => {
    if (exportScope === 'single') {
      const found =
        periodItems.find((i) => i.id_perangkat === singleTargetId) ||
        filteredItems.find((i) => i.id_perangkat === singleTargetId) ||
        db.PERANGKAT_PEMBELAJARAN.find((i) => i.id_perangkat === singleTargetId);
      return found ? [found] : [];
    }
    return exportScope === 'filtered' ? filteredItems : periodItems;
  }, [db.PERANGKAT_PEMBELAJARAN, exportScope, filteredItems, periodItems, singleTargetId]);

  const attachmentsCount = useMemo(
    () => exportTargets.filter((item) => Boolean(item.lampiran_id)).length,
    [exportTargets]
  );

  const handleConfirmExport = async () => {
    if (exportTargets.length === 0) {
      pushToast('info', 'Tidak ada perangkat pembelajaran untuk diekspor.');
      return;
    }

    setExporting(true);
    try {
      let result: { ok: boolean; canceled?: boolean; location?: string; error?: string; method?: string } =
        { ok: true };

      if (exportFormat === 'docx') {
        if (exportTargets.length === 1) {
          result = await exportPerangkatToWordDocx(exportTargets[0], exportCtx);
        } else {
          result = await exportPerangkatBundleZip(
            exportTargets,
            exportCtx,
            `Bundel_Perangkat_${tahun.replace(/\//g, '-')}_${semester}`
          );
        }
      } else if (exportFormat === 'pdf') {
        if (exportTargets.length === 1) {
          result = await exportPerangkatToPDF(exportTargets[0], exportCtx);
        } else {
          result = await exportPerangkatListToPDF(
            exportTargets,
            exportCtx,
            `Tahun Pelajaran ${tahun} · Semester ${semester}`
          );
        }
      } else if (exportFormat === 'md') {
        result = await exportPerangkatToMarkdown(
          exportTargets,
          exportCtx,
          `Perangkat_${tahun.replace(/\//g, '-')}_${semester}`
        );
      } else if (exportFormat === 'xlsx') {
        result = await exportPerangkatListToExcel(exportTargets, exportCtx);
      } else if (exportFormat === 'csv') {
        result = await exportPerangkatListToCSV(exportTargets, exportCtx);
      } else {
        result = await exportPerangkatAttachmentsZip(
          exportTargets,
          `Lampiran_Perangkat_${tahun.replace(/\//g, '-')}_${semester}`
        );
      }

      if (result.canceled) return;
      if (!result.ok) {
        pushToast('error', result.error || 'Gagal mengekspor dokumen perangkat pembelajaran.');
        return;
      }
      const locNote =
        result.method === 'android' || result.method === 'desktop'
          ? ` Tersimpan di: ${result.location}`
          : '';
      pushToast('success', `Ekspor dokumen berhasil.${locNote}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Impor & Ekspor Dokumen Perangkat Pembelajaran"
      subtitle={`Tahun Pelajaran ${tahun} · Semester ${semester}`}
      size="2xl"
    >
      <div className="mb-5 inline-flex rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setMode('import')}
          className={`h-9 rounded-md px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'import'
              ? 'bg-white text-[#0F2744] shadow-sm'
              : 'text-slate-600 hover:text-[#0F2744]'
          }`}
        >
          Impor Dokumen
        </button>
        <button
          type="button"
          onClick={() => setMode('export')}
          className={`h-9 rounded-md px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'export'
              ? 'bg-white text-[#0F2744] shadow-sm'
              : 'text-slate-600 hover:text-[#0F2744]'
          }`}
        >
          Ekspor Dokumen
        </button>
      </div>

      {mode === 'import' ? (
        <div className="space-y-4">
          {/* Sub-mode selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setImportKind('document')}
                className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  importKind === 'document'
                    ? 'bg-white text-[#0F2744] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F2744]'
                }`}
              >
                File Dokumen (.docx, .pdf, .txt, .md)
              </button>
              <button
                type="button"
                onClick={() => setImportKind('spreadsheet')}
                className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                  importKind === 'spreadsheet'
                    ? 'bg-white text-[#0F2744] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F2744]'
                }`}
              >
                Daftar Massal (Excel / CSV)
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <span className="font-medium">Guru Pengampu Default:</span>
              <select
                value={defaultGuruId}
                onChange={(e) => setDefaultGuruId(e.target.value)}
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-[#0F2744]"
              >
                <option value="">-- Pilih Guru --</option>
                {allGuru.map((g) => (
                  <option key={g.id_guru} value={g.id_guru}>
                    {g.nama_lengkap}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {importKind === 'document' ? (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#0F2744]">
                    Unggah satu atau beberapa file dokumen perangkat pembelajaran
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Mendukung Word (.docx/.doc), PDF (.pdf), Teks/Markdown (.txt/.md), HTML, RTF, ODT,
                    Excel (.xlsx), dan PowerPoint (.pptx). Maksimal 12 MB per file.
                  </p>
                </div>
                <div className="shrink-0">
                  <input
                    ref={docFileRef}
                    type="file"
                    multiple
                    accept=".docx,.doc,.pdf,.txt,.md,.html,.htm,.rtf,.odt,.xlsx,.xls,.pptx,.ppt"
                    onChange={(e) => void handlePickDocuments(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={readingDocs}
                    onClick={() => docFileRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] disabled:opacity-60 whitespace-nowrap"
                  >
                    {readingDocs ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    <span>Pilih File Dokumen</span>
                  </button>
                </div>
              </div>

              {docError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                  {docError}
                </div>
              )}

              {docQueue.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <p className="text-xs font-semibold text-[#0F2744] font-mono tabular-nums">
                      {docQueue.length} berkas siap diimpor
                    </p>
                    <button
                      type="button"
                      onClick={() => setDocQueue([])}
                      className="text-xs font-medium text-red-600 hover:underline"
                    >
                      Kosongkan Antrean
                    </button>
                  </div>

                  <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
                    {docQueue.map((item) => (
                      <div
                        key={item.queueId}
                        className="rounded-lg border border-slate-200 bg-white p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 text-xs font-semibold text-[#0F2744] truncate">
                              <FileText className="h-4 w-4 shrink-0 text-[#2563EB]" />
                              <span className="truncate">{item.fileName}</span>
                              <span className="font-mono font-normal text-slate-500 tabular-nums shrink-0">
                                ({formatBytes(item.sizeBytes)})
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-emerald-700">
                              {item.extractionNote}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeQueuedItem(item.queueId)}
                            aria-label={`Hapus ${item.fileName}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                          <div className="sm:col-span-2 lg:col-span-1">
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Judul Perangkat *
                            </label>
                            <input
                              type="text"
                              value={item.judul}
                              onChange={(e) =>
                                updateQueuedItem(item.queueId, { judul: e.target.value })
                              }
                              className="mt-1 h-9 w-full rounded-md border border-slate-300 px-2.5 text-xs text-[#0F2744]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Jenis Perangkat
                            </label>
                            <select
                              value={item.jenis_perangkat}
                              onChange={(e) =>
                                updateQueuedItem(item.queueId, {
                                  jenis_perangkat: e.target.value as JenisPerangkat,
                                })
                              }
                              className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-[#0F2744]"
                            >
                              {JENIS_PERANGKAT_LIST.map((j) => (
                                <option key={j} value={j}>
                                  {j}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Mata Pelajaran
                            </label>
                            <select
                              value={item.id_mapel}
                              onChange={(e) =>
                                updateQueuedItem(item.queueId, { id_mapel: e.target.value })
                              }
                              className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-[#0F2744]"
                            >
                              <option value="">-- Umum / Pilih Mapel --</option>
                              {visibleSubjects.map((m) => (
                                <option key={m.id_mapel} value={m.id_mapel}>
                                  {m.nama_mapel}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Tingkat
                            </label>
                            <select
                              value={item.tingkat}
                              onChange={(e) =>
                                updateQueuedItem(item.queueId, { tingkat: e.target.value })
                              }
                              className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-[#0F2744]"
                            >
                              {TINGKAT_PERANGKAT_LIST.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Kelas (Opsional)
                            </label>
                            <select
                              value={item.id_kelas}
                              onChange={(e) =>
                                updateQueuedItem(item.queueId, { id_kelas: e.target.value })
                              }
                              className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-[#0F2744]"
                            >
                              <option value="">Semua Rombel Tingkat {item.tingkat}</option>
                              {visibleClasses.map((k) => (
                                <option key={k.id_kelas} value={k.id_kelas}>
                                  {k.nama_kelas}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Status Dokumen
                            </label>
                            <select
                              value={item.status}
                              onChange={(e) =>
                                updateQueuedItem(item.queueId, {
                                  status: e.target.value as StatusPerangkat,
                                })
                              }
                              className="mt-1 h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-[#0F2744]"
                            >
                              {STATUS_PERANGKAT_LIST.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {item.extractedText && (
                          <div className="rounded-md bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                            <span className="font-semibold text-slate-700">Cuplikan isi terdeteksi: </span>
                            <span className="line-clamp-2">{item.extractedText}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-3">
                    <button
                      type="button"
                      onClick={() => setDocQueue([])}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={savingDocs || isMutating || docQueue.length === 0}
                      onClick={() => void handleConfirmDocumentImport()}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
                    >
                      {(savingDocs || isMutating) && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>Simpan {docQueue.length} Dokumen</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#0F2744]">
                    Impor daftar perangkat pembelajaran massal dari Excel (.xlsx) atau CSV
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Unduh template terlebih dahulu agar kolom sesuai format standar aplikasi.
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
                    ref={sheetFileRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => void handlePickSpreadsheet(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => sheetFileRef.current?.click()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Pilih File Excel/CSV</span>
                  </button>
                </div>
              </div>

              {sheetError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
                  {sheetError}
                </div>
              )}

              {parsedSheetRows.length > 0 && (
                <div className="space-y-4">
                  <div className="text-xs font-mono tabular-nums text-slate-700">
                    Berkas <span className="font-sans font-semibold text-[#0F2744]">{sheetFileName}</span>{' '}
                    · Total {sheetSummary.total} baris ·{' '}
                    <span className="font-semibold text-emerald-700">
                      {sheetSummary.valid} valid
                    </span>{' '}
                    ·{' '}
                    <span className="font-semibold text-red-600">
                      {sheetSummary.invalid} bermasalah
                    </span>
                  </div>

                  <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-slate-600">
                        <tr className="border-b border-slate-200">
                          <th className="px-3 py-2">Baris</th>
                          <th className="px-3 py-2">Jenis</th>
                          <th className="px-3 py-2">Judul Perangkat</th>
                          <th className="px-3 py-2">Mapel</th>
                          <th className="px-3 py-2">Tingkat</th>
                          <th className="px-3 py-2">Status Validasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedSheetRows.map((r) => (
                          <tr key={r.rowNumber} className="hover:bg-slate-50/80">
                            <td className="px-3 py-2 font-mono tabular-nums text-slate-500">
                              {r.rowNumber}
                            </td>
                            <td className="px-3 py-2 text-slate-700">{r.jenis_perangkat}</td>
                            <td className="px-3 py-2 font-medium text-[#0F2744]">
                              {r.judul || '-'}
                            </td>
                            <td className="px-3 py-2 text-slate-600">{r.mapelLabel}</td>
                            <td className="px-3 py-2 font-mono text-slate-600">{r.tingkat}</td>
                            <td className="px-3 py-2">
                              {r.errors.length > 0 ? (
                                <span className="font-medium text-red-600">
                                  {r.errors.join('; ')}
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
                        setRawMatrix([]);
                        setSheetFileName('');
                      }}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Batalkan Pratinjau
                    </button>
                    <button
                      type="button"
                      disabled={isMutating || sheetSummary.valid === 0}
                      onClick={() => void handleConfirmSheetImport()}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
                    >
                      {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>Impor {sheetSummary.valid} Perangkat</span>
                    </button>
                  </div>
                </div>
              )}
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
                <option value="filtered">
                  Sesuai filter aktif saat ini ({filteredItems.length} perangkat)
                </option>
                <option value="all_period">
                  Seluruh perangkat periode {tahun} {semester} ({periodItems.length} perangkat)
                </option>
                <option value="single">Pilih satu perangkat tertentu</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Format Dokumen Ekspor
              </label>
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="docx">
                  Dokumen Word (.docx{exportTargets.length > 1 ? ' dalam .zip' : ''})
                </option>
                <option value="pdf">
                  Dokumen PDF (.pdf{exportTargets.length > 1 ? ' Daftar Perangkat' : ''})
                </option>
                <option value="md">Dokumen Teks / Markdown (.md)</option>
                <option value="xlsx">Rekap Tabel Excel (.xlsx)</option>
                <option value="csv">Rekap Tabel CSV (.csv)</option>
                <option value="attachments_zip">
                  Arsip Lampiran Asli (.zip · {attachmentsCount} file)
                </option>
              </select>
            </div>
          </div>

          {exportScope === 'single' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Pilih Perangkat Pembelajaran
              </label>
              <select
                value={singleTargetId}
                onChange={(e) => setSingleTargetId(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                {periodItems.length === 0 ? (
                  <option value="">Belum ada perangkat pembelajaran</option>
                ) : (
                  periodItems.map((item) => (
                    <option key={item.id_perangkat} value={item.id_perangkat}>
                      [{item.jenis_perangkat}] {item.judul} —{' '}
                      {exportCtx.mapelMap.get(item.id_mapel)?.nama_mapel || 'Umum'}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
            {exportFormat === 'docx'
              ? exportTargets.length > 1
                ? `Akan membuat bundel ZIP berisi ${exportTargets.length} dokumen Word (.docx) lengkap dengan kop sekolah dan tanda tangan${attachmentsCount > 0 ? `, ditambah ${attachmentsCount} berkas lampiran asli` : ''}.`
                : 'Akan menghasilkan dokumen Word (.docx) resmi lengkap dengan kop sekolah, tabel identitas, isi perangkat, dan blok tanda tangan.'
              : exportFormat === 'pdf'
                ? exportTargets.length === 1
                  ? 'Akan mencetak dokumen PDF A4 lengkap dengan kop sekolah dan blok tanda tangan.'
                  : `Akan membuat laporan daftar ${exportTargets.length} perangkat pembelajaran dalam format PDF landscape.`
                : exportFormat === 'attachments_zip'
                  ? `Akan mengemas ${attachmentsCount} file lampiran asli yang pernah diunggah ke dalam satu arsip ZIP.`
                  : `Akan mengekspor ${exportTargets.length} perangkat pembelajaran ke format ${exportFormat.toUpperCase()}.`}
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              Jumlah dokumen terpilih:{' '}
              <span className="font-mono font-semibold tabular-nums text-[#0F2744]">
                {exportTargets.length}
              </span>
              {attachmentsCount > 0 && (
                <span className="ml-2 font-mono text-xs text-slate-500 tabular-nums">
                  ({attachmentsCount} memiliki lampiran)
                </span>
              )}
            </p>
            <button
              type="button"
              disabled={
                exporting ||
                exportTargets.length === 0 ||
                (exportFormat === 'attachments_zip' && attachmentsCount === 0)
              }
              onClick={() => void handleConfirmExport()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : exportFormat === 'attachments_zip' ||
                (exportFormat === 'docx' && exportTargets.length > 1) ? (
                <FileArchive className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Unduh Dokumen</span>
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
