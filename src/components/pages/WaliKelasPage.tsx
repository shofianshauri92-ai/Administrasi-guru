import React, { useMemo, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ActiveStatus, SemesterType, WaliKelas } from '../../types';
import { generateNextId, nowTimestampID } from '../../lib/utils';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';

export const WaliKelasPage: React.FC = () => {
  const { db, sekolah, settings, isAdmin, isMutating, commitSheets, pushToast, setActivePage } =
    useApp();

  const [filterTahun, setFilterTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [filterSemester, setFilterSemester] = useState<string>(sekolah.semester_aktif);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WaliKelas | null>(null);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<WaliKelas>({
    id_wali_kelas: '',
    id_guru: '',
    id_kelas: '',
    tahun_pelajaran: sekolah.tahun_pelajaran_aktif,
    semester: sekolah.semester_aktif,
    status: 'Aktif',
    dibuat_pada: '',
    diperbarui_pada: '',
  });

  const guruMap = useMemo(() => new Map(db.GURU.map((g) => [g.id_guru, g])), [db.GURU]);
  const kelasMap = useMemo(() => new Map(db.KELAS.map((k) => [k.id_kelas, k])), [db.KELAS]);

  const filtered = useMemo(() => {
    return db.WALI_KELAS.filter((w) => {
      if (filterTahun && w.tahun_pelajaran !== filterTahun) return false;
      if (filterSemester && w.semester !== filterSemester) return false;
      return true;
    });
  }, [db.WALI_KELAS, filterTahun, filterSemester]);

  const openAdd = () => {
    const now = nowTimestampID();
    setEditing(null);
    setFormError('');
    setForm({
      id_wali_kelas: generateNextId(
        'WLK',
        db.WALI_KELAS.map((w) => w.id_wali_kelas)
      ),
      id_guru: '',
      id_kelas: '',
      tahun_pelajaran: filterTahun || sekolah.tahun_pelajaran_aktif,
      semester: (filterSemester as SemesterType) || sekolah.semester_aktif,
      status: 'Aktif',
      dibuat_pada: now,
      diperbarui_pada: now,
    });
    setModalOpen(true);
  };

  const openEdit = (row: WaliKelas) => {
    setEditing(row);
    setFormError('');
    setForm({ ...row });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setFormError('');
    if (!form.id_guru || !form.id_kelas) {
      setFormError('Pilih guru dan kelas terlebih dahulu.');
      return;
    }

    if (form.status === 'Aktif') {
      const duplicateClass = db.WALI_KELAS.find(
        (w) =>
          w.status === 'Aktif' &&
          w.id_wali_kelas !== form.id_wali_kelas &&
          w.id_kelas === form.id_kelas &&
          w.tahun_pelajaran === form.tahun_pelajaran &&
          w.semester === form.semester
      );
      if (duplicateClass) {
        const currentHolder = guruMap.get(duplicateClass.id_guru)?.nama_lengkap || duplicateClass.id_guru;
        setFormError(
          `Kelas ini sudah memiliki wali kelas aktif pada periode ${form.tahun_pelajaran} (${form.semester}), yaitu ${currentHolder}.`
        );
        return;
      }

      const duplicateTeacher = db.WALI_KELAS.find(
        (w) =>
          w.status === 'Aktif' &&
          w.id_wali_kelas !== form.id_wali_kelas &&
          w.id_guru === form.id_guru &&
          w.tahun_pelajaran === form.tahun_pelajaran &&
          w.semester === form.semester
      );
      if (duplicateTeacher) {
        const heldClass = kelasMap.get(duplicateTeacher.id_kelas)?.nama_kelas || duplicateTeacher.id_kelas;
        setFormError(
          `Guru tersebut sudah bertugas sebagai wali kelas aktif di ${heldClass} pada periode yang sama.`
        );
        return;
      }
    }

    const updated: WaliKelas = { ...form, diperbarui_pada: nowTimestampID() };
    const nextList = editing
      ? db.WALI_KELAS.map((w) => (w.id_wali_kelas === editing.id_wali_kelas ? updated : w))
      : [...db.WALI_KELAS, updated];

    const guruName = guruMap.get(form.id_guru)?.nama_lengkap || form.id_guru;
    const kelasName = kelasMap.get(form.id_kelas)?.nama_kelas || form.id_kelas;

    const ok = await commitSheets(
      { WALI_KELAS: nextList },
      {
        aktivitas: editing
          ? `Mengubah penugasan wali kelas ${kelasName}`
          : `Menetapkan ${guruName} sebagai wali kelas ${kelasName}`,
        modul: 'Wali Kelas',
        jenis: editing ? 'Ubah' : 'Tambah',
        detail: `${form.tahun_pelajaran} ${form.semester} · ${form.status}`,
      },
      {
        title: editing ? 'Simpan Perubahan Wali Kelas' : 'Tetapkan Wali Kelas',
        message: `${guruName} akan ditetapkan untuk kelas ${kelasName} periode ${form.tahun_pelajaran} semester ${form.semester} (${form.status}).`,
        confirmLabel: 'Simpan',
      }
    );
    if (ok) {
      setModalOpen(false);
      pushToast('success', 'Penugasan wali kelas berhasil disimpan.');
    }
  };

  const handleDelete = async (row: WaliKelas) => {
    if (!isAdmin) return;
    const guruName = guruMap.get(row.id_guru)?.nama_lengkap || row.id_guru;
    const kelasName = kelasMap.get(row.id_kelas)?.nama_kelas || row.id_kelas;
    const ok = await commitSheets(
      { WALI_KELAS: db.WALI_KELAS.filter((w) => w.id_wali_kelas !== row.id_wali_kelas) },
      {
        aktivitas: `Menghapus penugasan wali kelas ${kelasName}`,
        modul: 'Wali Kelas',
        jenis: 'Hapus',
        detail: `${guruName} · ${row.tahun_pelajaran} ${row.semester}`,
      },
      {
        title: 'Hapus Penugasan Wali Kelas',
        message: `Hapus penugasan ${guruName} di kelas ${kelasName} (${row.tahun_pelajaran} ${row.semester})?`,
        confirmLabel: 'Hapus',
        variant: 'danger',
      }
    );
    if (ok) pushToast('success', 'Penugasan wali kelas dihapus.');
  };

  const columns: ColumnDef<WaliKelas>[] = [
    {
      key: 'id_kelas',
      header: 'Kelas',
      sortable: true,
      sortValue: (r) => kelasMap.get(r.id_kelas)?.nama_kelas || r.id_kelas,
      render: (r) => {
        const k = kelasMap.get(r.id_kelas);
        return (
          <div>
            <p className="font-semibold text-[#0F2744]">{k?.nama_kelas || r.id_kelas}</p>
            {k && (
              <p className="text-xs text-slate-500">
                Tingkat {k.tingkat}
                {k.jurusan ? ` · ${k.jurusan}` : ''}
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'id_guru',
      header: 'Nama Wali Kelas',
      sortable: true,
      sortValue: (r) => guruMap.get(r.id_guru)?.nama_lengkap || r.id_guru,
      render: (r) => {
        const g = guruMap.get(r.id_guru);
        return (
          <div>
            <p className="font-medium text-slate-900">{g?.nama_lengkap || r.id_guru}</p>
            <p className="text-xs font-mono tabular-nums text-slate-500">
              {g?.nip ? `NIP ${g.nip}` : g?.no_hp || '-'}
            </p>
          </div>
        );
      },
    },
    {
      key: 'tahun_pelajaran',
      header: 'Periode',
      sortable: true,
      render: (r) => (
        <span className="font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
          {r.tahun_pelajaran} · {r.semester}
        </span>
      ),
    },
    {
      key: 'jumlah_siswa',
      header: 'Siswa Aktif',
      align: 'right',
      render: (r) => {
        const count = db.SISWA.filter((s) => s.id_kelas === r.id_kelas && s.status === 'Aktif').length;
        return <span className="font-mono tabular-nums text-slate-700">{count}</span>;
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (r) => (
        <span
          className={`text-xs font-semibold ${
            r.status === 'Aktif' ? 'text-emerald-700' : 'text-slate-500'
          }`}
        >
          {r.status}
        </span>
      ),
    },
    {
      key: 'aksi',
      header: 'Aksi',
      align: 'right',
      render: (r) =>
        isAdmin ? (
          <div className="inline-flex items-center gap-1 whitespace-nowrap">
            <button
              type="button"
              onClick={() => openEdit(r)}
              title="Ubah penugasan"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#2563EB]"
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleDelete(r)}
              title="Hapus penugasan"
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ) : null,
    },
  ];

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Data Guru Wali Kelas</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Satu kelas hanya dapat memiliki satu wali kelas aktif pada tahun pelajaran dan semester
            yang sama.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tetapkan Wali Kelas</span>
          </button>
        )}
      </div>

      {(db.GURU.length === 0 || db.KELAS.length === 0) && (
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600">
          Pastikan{' '}
          {db.GURU.length === 0 && (
            <button
              type="button"
              onClick={() => setActivePage('guru')}
              className="font-semibold text-[#2563EB] hover:underline"
            >
              Data Guru
            </button>
          )}
          {db.GURU.length === 0 && db.KELAS.length === 0 && ' dan '}
          {db.KELAS.length === 0 && (
            <button
              type="button"
              onClick={() => setActivePage('pengaturan')}
              className="font-semibold text-[#2563EB] hover:underline"
            >
              Daftar Kelas di Pengaturan
            </button>
          )}{' '}
          sudah diisi sebelum menambahkan penugasan wali kelas.
        </div>
      )}

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id_wali_kelas}
        searchPlaceholder="Cari nama guru atau kelas..."
        searchFilter={(r, q) =>
          [
            guruMap.get(r.id_guru)?.nama_lengkap || '',
            guruMap.get(r.id_guru)?.nip || '',
            kelasMap.get(r.id_kelas)?.nama_kelas || '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(q)
        }
        filters={
          <>
            <select
              value={filterTahun}
              onChange={(e) => setFilterTahun(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums text-slate-700"
            >
              <option value="">Semua Tahun Pelajaran</option>
              {Array.from(new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])).map(
                (tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                )
              )}
            </select>
            <select
              value={filterSemester}
              onChange={(e) => setFilterSemester(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">Semua Semester</option>
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </>
        }
        emptyTitle="Belum ada penugasan wali kelas"
        emptyDescription="Tetapkan guru aktif dari database untuk membina setiap rombongan belajar."
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Ubah Penugasan Wali Kelas' : 'Tambah Wali Kelas'}
        size="md"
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
              form="wali-form"
              disabled={isMutating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Simpan</span>
            </button>
          </>
        }
      >
        <form id="wali-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tahun Pelajaran</label>
              <select
                value={form.tahun_pelajaran}
                onChange={(e) => setForm({ ...form, tahun_pelajaran: e.target.value })}
                className={`${inputCls} font-mono tabular-nums`}
              >
                {Array.from(
                  new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])
                ).map((tp) => (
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
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Rombongan Belajar / Kelas <span className="text-red-600">*</span>
            </label>
            <select
              required
              value={form.id_kelas}
              onChange={(e) => setForm({ ...form, id_kelas: e.target.value })}
              className={inputCls}
            >
              <option value="">— Pilih kelas —</option>
              {db.KELAS.filter((k) => k.status === 'Aktif').map((k) => (
                <option key={k.id_kelas} value={k.id_kelas}>
                  {k.nama_kelas} ({k.jenjang} Tingkat {k.tingkat}
                  {k.jurusan ? ` - ${k.jurusan}` : ''})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Guru Wali Kelas <span className="text-red-600">*</span>
            </label>
            <select
              required
              value={form.id_guru}
              onChange={(e) => setForm({ ...form, id_guru: e.target.value })}
              className={inputCls}
            >
              <option value="">— Pilih guru —</option>
              {db.GURU.filter((g) => g.status === 'Aktif').map((g) => (
                <option key={g.id_guru} value={g.id_guru}>
                  {g.nama_lengkap} {g.nip ? `(${g.nip})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Status Penugasan</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as ActiveStatus })}
              className={inputCls}
            >
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
};
