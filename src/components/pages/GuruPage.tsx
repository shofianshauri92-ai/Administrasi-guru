import React, { useMemo, useState } from 'react';
import { Eye, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ActiveStatus, Gender, Guru } from '../../types';
import {
  formatDateID,
  generateNextId,
  joinIds,
  nowTimestampID,
  splitIds,
} from '../../lib/utils';
import { DataTable, type ColumnDef } from '../ui/DataTable';
import { Modal } from '../ui/Modal';

const STATUS_KEPEGAWAIAN = ['PNS', 'PPPK', 'GTY', 'GTT', 'Honorer', 'Kontrak'];
const PENDIDIKAN_LIST = ['D3', 'D4', 'S1', 'S2', 'S3'];

function blankGuru(nextId: string): Guru {
  const now = nowTimestampID();
  return {
    id_guru: nextId,
    nip: '',
    nuptk: '',
    nama_lengkap: '',
    jenis_kelamin: 'L',
    tempat_lahir: '',
    tanggal_lahir: '',
    alamat: '',
    no_hp: '',
    email: '',
    pendidikan_terakhir: 'S1',
    status_kepegawaian: 'PNS',
    jabatan: 'Guru Mata Pelajaran',
    mapel_ids: '',
    status: 'Aktif',
    dibuat_pada: now,
    diperbarui_pada: now,
  };
}

