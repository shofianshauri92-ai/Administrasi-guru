import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  JenisPerangkat,
  PerangkatPembelajaran,
  SemesterType,
  StatusPerangkat,
} from '../../types';
import {
  exportPerangkatToMarkdown,
  exportPerangkatToPDF,
  exportPerangkatToWordDocx,
  extractDocumentFromFile,
  FASE_LIST,
  JENIS_PERANGKAT_LIST,
  STATUS_PERANGKAT_LIST,
  TINGKAT_PERANGKAT_LIST,
  type PerangkatExportContext,
} from '../../lib/documentUtils';
import { saveBlobFile } from '../../lib/fileDownload';
import {
  dataUrlToBlob,
  deleteLocalDocumentFile,
  formatBytes,
  loadLocalDocumentFile,
  saveLocalDocumentFile,
} from '../../lib/localDb';
import { generateNextId, nowTimestampID } from '../../lib/utils';
import { PerangkatImportExportModal } from '../modals/PerangkatImportExportModal';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';

type CategoryTab = 'semua' | 'modul' | 'kurikulum' | 'bahan_asesmen';

interface PendingAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

function blankPerangkat(
  nextId: string,
  defaults: {
    tahun: string;
    semester: SemesterType;
    id_mapel: string;
    id_guru: string;
  }
): PerangkatPembelajaran {
  const now = nowTimestampID();
  return {
    id_perangkat: nextId,
    tahun_pelajaran: defaults.tahun,
    semester: defaults.semester,
    jenis_perangkat: 'Modul Ajar / RPP',
    judul: '',
    id_mapel: defaults.id_mapel,
    tingkat: 'X',
    id_kelas: '',
    id_guru: defaults.id_guru,
    fase: 'Fase E',
    alokasi_waktu: '4 x 45 Menit',
    pertemuan_ke: '',
    tujuan_pembelajaran: '',
    materi_pokok: '',
    kegiatan_pembelajaran: '',
    asesmen: '',
    media_sumber: '',
    catatan: '',
    status: 'Siap Digunakan',
    lampiran_id: '',
    lampiran_nama: '',
    lampiran_mime: '',
    lampiran_ukuran: '',
    dibuat_pada: now,
    diperbarui_pada: now,
  };
}

const STATUS_TEXT_CLASS: Record<StatusPerangkat, string> = {
  Disahkan: 'text-emerald-700 font-semibold',
  'Siap Digunakan': 'text-[#2563EB] font-semibold',
  Draf: 'text-amber-700 font-medium',
  Arsip: 'text-slate-500 font-medium',
};

