import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Gender, Siswa, SiswaKelas, StudentStatus } from '../../types';
import { exportReportToPDF } from '../../lib/exportUtils';
import {
  formatDateID,
  generateNextId,
  generateUniqueId,
  nowTimestampID,
  todayISO,
} from '../../lib/utils';
import { StudentImportExportModal } from '../modals/StudentImportExportModal';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';

const AGAMA_LIST = ['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu', 'Lainnya'];
const STATUS_LIST: StudentStatus[] = ['Aktif', 'Lulus', 'Pindah', 'Nonaktif'];

function blankSiswa(nextId: string, defaultKelasId = ''): Siswa {
  const now = nowTimestampID();
  return {
    id_siswa: nextId,
    nis: '',
    nisn: '',
    nama_lengkap: '',
    jenis_kelamin: 'L',
    tempat_lahir: '',
    tanggal_lahir: '',
    agama: 'Islam',
    alamat: '',
    no_hp_siswa: '',
    nama_ayah: '',
    nama_ibu: '',
    no_hp_ortu: '',
    asal_sekolah: '',
    tahun_masuk: new Date().getFullYear().toString(),
    id_kelas: defaultKelasId,
    status: 'Aktif',
    dibuat_pada: now,
    diperbarui_pada: now,
  };
}

export const SiswaPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    logoBlobUrl,
    currentUserRecord,
    isAdmin,
    isWaliKelas,
    allowedClassIds,
    isMutating,
    commitSheets,
    pushToast,
  } = useApp();

  const canModify = isAdmin || isWaliKelas;
  const [filterKelas, setFilterKelas] = useState('');
  const [filterJk, setFilterJk] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Siswa | null>(null);
  const [form, setForm] = useState<Siswa>(() => blankSiswa('SIS-0001'));
  const [detailRow, setDetailRow] = useState<Siswa | null>(null);
  const [ioModal, setIoModal] = useState<{ open: boolean; mode: 'import' | 'export' }>({
    open: false,
    mode: 'import',
  });

  const kelasMap = useMemo(() => new Map(db.KELAS.map((k) => [k.id_kelas, k])), [db.KELAS]);
  const visibleClasses = useMemo(
    () =>
      allowedClassIds === null
        ? db.KELAS
        : db.KELAS.filter((k) => allowedClassIds.includes(k.id_kelas)),
    [allowedClassIds, db.KELAS]
  );

  const scopedStudents = useMemo(() => {
    return db.SISWA.filter((s) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(s.id_kelas)) return false;
      return true;
    });
  }, [allowedClassIds, db.SISWA]);

  const filtered = useMemo(() => {
    return scopedStudents.filter((s) => {
      if (filterKelas && s.id_kelas !== filterKelas) return false;
      if (filterJk && s.jenis_kelamin !== filterJk) return false;
      if (filterStatus && s.status !== filterStatus) return false;
      return true;
    });
  }, [scopedStudents, filterKelas, filterJk, filterStatus]);

  const openAdd = () => {
    const nextId = generateNextId(
      'SIS',
      db.SISWA.map((s) => s.id_siswa)
    );
    const defaultKelas = filterKelas || (visibleClasses.length === 1 ? visibleClasses[0].id_kelas : '');
    setEditing(null);
    setForm(blankSiswa(nextId, defaultKelas));
    setModalOpen(true);
  };

  const openEdit = (row: Siswa) => {
    setEditing(row);
    setForm({ ...row });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canModify) return;
    const cleanName = form.nama_lengkap.trim();
    const cleanNis = form.nis.trim();
    const cleanNisn = form.nisn.trim();
    if (!cleanName) {
      pushToast('error', 'Nama Lengkap wajib diisi.');
      return;
    }
    if (
      cleanNis &&
      db.SISWA.some(
        (s) => s.nis.trim().toLowerCase() === cleanNis.toLowerCase() && s.id_siswa !== form.id_siswa
      )
    ) {
      pushToast('error', `NIS ${cleanNis} sudah digunakan siswa lain.`);
      return;
    }
    if (
      cleanNisn &&
      db.SISWA.some(
        (s) =>
          s.nisn.trim().toLowerCase() === cleanNisn.toLowerCase() && s.id_siswa !== form.id_siswa
      )
    ) {
      pushToast('error', `NISN ${cleanNisn} sudah digunakan siswa lain.`);
      return;
    }

    const now = nowTimestampID();
    const today = todayISO();
    const record: Siswa = {
      ...form,
      nis: cleanNis,
      nisn: cleanNisn,
      nama_lengkap: cleanName,
      diperbarui_pada: now,
    };

    const nextSiswa = editing
      ? db.SISWA.map((s) => (s.id_siswa === editing.id_siswa ? record : s))
      : [...db.SISWA, record];

    let nextSiswaKelas: SiswaKelas[] = db.SISWA_KELAS;
    const classChanged = !editing
      ? Boolean(record.id_kelas)
      : editing.id_kelas !== record.id_kelas;

    if (classChanged) {
      nextSiswaKelas = db.SISWA_KELAS.map((sk) =>
        sk.id_siswa === record.id_siswa && sk.status === 'Aktif'
          ? { ...sk, status: 'Pindah' as const, tanggal_keluar: today, diperbarui_pada: now }
          : sk
      );
      if (record.id_kelas) {
        nextSiswaKelas.push({
          id_siswa_kelas: generateUniqueId('SKL'),
          id_siswa: record.id_siswa,
          id_kelas: record.id_kelas,
          tahun_pelajaran: sekolah.tahun_pelajaran_aktif,
          status: 'Aktif',
          tanggal_masuk: today,
          tanggal_keluar: '',
          catatan: editing ? 'Perubahan kelas dari form Data Siswa' : 'Penempatan awal',
          dibuat_pada: now,
          diperbarui_pada: now,
        });
      }
    }

    const ok = await commitSheets(
      { SISWA: nextSiswa, SISWA_KELAS: nextSiswaKelas },
      {
        aktivitas: editing ? `Mengubah data siswa ${cleanName}` : `Menambah siswa ${cleanName}`,
        modul: 'Data Siswa',
        jenis: editing ? 'Ubah' : 'Tambah',
        detail: `${record.id_siswa}${cleanNis ? ` · NIS ${cleanNis}` : ''}`,
      },
      {
        title: editing ? 'Simpan Perubahan Siswa' : 'Tambah Data Siswa',
        message: `Data siswa "${cleanName}"${cleanNis ? ` (NIS ${cleanNis})` : ''} akan disimpan di penyimpanan perangkat.`,
        confirmLabel: 'Simpan',
      }
    );
    if (ok) {
      setModalOpen(false);
      pushToast('success', editing ? 'Data siswa diperbarui.' : 'Siswa baru ditambahkan.');
    }
  };

  const handleDeactivateOrDelete = async (row: Siswa) => {
    if (!canModify) return;
    if (row.status === 'Aktif' && !isAdmin) {
      const next = db.SISWA.map((s) =>
        s.id_siswa === row.id_siswa
          ? { ...s, status: 'Nonaktif' as const, diperbarui_pada: nowTimestampID() }
          : s
      );
      const ok = await commitSheets(
        { SISWA: next },
        {
          aktivitas: `Menonaktifkan siswa ${row.nama_lengkap}`,
          modul: 'Data Siswa',
          jenis: 'Ubah',
          detail: row.nis,
        },
        {
          title: 'Nonaktifkan Siswa',
          message: `Ubah status "${row.nama_lengkap}" menjadi Nonaktif? Riwayat nilai dan absensi tetap tersimpan.`,
          confirmLabel: 'Nonaktifkan',
          variant: 'danger',
        }
      );
      if (ok) pushToast('success', 'Status siswa diubah menjadi Nonaktif.');
      return;
    }

    const ok = await commitSheets(
      { SISWA: db.SISWA.filter((s) => s.id_siswa !== row.id_siswa) },
      {
        aktivitas: `Menghapus siswa ${row.nama_lengkap}`,
        modul: 'Data Siswa',
        jenis: 'Hapus',
        detail: row.nis ? `${row.id_siswa} · NIS ${row.nis}` : row.id_siswa,
      },
      {
        title: 'Hapus Data Siswa',
        message: `Hapus "${row.nama_lengkap}"${row.nis ? ` (NIS ${row.nis})` : ''} dari data siswa? Jika ingin menjaga riwayat absensi dan nilai, ubah status menjadi Nonaktif melalui tombol Ubah.`,
        confirmLabel: 'Hapus Permanen',
        variant: 'danger',
      }
    );
    if (ok) pushToast('success', 'Data siswa dihapus.');
  };

  const handlePrintPdf = async () => {
    try {
      const res = await exportReportToPDF({
        filename: `Data_Siswa_${formatDateID(todayISO()).replace(/\//g, '-')}.pdf`,
        title: 'Daftar Data Induk Siswa',
        subtitle: [
          `Tahun Pelajaran ${sekolah.tahun_pelajaran_aktif} Semester ${sekolah.semester_aktif}`,
          filterKelas ? `Kelas ${kelasMap.get(filterKelas)?.nama_kelas || ''}` : 'Semua Kelas',
          filterStatus ? `Status ${filterStatus}` : '',
        ]
          .filter(Boolean)
          .join('  ·  '),
        orientation: 'landscape',
        sekolah,
        logoSrc: logoBlobUrl,
        reportConfig: settings.report,
        headers: ['No', 'NIS', 'NISN', 'Nama Lengkap', 'JK', 'Tempat, Tgl Lahir', 'Kelas', 'No HP Ortu', 'Status'],
        rows: filtered.map((s, i) => [
          i + 1,
          s.nis || '-',
          s.nisn || '-',
          s.nama_lengkap,
          s.jenis_kelamin,
          `${s.tempat_lahir || '-'}, ${formatDateID(s.tanggal_lahir)}`,
          kelasMap.get(s.id_kelas)?.nama_kelas || '-',
          s.no_hp_ortu || '-',
          s.status,
        ]),
        numericColumns: [0],
        printedBy: currentUserRecord?.nama_lengkap,
      });
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal membuat dokumen PDF data siswa.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Dokumen PDF tersimpan di: ${res.location}`
          : 'Dokumen PDF data siswa mulai diunduh.'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal membuat dokumen PDF data siswa.');
    }
  };

  const columns: ColumnDef<Siswa>[] = [
    {
      key: 'nis',
      header: 'NIS / NISN',
      sortable: true,
      render: (r) => (
        <div className="font-mono text-xs tabular-nums whitespace-nowrap">
          <p className="font-medium text-slate-900">{r.nis || '-'}</p>
          <p className="text-slate-500">{r.nisn || '-'}</p>
        </div>
      ),
    },
    {
      key: 'nama_lengkap',
      header: 'Nama Lengkap',
      sortable: true,
      render: (r) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-[#0F2744]">{r.nama_lengkap}</p>
          <p className="text-xs text-slate-500">
            {r.tempat_lahir || '-'}, {formatDateID(r.tanggal_lahir)}
          </p>
        </div>
      ),
    },
    {
      key: 'jenis_kelamin',
      header: 'JK',
      sortable: true,
      align: 'center',
      render: (r) => r.jenis_kelamin,
    },
    {
      key: 'id_kelas',
      header: 'Kelas',
      sortable: true,
      sortValue: (r) => kelasMap.get(r.id_kelas)?.nama_kelas || '',
      render: (r) => (
        <span className="font-medium text-slate-800 whitespace-nowrap">
          {kelasMap.get(r.id_kelas)?.nama_kelas || '-'}
        </span>
      ),
    },
    {
      key: 'no_hp_ortu',
      header: 'Orang Tua / Wali',
      render: (r) => (
        <div className="text-xs">
          <p className="text-slate-700 truncate max-w-[160px]">{r.nama_ayah || r.nama_ibu || '-'}</p>
          <p className="font-mono tabular-nums text-slate-500">{r.no_hp_ortu || '-'}</p>
        </div>
      ),
    },
    {
      key: 'tahun_masuk',
      header: 'Masuk',
      sortable: true,
      align: 'right',
      className: 'font-mono text-xs tabular-nums',
      render: (r) => r.tahun_masuk || '-',
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (r) => {
        const cls =
          r.status === 'Aktif'
            ? 'text-emerald-700'
            : r.status === 'Lulus'
            ? 'text-[#2563EB]'
            : r.status === 'Pindah'
            ? 'text-amber-700'
            : 'text-slate-500';
        return <span className={`text-xs font-semibold whitespace-nowrap ${cls}`}>{r.status}</span>;
      },
    },
    {
      key: 'aksi',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setDetailRow(r)}
            title="Detail siswa"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#0F2744]"
          >
            <Eye className="h-4 w-4" />
          </button>
          {canModify && (
            <>
              <button
                type="button"
                onClick={() => openEdit(r)}
                title="Ubah siswa"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#2563EB]"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleDeactivateOrDelete(r)}
                title={isAdmin ? 'Hapus siswa' : 'Nonaktifkan siswa'}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const totalL = filtered.filter((s) => s.jenis_kelamin === 'L').length;
  const totalP = filtered.filter((s) => s.jenis_kelamin === 'P').length;
  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Data Siswa</h1>
          <p className="mt-0.5 text-sm font-mono tabular-nums text-slate-500">
            Menampilkan {filtered.length} siswa · {totalL} laki-laki · {totalP} perempuan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handlePrintPdf()}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setIoModal({ open: true, mode: 'export' })}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Ekspor</span>
          </button>
          {canModify && (
            <>
              <button
                type="button"
                onClick={() => setIoModal({ open: true, mode: 'import' })}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                <span>Impor</span>
              </button>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Siswa</span>
              </button>
            </>
          )}
        </div>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id_siswa}
        searchPlaceholder="Cari nama, NIS, NISN, atau nama orang tua..."
        searchFilter={(r, q) =>
          [r.id_siswa, r.nis, r.nisn, r.nama_lengkap, r.nama_ayah, r.nama_ibu, r.asal_sekolah]
            .join(' ')
            .toLowerCase()
            .includes(q)
        }
        filters={
          <>
            <select
              value={filterKelas}
              onChange={(e) => setFilterKelas(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">Semua Kelas</option>
              {visibleClasses.map((k) => (
                <option key={k.id_kelas} value={k.id_kelas}>
                  {k.nama_kelas}
                </option>
              ))}
            </select>
            <select
              value={filterJk}
              onChange={(e) => setFilterJk(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">L / P</option>
              <option value="L">Laki-laki</option>
              <option value="P">Perempuan</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">Semua Status</option>
              {STATUS_LIST.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </>
        }
        emptyTitle="Belum ada data siswa"
        emptyDescription="Tambahkan siswa satu per satu atau impor massal dari berkas Excel (.xlsx) dan CSV."
        emptyAction={
          canModify && (
            <div className="inline-flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B]"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Siswa</span>
              </button>
              <button
                type="button"
                onClick={() => setIoModal({ open: true, mode: 'import' })}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-4 w-4" />
                <span>Impor Excel</span>
              </button>
            </div>
          )
        }
      />

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Ubah Data Siswa' : 'Tambah Siswa Baru'}
        subtitle={`ID Otomatis: ${form.id_siswa}`}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              form="siswa-form"
              disabled={isMutating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Simpan Siswa</span>
            </button>
          </>
        }
      >
        <form id="siswa-form" onSubmit={(e) => void handleSave(e)} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              NIS <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              type="text"
              value={form.nis}
              onChange={(e) => setForm({ ...form, nis: e.target.value })}
              placeholder="Boleh dikosongkan"
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              NISN <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <input
              type="text"
              value={form.nisn}
              onChange={(e) => setForm({ ...form, nisn: e.target.value })}
              placeholder="Boleh dikosongkan"
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Jenis Kelamin</label>
            <select
              value={form.jenis_kelamin}
              onChange={(e) => setForm({ ...form, jenis_kelamin: e.target.value as Gender })}
              className={inputCls}
            >
              <option value="L">Laki-laki</option>
              <option value="P">Perempuan</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Nama Lengkap <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={form.nama_lengkap}
              onChange={(e) => setForm({ ...form, nama_lengkap: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Agama</label>
            <select
              value={form.agama}
              onChange={(e) => setForm({ ...form, agama: e.target.value })}
              className={inputCls}
            >
              {AGAMA_LIST.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Tempat Lahir</label>
            <input
              type="text"
              value={form.tempat_lahir}
              onChange={(e) => setForm({ ...form, tempat_lahir: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Tanggal Lahir</label>
            <input
              type="date"
              value={form.tanggal_lahir}
              onChange={(e) => setForm({ ...form, tanggal_lahir: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nomor HP Siswa</label>
            <input
              type="tel"
              value={form.no_hp_siswa}
              onChange={(e) => setForm({ ...form, no_hp_siswa: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-slate-700">Alamat</label>
            <textarea
              rows={2}
              value={form.alamat}
              onChange={(e) => setForm({ ...form, alamat: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nama Ayah</label>
            <input
              type="text"
              value={form.nama_ayah}
              onChange={(e) => setForm({ ...form, nama_ayah: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Nama Ibu</label>
            <input
              type="text"
              value={form.nama_ibu}
              onChange={(e) => setForm({ ...form, nama_ibu: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">No HP Orang Tua / Wali</label>
            <input
              type="tel"
              value={form.no_hp_ortu}
              onChange={(e) => setForm({ ...form, no_hp_ortu: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Asal Sekolah</label>
            <input
              type="text"
              value={form.asal_sekolah}
              onChange={(e) => setForm({ ...form, asal_sekolah: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Tahun Masuk</label>
            <input
              type="text"
              value={form.tahun_masuk}
              onChange={(e) => setForm({ ...form, tahun_masuk: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Kelas</label>
            <select
              value={form.id_kelas}
              onChange={(e) => setForm({ ...form, id_kelas: e.target.value })}
              className={inputCls}
            >
              <option value="">— Belum ditempatkan —</option>
              {visibleClasses.map((k) => (
                <option key={k.id_kelas} value={k.id_kelas}>
                  {k.nama_kelas}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Status Siswa</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}
              className={inputCls}
            >
              {STATUS_LIST.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        title={detailRow?.nama_lengkap || ''}
        subtitle={
          detailRow
            ? `${detailRow.id_siswa} · NIS ${detailRow.nis || '-'} · NISN ${detailRow.nisn || '-'}`
            : ''
        }
        size="lg"
      >
        {detailRow && (
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            {[
              ['Kelas Saat Ini', kelasMap.get(detailRow.id_kelas)?.nama_kelas || '-'],
              ['Status Siswa', detailRow.status],
              ['Jenis Kelamin', detailRow.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'],
              [
                'Tempat, Tanggal Lahir',
                `${detailRow.tempat_lahir || '-'}, ${formatDateID(detailRow.tanggal_lahir)}`,
              ],
              ['Agama', detailRow.agama || '-'],
              ['Nomor HP Siswa', detailRow.no_hp_siswa || '-'],
              ['Nama Ayah', detailRow.nama_ayah || '-'],
              ['Nama Ibu', detailRow.nama_ibu || '-'],
              ['No HP Orang Tua / Wali', detailRow.no_hp_ortu || '-'],
              ['Asal Sekolah', detailRow.asal_sekolah || '-'],
              ['Tahun Masuk', detailRow.tahun_masuk || '-'],
              ['Terakhir Diperbarui', detailRow.diperbarui_pada || '-'],
              ['Alamat', detailRow.alamat || '-'],
            ].map(([label, val]) => (
              <div key={label} className="border-b border-slate-100 pb-2.5">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{val}</dd>
              </div>
            ))}
          </dl>
        )}
      </Modal>

      <StudentImportExportModal
        open={ioModal.open}
        initialMode={ioModal.mode}
        onClose={() => setIoModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
};