export const GuruPage: React.FC = () => {
  const { db, isAdmin, isMutating, commitSheets, pushToast, setActivePage } = useApp();
  const [filterMapel, setFilterMapel] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Guru | null>(null);
  const [form, setForm] = useState<Guru>(() => blankGuru('GRU-0001'));
  const [detailRow, setDetailRow] = useState<Guru | null>(null);

  const mapelMap = useMemo(() => {
    return new Map(db.MATA_PELAJARAN.map((m) => [m.id_mapel, m.nama_mapel]));
  }, [db.MATA_PELAJARAN]);

  const formatMapelNames = (idsCsv: string) => {
    const names = splitIds(idsCsv)
      .map((id) => mapelMap.get(id))
      .filter(Boolean);
    return names.length > 0 ? names.join(', ') : '-';
  };

  const filtered = useMemo(() => {
    return db.GURU.filter((g) => {
      if (filterStatus && g.status !== filterStatus) return false;
      if (filterMapel && !splitIds(g.mapel_ids).includes(filterMapel)) return false;
      return true;
    });
  }, [db.GURU, filterMapel, filterStatus]);

  const openAdd = () => {
    const nextId = generateNextId(
      'GRU',
      db.GURU.map((g) => g.id_guru)
    );
    setEditing(null);
    setForm(blankGuru(nextId));
    setModalOpen(true);
  };

  const openEdit = (row: Guru) => {
    setEditing(row);
    setForm({ ...row });
    setModalOpen(true);
  };

  const toggleMapel = (idMapel: string) => {
    const set = new Set(splitIds(form.mapel_ids));
    if (set.has(idMapel)) set.delete(idMapel);
    else set.add(idMapel);
    setForm((prev) => ({ ...prev, mapel_ids: joinIds(Array.from(set)) }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const cleanName = form.nama_lengkap.trim();
    if (!cleanName) {
      pushToast('error', 'Nama lengkap guru wajib diisi.');
      return;
    }
    const cleanNip = form.nip.trim();
    if (
      cleanNip &&
      db.GURU.some((g) => g.nip.trim() === cleanNip && g.id_guru !== form.id_guru)
    ) {
      pushToast('error', `NIP ${cleanNip} sudah terdaftar pada guru lain.`);
      return;
    }

    const now = nowTimestampID();
    const record: Guru = {
      ...form,
      nama_lengkap: cleanName,
      nip: cleanNip,
      nuptk: form.nuptk.trim(),
      email: form.email.trim().toLowerCase(),
      diperbarui_pada: now,
    };

    const nextList = editing
      ? db.GURU.map((g) => (g.id_guru === editing.id_guru ? record : g))
      : [...db.GURU, record];

    const ok = await commitSheets(
      { GURU: nextList },
      {
        aktivitas: editing ? `Mengubah data guru ${cleanName}` : `Menambah guru ${cleanName}`,
        modul: 'Data Guru',
        jenis: editing ? 'Ubah' : 'Tambah',
        detail: `${record.id_guru}${cleanNip ? ` · NIP ${cleanNip}` : ''}`,
      },
      {
        title: editing ? 'Simpan Perubahan Guru' : 'Tambah Data Guru',
        message: `Data guru "${cleanName}" (${record.id_guru}) akan disimpan di penyimpanan perangkat.`,
        confirmLabel: 'Simpan',
      }
    );
    if (ok) {
      setModalOpen(false);
      pushToast('success', editing ? 'Data guru berhasil diperbarui.' : 'Guru baru berhasil ditambahkan.');
    }
  };

  const handleDelete = async (row: Guru) => {
    if (!isAdmin) return;
    const linkedWali = db.WALI_KELAS.some((w) => w.id_guru === row.id_guru && w.status === 'Aktif');
    if (linkedWali) {
      pushToast(
        'error',
        'Guru masih aktif sebagai Wali Kelas. Nonaktifkan penugasan wali kelas terlebih dahulu atau ubah status guru menjadi Nonaktif.'
      );
      return;
    }
    const ok = await commitSheets(
      { GURU: db.GURU.filter((g) => g.id_guru !== row.id_guru) },
      {
        aktivitas: `Menghapus data guru ${row.nama_lengkap}`,
        modul: 'Data Guru',
        jenis: 'Hapus',
        detail: row.id_guru,
      },
      {
        title: 'Hapus Data Guru',
        message: `Apakah Anda yakin ingin menghapus data "${row.nama_lengkap}" (${row.id_guru}) dari daftar guru?`,
        confirmLabel: 'Hapus',
        variant: 'danger',
      }
    );
    if (ok) {
      pushToast('success', 'Data guru berhasil dihapus.');
    }
  };

  const columns: ColumnDef<Guru>[] = [
    {
      key: 'id_guru',
      header: 'ID',
      sortable: true,
      className: 'font-mono text-xs tabular-nums whitespace-nowrap',
      render: (r) => r.id_guru,
    },
    {
      key: 'nama_lengkap',
      header: 'Nama Guru',
      sortable: true,
      render: (r) => (
        <div className="min-w-[180px]">
          <p className="font-semibold text-[#0F2744]">{r.nama_lengkap}</p>
          <p className="text-xs font-mono tabular-nums text-slate-500">
            {r.nip ? `NIP ${r.nip}` : r.nuptk ? `NUPTK ${r.nuptk}` : 'Tanpa NIP/NUPTK'}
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
      key: 'mapel_ids',
      header: 'Mata Pelajaran',
      render: (r) => (
        <span className="block max-w-[240px] truncate text-xs text-slate-700" title={formatMapelNames(r.mapel_ids)}>
          {formatMapelNames(r.mapel_ids)}
        </span>
      ),
    },
    {
      key: 'status_kepegawaian',
      header: 'Kepegawaian',
      sortable: true,
      render: (r) => (
        <span className="text-xs text-slate-600 whitespace-nowrap">
          {r.status_kepegawaian} · {r.pendidikan_terakhir}
        </span>
      ),
    },
    {
      key: 'no_hp',
      header: 'Kontak',
      render: (r) => (
        <div className="text-xs">
          <p className="font-mono tabular-nums text-slate-700">{r.no_hp || '-'}</p>
          {r.email && <p className="text-slate-500 truncate max-w-[180px]">{r.email}</p>}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      render: (r) => (
        <span
          className={`text-xs font-semibold whitespace-nowrap ${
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
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setDetailRow(r)}
            title="Lihat detail"
            className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#0F2744]"
          >
            <Eye className="h-4 w-4" />
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => openEdit(r)}
                title="Ubah data"
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#2563EB]"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(r)}
                title="Hapus data"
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

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15';

  const aktifCount = db.GURU.filter((g) => g.status === 'Aktif').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">
            Data Guru Mata Pelajaran
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 font-mono tabular-nums">
            Total {db.GURU.length} guru · {aktifCount} aktif · {db.GURU.length - aktifCount} nonaktif
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Guru</span>
          </button>
        )}
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(r) => r.id_guru}
        searchPlaceholder="Cari nama, NIP, NUPTK, atau mapel..."
        searchFilter={(r, q) =>
          [r.id_guru, r.nama_lengkap, r.nip, r.nuptk, r.email, formatMapelNames(r.mapel_ids)]
            .join(' ')
            .toLowerCase()
            .includes(q)
        }
        filters={
          <>
            <select
              value={filterMapel}
              onChange={(e) => setFilterMapel(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">Semua Mata Pelajaran</option>
              {db.MATA_PELAJARAN.map((m) => (
                <option key={m.id_mapel} value={m.id_mapel}>
                  {m.nama_mapel}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 focus:border-[#2563EB] focus:outline-none"
            >
              <option value="">Semua Status</option>
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </>
        }
        emptyTitle="Belum ada data guru"
        emptyDescription="Tambahkan guru mata pelajaran agar dapat ditugaskan sebagai wali kelas serta pengampu penilaian."
        emptyAction={
          isAdmin && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B]"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Guru Pertama</span>
            </button>
          )
        }
      />

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Ubah Data Guru' : 'Tambah Guru Mata Pelajaran'}
        subtitle={`ID Otomatis: ${form.id_guru}`}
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
              form="guru-form"
              disabled={isMutating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Simpan Data</span>
            </button>
          </>
        }
      >
        <form id="guru-form" onSubmit={(e) => void handleSave(e)} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">NIP</label>
            <input
              type="text"
              value={form.nip}
              onChange={(e) => setForm({ ...form, nip: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">NUPTK</label>
            <input
              type="text"
              value={form.nuptk}
              onChange={(e) => setForm({ ...form, nuptk: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Nama Lengkap & Gelar <span className="text-red-600">*</span>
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
            <label className="block text-xs font-semibold text-slate-700">Nomor HP</label>
            <input
              type="tel"
              value={form.no_hp}
              onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
              className={`${inputCls} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Pendidikan Terakhir</label>
            <select
              value={form.pendidikan_terakhir}
              onChange={(e) => setForm({ ...form, pendidikan_terakhir: e.target.value })}
              className={inputCls}
            >
              {PENDIDIKAN_LIST.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Status Kepegawaian</label>
            <select
              value={form.status_kepegawaian}
              onChange={(e) => setForm({ ...form, status_kepegawaian: e.target.value })}
              className={inputCls}
            >
              {STATUS_KEPEGAWAIAN.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Jabatan</label>
            <input
              type="text"
              value={form.jabatan}
              onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Status Guru</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as ActiveStatus })}
              className={inputCls}
            >
              <option value="Aktif">Aktif</option>
              <option value="Nonaktif">Nonaktif</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">Alamat</label>
            <textarea
              rows={2}
              value={form.alamat}
              onChange={(e) => setForm({ ...form, alamat: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
            />
          </div>
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Mata Pelajaran yang Diampu
              </label>
              {db.MATA_PELAJARAN.length === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setActivePage('pengaturan');
                  }}
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Tambah mata pelajaran di Pengaturan
                </button>
              )}
            </div>
            {db.MATA_PELAJARAN.length === 0 ? (
              <p className="mt-1.5 text-xs text-slate-500">
                Belum ada daftar mata pelajaran. Anda tetap dapat menyimpan guru dan mengatur mapel
                nanti.
              </p>
            ) : (
              <div className="mt-2 grid max-h-40 gap-2 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-3">
                {db.MATA_PELAJARAN.filter((m) => m.status === 'Aktif').map((m) => {
                  const checked = splitIds(form.mapel_ids).includes(m.id_mapel);
                  return (
                    <label
                      key={m.id_mapel}
                      className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMapel(m.id_mapel)}
                        className="h-4 w-4 rounded border-slate-300 text-[#0F2744] focus:ring-[#2563EB]"
                      />
                      <span className="truncate">{m.nama_mapel}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        title={detailRow?.nama_lengkap || ''}
        subtitle={detailRow ? `${detailRow.id_guru} · ${detailRow.status}` : ''}
        size="lg"
      >
        {detailRow && (
          <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
            {[
              ['NIP', detailRow.nip || '-'],
              ['NUPTK', detailRow.nuptk || '-'],
              ['Jenis Kelamin', detailRow.jenis_kelamin === 'L' ? 'Laki-laki' : 'Perempuan'],
              [
                'Tempat, Tanggal Lahir',
                `${detailRow.tempat_lahir || '-'}, ${formatDateID(detailRow.tanggal_lahir)}`,
              ],
              ['Pendidikan Terakhir', detailRow.pendidikan_terakhir || '-'],
              ['Status Kepegawaian', detailRow.status_kepegawaian || '-'],
              ['Jabatan', detailRow.jabatan || '-'],
              ['Nomor HP', detailRow.no_hp || '-'],
              ['Email', detailRow.email || '-'],
              ['Mata Pelajaran Diampu', formatMapelNames(detailRow.mapel_ids)],
              ['Alamat', detailRow.alamat || '-'],
              ['Terakhir Diperbarui', detailRow.diperbarui_pada || '-'],
            ].map(([label, val]) => (
              <div key={label} className="border-b border-slate-100 pb-2.5">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{val}</dd>
              </div>
            ))}
          </dl>
        )}
      </Modal>
    </div>
  );
};