export const PerangkatPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    logoBlobUrl,
    currentUserRecord,
    isAdmin,
    allowedClassIds,
    allowedSubjectIds,
    isMutating,
    commitSheets,
    pushToast,
  } = useApp();

  const [tahun, setTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [semester, setSemester] = useState<SemesterType | ''>(sekolah.semester_aktif);
  const [catTab, setCatTab] = useState<CategoryTab>('semua');
  const [filterMapel, setFilterMapel] = useState('');
  const [filterTingkat, setFilterTingkat] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PerangkatPembelajaran | null>(null);
  const [form, setForm] = useState<PerangkatPembelajaran>(() =>
    blankPerangkat('PRG-0001', {
      tahun: sekolah.tahun_pelajaran_aktif,
      semester: sekolah.semester_aktif,
      id_mapel: '',
      id_guru: currentUserRecord?.id_guru || '',
    })
  );
  const [pendingAttach, setPendingAttach] = useState<PendingAttachment | null>(null);
  const [removeExistingAttach, setRemoveExistingAttach] = useState(false);
  const [readingAttach, setReadingAttach] = useState(false);
  const attachInputRef = useRef<HTMLInputElement | null>(null);

  const [previewItem, setPreviewItem] = useState<PerangkatPembelajaran | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [ioModal, setIoModal] = useState<{
    open: boolean;
    mode: 'import' | 'export';
    singleId?: string;
  }>({ open: false, mode: 'import' });

  const tahunOptions = useMemo(
    () => Array.from(new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])),
    [sekolah.tahun_pelajaran_aktif, settings.tahunPelajaranList]
  );

  const visibleSubjects = useMemo(
    () =>
      db.MATA_PELAJARAN.filter(
        (m) => m.status === 'Aktif' && (allowedSubjectIds === null || allowedSubjectIds.includes(m.id_mapel))
      ).sort((a, b) => a.nama_mapel.localeCompare(b.nama_mapel, 'id')),
    [allowedSubjectIds, db.MATA_PELAJARAN]
  );

  const visibleClasses = useMemo(
    () =>
      db.KELAS.filter(
        (k) => k.status === 'Aktif' && (allowedClassIds === null || allowedClassIds.includes(k.id_kelas))
      ).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true })),
    [allowedClassIds, db.KELAS]
  );

  const mapelMap = useMemo(
    () => new Map(db.MATA_PELAJARAN.map((m) => [m.id_mapel, m])),
    [db.MATA_PELAJARAN]
  );
  const kelasMap = useMemo(() => new Map(db.KELAS.map((k) => [k.id_kelas, k])), [db.KELAS]);
  const guruMap = useMemo(() => new Map(db.GURU.map((g) => [g.id_guru, g])), [db.GURU]);

  const exportCtx = useMemo<PerangkatExportContext>(
    () => ({
      sekolah,
      logoSrc: logoBlobUrl,
      reportConfig: settings.report,
      mapelMap,
      kelasMap,
      guruMap,
      printedBy: currentUserRecord?.nama_lengkap,
    }),
    [currentUserRecord?.nama_lengkap, guruMap, kelasMap, logoBlobUrl, mapelMap, sekolah, settings.report]
  );

  const scopedPeriodItems = useMemo(() => {
    return db.PERANGKAT_PEMBELAJARAN.filter((item) => {
      if (tahun && item.tahun_pelajaran !== tahun) return false;
      if (semester && item.semester !== semester) return false;
      if (!isAdmin) {
        if (
          allowedSubjectIds !== null &&
          item.id_mapel &&
          !allowedSubjectIds.includes(item.id_mapel) &&
          item.id_guru !== currentUserRecord?.id_guru
        ) {
          return false;
        }
        if (
          allowedClassIds !== null &&
          item.id_kelas &&
          !allowedClassIds.includes(item.id_kelas)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    allowedClassIds,
    allowedSubjectIds,
    currentUserRecord?.id_guru,
    db.PERANGKAT_PEMBELAJARAN,
    isAdmin,
    semester,
    tahun,
  ]);

  const filteredItems = useMemo(() => {
    return scopedPeriodItems.filter((item) => {
      if (catTab === 'modul' && item.jenis_perangkat !== 'Modul Ajar / RPP') return false;
      if (
        catTab === 'kurikulum' &&
        ![
          'ATP / Silabus',
          'Capaian Pembelajaran (CP)',
          'Program Tahunan (Prota)',
          'Program Semester (Promes)',
        ].includes(item.jenis_perangkat)
      ) {
        return false;
      }
      if (
        catTab === 'bahan_asesmen' &&
        !['KKTP / KKM', 'LKPD / Bahan Ajar', 'Instrumen Asesmen', 'Lainnya'].includes(
          item.jenis_perangkat
        )
      ) {
        return false;
      }
      if (filterMapel && item.id_mapel !== filterMapel) return false;
      if (filterTingkat && item.tingkat !== filterTingkat) return false;
      if (filterStatus && item.status !== filterStatus) return false;
      return true;
    });
  }, [catTab, filterMapel, filterStatus, filterTingkat, scopedPeriodItems]);

  const stats = useMemo(() => {
    const total = scopedPeriodItems.length;
    const modul = scopedPeriodItems.filter(
      (i) => i.jenis_perangkat === 'Modul Ajar / RPP'
    ).length;
    const siap = scopedPeriodItems.filter(
      (i) => i.status === 'Siap Digunakan' || i.status === 'Disahkan'
    ).length;
    const withAttach = scopedPeriodItems.filter((i) => Boolean(i.lampiran_id)).length;
    return { total, modul, siap, withAttach };
  }, [scopedPeriodItems]);

  const openAdd = () => {
    const nextId = generateNextId(
      'PRG',
      db.PERANGKAT_PEMBELAJARAN.map((p) => p.id_perangkat)
    );
    setEditing(null);
    setForm(
      blankPerangkat(nextId, {
        tahun: tahun || sekolah.tahun_pelajaran_aktif,
        semester: semester || sekolah.semester_aktif,
        id_mapel: filterMapel || visibleSubjects[0]?.id_mapel || '',
        id_guru: currentUserRecord?.id_guru || db.GURU[0]?.id_guru || '',
      })
    );
    setPendingAttach(null);
    setRemoveExistingAttach(false);
    setFormOpen(true);
  };

  const openEdit = (row: PerangkatPembelajaran) => {
    setEditing(row);
    setForm({ ...row });
    setPendingAttach(null);
    setRemoveExistingAttach(false);
    setFormOpen(true);
  };

  const handleAttachmentPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setReadingAttach(true);
    try {
      const parsed = await extractDocumentFromFile(file, visibleSubjects);
      setPendingAttach({
        name: parsed.fileName,
        mimeType: parsed.mimeType,
        sizeBytes: parsed.sizeBytes,
        dataUrl: parsed.dataUrl,
      });
      setRemoveExistingAttach(false);

      // Auto-populate empty form fields from uploaded file
      setForm((prev) => ({
        ...prev,
        judul: prev.judul.trim() ? prev.judul : parsed.judul,
        jenis_perangkat: editing ? prev.jenis_perangkat : parsed.jenis_perangkat,
        id_mapel: prev.id_mapel || parsed.id_mapel,
        tingkat: prev.tingkat || parsed.tingkat,
        fase: prev.fase || parsed.fase,
        alokasi_waktu: prev.alokasi_waktu || parsed.alokasi_waktu,
        tujuan_pembelajaran: prev.tujuan_pembelajaran.trim()
          ? prev.tujuan_pembelajaran
          : parsed.tujuan_pembelajaran,
        materi_pokok: prev.materi_pokok.trim() ? prev.materi_pokok : parsed.materi_pokok,
        kegiatan_pembelajaran: prev.kegiatan_pembelajaran.trim()
          ? prev.kegiatan_pembelajaran
          : parsed.kegiatan_pembelajaran,
        asesmen: prev.asesmen.trim() ? prev.asesmen : parsed.asesmen,
        media_sumber: prev.media_sumber.trim() ? prev.media_sumber : parsed.media_sumber,
        catatan: prev.catatan.trim() ? prev.catatan : parsed.catatan,
      }));
      pushToast('success', parsed.extractionNote);
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca berkas lampiran.'
      );
    } finally {
      setReadingAttach(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.judul.trim()) {
      pushToast('error', 'Judul perangkat pembelajaran wajib diisi.');
      return;
    }

    const now = nowTimestampID();
    let lampiranId = removeExistingAttach ? '' : form.lampiran_id;
    let lampiranNama = removeExistingAttach ? '' : form.lampiran_nama;
    let lampiranMime = removeExistingAttach ? '' : form.lampiran_mime;
    let lampiranUkuran = removeExistingAttach ? '' : form.lampiran_ukuran;
    const oldAttachToDelete =
      (removeExistingAttach || pendingAttach) && editing?.lampiran_id
        ? editing.lampiran_id
        : '';

    let savedNewDocId = '';
    if (pendingAttach) {
      try {
        const stored = await saveLocalDocumentFile(pendingAttach);
        savedNewDocId = stored.id;
        lampiranId = stored.id;
        lampiranNama = stored.name;
        lampiranMime = stored.mimeType;
        lampiranUkuran = String(stored.sizeBytes);
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Gagal menyimpan file lampiran ke perangkat.'
        );
        return;
      }
    }

    const record: PerangkatPembelajaran = {
      ...form,
      judul: form.judul.trim(),
      lampiran_id: lampiranId,
      lampiran_nama: lampiranNama,
      lampiran_mime: lampiranMime,
      lampiran_ukuran: lampiranUkuran,
      dibuat_pada: editing ? editing.dibuat_pada : now,
      diperbarui_pada: now,
    };

    const next = editing
      ? db.PERANGKAT_PEMBELAJARAN.map((p) =>
          p.id_perangkat === editing.id_perangkat ? record : p
        )
      : [record, ...db.PERANGKAT_PEMBELAJARAN];

    const ok = await commitSheets(
      { PERANGKAT_PEMBELAJARAN: next },
      {
        aktivitas: `${editing ? 'Memperbarui' : 'Menambahkan'} perangkat pembelajaran "${record.judul}"`,
        modul: 'Perangkat Pembelajaran',
        jenis: editing ? 'Ubah' : 'Tambah',
        detail: `${record.jenis_perangkat} · ${mapelMap.get(record.id_mapel)?.nama_mapel || 'Umum'}`,
      },
      {
        title: editing ? 'Simpan Perubahan Perangkat' : 'Simpan Perangkat Baru',
        message: `${editing ? 'Perbarui' : 'Tambahkan'} "${record.judul}" (${record.jenis_perangkat}) ke daftar perangkat pembelajaran?`,
        confirmLabel: 'Simpan',
        cancelLabel: 'Batal',
      }
    );

    if (ok) {
      if (oldAttachToDelete) {
        void deleteLocalDocumentFile(oldAttachToDelete);
      }
      pushToast('success', 'Perangkat pembelajaran berhasil disimpan.');
      setFormOpen(false);
    } else if (savedNewDocId) {
      void deleteLocalDocumentFile(savedNewDocId);
    }
  };

  const handleDelete = async (row: PerangkatPembelajaran) => {
    const next = db.PERANGKAT_PEMBELAJARAN.filter((p) => p.id_perangkat !== row.id_perangkat);
    const ok = await commitSheets(
      { PERANGKAT_PEMBELAJARAN: next },
      {
        aktivitas: `Menghapus perangkat pembelajaran "${row.judul}"`,
        modul: 'Perangkat Pembelajaran',
        jenis: 'Hapus',
        detail: row.jenis_perangkat,
      },
      {
        title: 'Hapus Perangkat Pembelajaran',
        message: `Hapus "${row.judul}" (${row.jenis_perangkat}) secara permanen?`,
        details: row.lampiran_nama
          ? [`Lampiran berkas "${row.lampiran_nama}" juga akan dihapus dari penyimpanan lokal.`]
          : undefined,
        confirmLabel: 'Hapus Perangkat',
        cancelLabel: 'Batal',
        variant: 'danger',
      }
    );

    if (ok) {
      if (row.lampiran_id) {
        void deleteLocalDocumentFile(row.lampiran_id);
      }
      if (previewItem?.id_perangkat === row.id_perangkat) {
        setPreviewItem(null);
      }
      pushToast('success', 'Perangkat pembelajaran berhasil dihapus.');
    }
  };

  const handleDownloadAttachment = async (row: PerangkatPembelajaran) => {
    if (!row.lampiran_id) return;
    setBusyActionId(`${row.id_perangkat}-attach`);
    try {
      const stored = await loadLocalDocumentFile(row.lampiran_id);
      if (!stored) {
        pushToast('error', 'Berkas lampiran tidak ditemukan di penyimpanan perangkat ini.');
        return;
      }
      const blob = dataUrlToBlob(stored.dataUrl, stored.mimeType);
      const res = await saveBlobFile(blob, stored.name);
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal mengunduh lampiran.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Berkas tersimpan di: ${res.location}`
          : `Berkas "${stored.name}" mulai diunduh.`
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleQuickExportWord = async (row: PerangkatPembelajaran) => {
    setBusyActionId(`${row.id_perangkat}-docx`);
    try {
      const res = await exportPerangkatToWordDocx(row, exportCtx);
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal membuat dokumen Word (.docx).');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Dokumen Word tersimpan di: ${res.location}`
          : 'Dokumen Word (.docx) mulai diunduh.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleQuickExportPdf = async (row: PerangkatPembelajaran) => {
    setBusyActionId(`${row.id_perangkat}-pdf`);
    try {
      const res = await exportPerangkatToPDF(row, exportCtx);
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal membuat dokumen PDF.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Dokumen PDF tersimpan di: ${res.location}`
          : 'Dokumen PDF mulai diunduh.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const columns: ColumnDef<PerangkatPembelajaran>[] = [
    {
      key: 'no',
      header: 'No',
      render: (_r, i) => <span className="font-mono tabular-nums text-slate-500">{i + 1}</span>,
    },
    {
      key: 'judul',
      header: 'Perangkat Pembelajaran',
      sortable: true,
      sortValue: (r) => r.judul,
      render: (r) => {
        const mapelName = mapelMap.get(r.id_mapel)?.nama_mapel || 'Umum';
        const kelasName = r.id_kelas
          ? kelasMap.get(r.id_kelas)?.nama_kelas || ''
          : `Tingkat ${r.tingkat || '-'}`;
        return (
          <div className="min-w-[220px] max-w-md">
            <button
              type="button"
              onClick={() => setPreviewItem(r)}
              className="text-left font-semibold text-[#0F2744] hover:text-[#2563EB] hover:underline"
            >
              {r.judul}
            </button>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              <span>{r.jenis_perangkat}</span>
              <span aria-hidden="true" className="mx-1.5 text-slate-300">
                ·
              </span>
              <span>{mapelName}</span>
              <span aria-hidden="true" className="mx-1.5 text-slate-300">
                ·
              </span>
              <span>
                {kelasName}
                {r.fase ? ` (${r.fase})` : ''}
              </span>
            </p>
          </div>
        );
      },
    },
    {
      key: 'alokasi',
      header: 'Alokasi & Lampiran',
      render: (r) => (
        <div className="min-w-[160px] text-xs">
          <p className="font-mono tabular-nums text-slate-700">
            {r.alokasi_waktu || '-'}
            {r.pertemuan_ke ? ` · ${r.pertemuan_ke}` : ''}
          </p>
          {r.lampiran_id ? (
            <button
              type="button"
              disabled={busyActionId === `${r.id_perangkat}-attach`}
              onClick={() => void handleDownloadAttachment(r)}
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline"
              title={`Unduh berkas asli: ${r.lampiran_nama}`}
            >
              {busyActionId === `${r.id_perangkat}-attach` ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Paperclip className="h-3 w-3 shrink-0" />
              )}
              <span className="max-w-[170px] truncate">{r.lampiran_nama}</span>
            </button>
          ) : (
            <span className="mt-0.5 block text-[11px] text-slate-400">Tanpa lampiran berkas</span>
          )}
        </div>
      ),
    },
    {
      key: 'guru',
      header: 'Guru Pengampu',
      sortable: true,
      sortValue: (r) => guruMap.get(r.id_guru)?.nama_lengkap || '',
      render: (r) => (
        <span className="text-xs text-slate-700">
          {guruMap.get(r.id_guru)?.nama_lengkap || '-'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: (r) => r.status,
      render: (r) => (
        <span className={`text-xs whitespace-nowrap ${STATUS_TEXT_CLASS[r.status] || 'text-slate-600'}`}>
          {r.status}
        </span>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setPreviewItem(r)}
            title="Pratinjau Dokumen"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#0F2744]"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busyActionId === `${r.id_perangkat}-docx`}
            onClick={() => void handleQuickExportWord(r)}
            title="Unduh Dokumen Word (.docx)"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-blue-50 hover:text-[#2563EB]"
          >
            {busyActionId === `${r.id_perangkat}-docx` ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            disabled={busyActionId === `${r.id_perangkat}-pdf`}
            onClick={() => void handleQuickExportPdf(r)}
            title="Unduh Dokumen PDF (.pdf)"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#0F2744]"
          >
            {busyActionId === `${r.id_perangkat}-pdf` ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Printer className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => openEdit(r)}
            title="Edit Perangkat"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-[#2563EB]"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={isMutating}
            onClick={() => void handleDelete(r)}
            title="Hapus Perangkat"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  const inputCls =
    'mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-[#0F2744] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15';
  const textareaCls =
    'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#0F2744] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#0F2744]">Perangkat Pembelajaran</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Kelola Modul Ajar / RPP, ATP, CP, Prota, Promes, LKPD, serta impor & ekspor dokumen
            pembelajaran.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIoModal({ open: true, mode: 'import' })}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 text-[#2563EB]" />
            <span>Impor Dokumen</span>
          </button>
          <button
            type="button"
            onClick={() => setIoModal({ open: true, mode: 'export' })}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 text-emerald-700" />
            <span>Ekspor Dokumen</span>
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Buat Perangkat</span>
          </button>
        </div>
      </div>

      {/* Period Filter & Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500">Total Perangkat</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F2744]">
            {stats.total}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {tahun || 'Semua TA'} · {semester || 'Semua Semester'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500">Modul Ajar / RPP</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F2744]">
            {stats.modul}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Rencana pembelajaran aktif</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500">Siap / Disahkan</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">
            {stats.siap}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Siap digunakan di kelas</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <p className="text-xs font-medium text-slate-500">Berkas Terlampir</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#2563EB]">
            {stats.withAttach}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Tersimpan offline di perangkat</p>
        </div>
      </div>

      {/* Category Filter Tabs & Period Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {[
            { id: 'semua', label: 'Semua Jenis' },
            { id: 'modul', label: 'Modul Ajar / RPP' },
            { id: 'kurikulum', label: 'ATP · CP · Prota · Promes' },
            { id: 'bahan_asesmen', label: 'KKTP · LKPD · Asesmen' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setCatTab(item.id as CategoryTab)}
              className={`h-8 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                catTab === item.id
                  ? 'bg-white text-[#0F2744] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F2744]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={tahun}
            onChange={(e) => setTahun(e.target.value)}
            aria-label="Filter Tahun Pelajaran"
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F2744]"
          >
            <option value="">Semua Tahun Pelajaran</option>
            {tahunOptions.map((tp) => (
              <option key={tp} value={tp}>
                TA {tp}
              </option>
            ))}
          </select>

          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value as SemesterType | '')}
            aria-label="Filter Semester"
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-[#0F2744]"
          >
            <option value="">Semua Semester</option>
            <option value="Ganjil">Semester Ganjil</option>
            <option value="Genap">Semester Genap</option>
          </select>
        </div>
      </div>

      {/* Main DataTable */}
      <DataTable
        data={filteredItems}
        columns={columns}
        rowKey={(r) => r.id_perangkat}
        searchPlaceholder="Cari judul, materi, tujuan, atau lampiran..."
        searchFilter={(r, q) => {
          const mapelName = mapelMap.get(r.id_mapel)?.nama_mapel || '';
          const guruName = guruMap.get(r.id_guru)?.nama_lengkap || '';
          return `${r.judul} ${r.jenis_perangkat} ${mapelName} ${guruName} ${r.materi_pokok} ${r.lampiran_nama}`
            .toLowerCase()
            .includes(q);
        }}
        filters={
          <>
            <select
              value={filterMapel}
              onChange={(e) => setFilterMapel(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="">Semua Mata Pelajaran</option>
              {visibleSubjects.map((m) => (
                <option key={m.id_mapel} value={m.id_mapel}>
                  {m.nama_mapel}
                </option>
              ))}
            </select>
            <select
              value={filterTingkat}
              onChange={(e) => setFilterTingkat(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="">Semua Tingkat</option>
              {TINGKAT_PERANGKAT_LIST.map((t) => (
                <option key={t} value={t}>
                  Tingkat {t}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700"
            >
              <option value="">Semua Status</option>
              {STATUS_PERANGKAT_LIST.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </>
        }
        emptyTitle="Belum ada perangkat pembelajaran"
        emptyDescription="Buat perangkat pembelajaran baru langsung di aplikasi atau impor berkas dokumen (.docx, .pdf, .txt, .md, Excel) dari perangkat Anda."
        emptyAction={
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setIoModal({ open: true, mode: 'import' })}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4 text-[#2563EB]" />
              <span>Impor File Dokumen</span>
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B]"
            >
              <Plus className="h-4 w-4" />
              <span>Buat Perangkat</span>
            </button>
          </div>
        }
      />

      {/* Create / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Perangkat Pembelajaran' : 'Buat Perangkat Pembelajaran'}
        subtitle="Lengkapi identitas serta komponen perangkat atau lampirkan berkas dokumen asli."
        size="2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              form="perangkat-form"
              disabled={isMutating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editing ? 'Simpan Perubahan' : 'Simpan Perangkat'}</span>
            </button>
          </>
        }
      >
        <form id="perangkat-form" onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {/* Attachment uploader strip */}
          <div className="flex flex-col gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50/80 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#0F2744]">
                Lampirkan File Dokumen (Opsional · .docx, .pdf, .txt, .md, .xlsx, .pptx)
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {pendingAttach
                  ? `Berkas baru siap disimpan: ${pendingAttach.name} (${formatBytes(pendingAttach.sizeBytes)})`
                  : !removeExistingAttach && form.lampiran_nama
                    ? `Lampiran tersimpan: ${form.lampiran_nama} (${formatBytes(Number(form.lampiran_ukuran) || 0)})`
                    : 'Isi dari dokumen .docx/.txt/.md akan otomatis mengisi kolom kosong di bawah.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={attachInputRef}
                type="file"
                accept=".docx,.doc,.pdf,.txt,.md,.html,.htm,.rtf,.odt,.xlsx,.xls,.pptx,.ppt"
                onChange={(e) => void handleAttachmentPick(e)}
                className="hidden"
              />
              {(pendingAttach || (!removeExistingAttach && form.lampiran_id)) && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingAttach(null);
                    setRemoveExistingAttach(true);
                  }}
                  className="h-9 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  Hapus Lampiran
                </button>
              )}
              <button
                type="button"
                disabled={readingAttach}
                onClick={() => attachInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0F2744] hover:bg-slate-100 whitespace-nowrap"
              >
                {readingAttach ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Paperclip className="h-3.5 w-3.5" />
                )}
                <span>{pendingAttach || (!removeExistingAttach && form.lampiran_id) ? 'Ganti File' : 'Pilih File'}</span>
              </button>
            </div>
          </div>

          {/* Identity fields */}
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Jenis Perangkat *
              </label>
              <select
                value={form.jenis_perangkat}
                onChange={(e) =>
                  setForm({ ...form, jenis_perangkat: e.target.value as JenisPerangkat })
                }
                className={inputCls}
              >
                {JENIS_PERANGKAT_LIST.map((j) => (
                  <option key={j} value={j}>
                    {j}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700">
                Judul Perangkat / Topik *
              </label>
              <input
                type="text"
                required
                value={form.judul}
                onChange={(e) => setForm({ ...form, judul: e.target.value })}
                placeholder="Contoh: Modul Ajar Sistem Persamaan Linear Dua Variabel"
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Mata Pelajaran</label>
              <select
                value={form.id_mapel}
                onChange={(e) => setForm({ ...form, id_mapel: e.target.value })}
                className={inputCls}
              >
                <option value="">-- Umum / Semua Mapel --</option>
                {visibleSubjects.map((m) => (
                  <option key={m.id_mapel} value={m.id_mapel}>
                    {m.nama_mapel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Tahun Pelajaran
              </label>
              <select
                value={form.tahun_pelajaran}
                onChange={(e) => setForm({ ...form, tahun_pelajaran: e.target.value })}
                className={inputCls}
              >
                {tahunOptions.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Semester</label>
              <select
                value={form.semester}
                onChange={(e) => setForm({ ...form, semester: e.target.value as SemesterType })}
                className={inputCls}
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Tingkat</label>
              <select
                value={form.tingkat}
                onChange={(e) => {
                  const t = e.target.value;
                  const autoFase = t === 'X' ? 'Fase E' : t === 'XI' || t === 'XII' ? 'Fase F' : 'Umum';
                  setForm({ ...form, tingkat: t, fase: autoFase });
                }}
                className={inputCls}
              >
                {TINGKAT_PERANGKAT_LIST.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Kelas / Rombel (Opsional)
              </label>
              <select
                value={form.id_kelas}
                onChange={(e) => setForm({ ...form, id_kelas: e.target.value })}
                className={inputCls}
              >
                <option value="">Semua Rombel Tingkat {form.tingkat}</option>
                {visibleClasses.map((k) => (
                  <option key={k.id_kelas} value={k.id_kelas}>
                    {k.nama_kelas}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Fase</label>
              <select
                value={form.fase}
                onChange={(e) => setForm({ ...form, fase: e.target.value })}
                className={inputCls}
              >
                {FASE_LIST.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Guru Pengampu</label>
              <select
                value={form.id_guru}
                onChange={(e) => setForm({ ...form, id_guru: e.target.value })}
                className={inputCls}
              >
                <option value="">-- Pilih Guru --</option>
                {db.GURU.map((g) => (
                  <option key={g.id_guru} value={g.id_guru}>
                    {g.nama_lengkap}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Alokasi Waktu</label>
              <input
                type="text"
                value={form.alokasi_waktu}
                onChange={(e) => setForm({ ...form, alokasi_waktu: e.target.value })}
                placeholder="Contoh: 4 x 45 Menit (2 JP)"
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Pertemuan / Minggu Ke
              </label>
              <input
                type="text"
                value={form.pertemuan_ke}
                onChange={(e) => setForm({ ...form, pertemuan_ke: e.target.value })}
                placeholder="Contoh: Pertemuan 1–2"
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Status Dokumen</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as StatusPerangkat })}
                className={inputCls}
              >
                {STATUS_PERANGKAT_LIST.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Pedagogical content fields */}
          <div className="grid gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Tujuan / Capaian Pembelajaran
              </label>
              <textarea
                rows={4}
                value={form.tujuan_pembelajaran}
                onChange={(e) => setForm({ ...form, tujuan_pembelajaran: e.target.value })}
                placeholder="Rumuskan tujuan atau capaian pembelajaran yang hendak dicapai..."
                className={textareaCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Materi Pokok & Pemahaman Bermakna
              </label>
              <textarea
                rows={4}
                value={form.materi_pokok}
                onChange={(e) => setForm({ ...form, materi_pokok: e.target.value })}
                placeholder="Tuliskan pokok bahasan, konsep utama, atau ringkasan materi..."
                className={textareaCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Langkah / Kegiatan Pembelajaran
              </label>
              <textarea
                rows={4}
                value={form.kegiatan_pembelajaran}
                onChange={(e) => setForm({ ...form, kegiatan_pembelajaran: e.target.value })}
                placeholder="Pendahuluan, kegiatan inti, dan penutup..."
                className={textareaCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Rencana Asesmen / Penilaian
              </label>
              <textarea
                rows={4}
                value={form.asesmen}
                onChange={(e) => setForm({ ...form, asesmen: e.target.value })}
                placeholder="Asesmen diagnostik, formatif, sumatif, serta kriteria ketercapaian..."
                className={textareaCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Media, Alat, & Sumber Belajar
              </label>
              <textarea
                rows={3}
                value={form.media_sumber}
                onChange={(e) => setForm({ ...form, media_sumber: e.target.value })}
                placeholder="Buku paket, LKPD, alat peraga, media presentasi..."
                className={textareaCls}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Catatan & Refleksi Guru
              </label>
              <textarea
                rows={3}
                value={form.catatan}
                onChange={(e) => setForm({ ...form, catatan: e.target.value })}
                placeholder="Catatan diferensiasi, pengayaan, atau refleksi..."
                className={textareaCls}
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Document Preview & Quick Export Modal */}
      <Modal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.judul || 'Pratinjau Perangkat Pembelajaran'}
        subtitle={
          previewItem
            ? `${previewItem.jenis_perangkat} · ${mapelMap.get(previewItem.id_mapel)?.nama_mapel || 'Umum'} · TA ${previewItem.tahun_pelajaran} (${previewItem.semester})`
            : undefined
        }
        size="2xl"
        footer={
          previewItem ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = previewItem;
                  setPreviewItem(null);
                  openEdit(target);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportPerangkatToMarkdown([previewItem], exportCtx)
                    .then((res) => {
                      if (res.canceled) return;
                      if (!res.ok) {
                        pushToast('error', res.error || 'Gagal membuat dokumen Markdown (.md).');
                        return;
                      }
                      pushToast(
                        'success',
                        res.method === 'android' || res.method === 'desktop'
                          ? `Dokumen Markdown tersimpan di: ${res.location}`
                          : 'Dokumen Markdown (.md) mulai diunduh.'
                      );
                    })
                    .catch((err) =>
                      pushToast(
                        'error',
                        err instanceof Error ? err.message : 'Gagal membuat dokumen Markdown (.md).'
                      )
                    )
                }
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Markdown</span>
              </button>
              <button
                type="button"
                disabled={busyActionId === `${previewItem.id_perangkat}-pdf`}
                onClick={() => void handleQuickExportPdf(previewItem)}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0F2744] hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Ekspor PDF</span>
              </button>
              <button
                type="button"
                disabled={busyActionId === `${previewItem.id_perangkat}-docx`}
                onClick={() => void handleQuickExportWord(previewItem)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B]"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Ekspor Word (.docx)</span>
              </button>
            </>
          ) : undefined
        }
      >
        {previewItem && (
          <div className="space-y-5 text-sm">
            {/* Identity Sheet Grid */}
            <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div>
                <p className="text-slate-500">Mata Pelajaran</p>
                <p className="mt-0.5 font-semibold text-[#0F2744]">
                  {mapelMap.get(previewItem.id_mapel)?.nama_mapel || 'Umum'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tingkat / Fase / Kelas</p>
                <p className="mt-0.5 font-semibold text-[#0F2744]">
                  {previewItem.tingkat || '-'} · {previewItem.fase || '-'} ·{' '}
                  {previewItem.id_kelas
                    ? kelasMap.get(previewItem.id_kelas)?.nama_kelas || '-'
                    : 'Semua Rombel'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Alokasi & Pertemuan</p>
                <p className="mt-0.5 font-mono font-semibold text-[#0F2744] tabular-nums">
                  {previewItem.alokasi_waktu || '-'}
                  {previewItem.pertemuan_ke ? ` (${previewItem.pertemuan_ke})` : ''}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Guru Pengampu</p>
                <p className="mt-0.5 font-semibold text-[#0F2744]">
                  {guruMap.get(previewItem.id_guru)?.nama_lengkap || '-'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Status Dokumen</p>
                <p className={`mt-0.5 ${STATUS_TEXT_CLASS[previewItem.status]}`}>
                  {previewItem.status}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Terakhir Diperbarui</p>
                <p className="mt-0.5 font-mono text-slate-700 tabular-nums">
                  {previewItem.diperbarui_pada || previewItem.dibuat_pada || '-'}
                </p>
              </div>
            </div>

            {/* Attached original document banner */}
            {previewItem.lampiran_id && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BookOpen className="h-4 w-4 shrink-0 text-[#2563EB]" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#0F2744]">
                      Berkas Asli Terlampir: {previewItem.lampiran_nama}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {formatBytes(Number(previewItem.lampiran_ukuran) || 0)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyActionId === `${previewItem.id_perangkat}-attach`}
                  onClick={() => void handleDownloadAttachment(previewItem)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-3 text-xs font-semibold text-[#2563EB] hover:bg-blue-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh File Asli</span>
                </button>
              </div>
            )}

            {/* Structured Content Sections */}
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {[
                ['A. Tujuan / Capaian Pembelajaran', previewItem.tujuan_pembelajaran],
                ['B. Materi Pokok & Pemahaman Bermakna', previewItem.materi_pokok],
                ['C. Langkah / Kegiatan Pembelajaran', previewItem.kegiatan_pembelajaran],
                ['D. Rencana Asesmen / Penilaian', previewItem.asesmen],
                ['E. Media, Alat, & Sumber Belajar', previewItem.media_sumber],
                ...(previewItem.catatan.trim()
                  ? [['F. Catatan & Refleksi', previewItem.catatan]]
                  : []),
              ].map(([heading, body]) => (
                <div key={heading} className="p-4">
                  <h3 className="text-xs font-bold text-[#0F2744]">{heading}</h3>
                  <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                    {body.trim() || 'Belum diisi.'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* Document Import / Export Modal */}
      <PerangkatImportExportModal
        open={ioModal.open}
        initialMode={ioModal.mode}
        onClose={() => setIoModal((prev) => ({ ...prev, open: false }))}
        tahun={tahun || sekolah.tahun_pelajaran_aktif}
        semester={(semester || sekolah.semester_aktif) as SemesterType}
        visibleSubjects={visibleSubjects}
        visibleClasses={visibleClasses}
        allGuru={db.GURU}
        filteredItems={filteredItems}
        periodItems={scopedPeriodItems}
        exportCtx={exportCtx}
        selectedSingleId={ioModal.singleId}
      />
    </div>
  );
};
