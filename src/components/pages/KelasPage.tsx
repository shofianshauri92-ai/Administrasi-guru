import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ActiveStatus, JenjangSekolah, Kelas } from '../../types';
import { buildDeleteClassesPayload } from '../../lib/classActions';
import { generateNextId, nowTimestampID } from '../../lib/utils';
import { Modal } from '../ui/Modal';

interface KelasFormState {
  nama_kelas: string;
  tingkat: 'X' | 'XI' | 'XII';
  jurusan: string;
  jenjang: JenjangSekolah;
  tahun_pelajaran: string;
  kapasitas: string;
  status: ActiveStatus;
}

export const KelasPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    isAdmin,
    allowedClassIds,
    isMutating,
    commitSheets,
    pushToast,
    setActivePage,
  } = useApp();

  const [search, setSearch] = useState('');
  const [filterTahun, setFilterTahun] = useState('');
  const [filterTingkat, setFilterTingkat] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingKelas, setEditingKelas] = useState<Kelas | null>(null);
  const [form, setForm] = useState<KelasFormState>({
    nama_kelas: '',
    tingkat: 'X',
    jurusan: '',
    jenjang: sekolah.jenjang,
    tahun_pelajaran: sekolah.tahun_pelajaran_aktif,
    kapasitas: '36',
    status: 'Aktif',
  });

  const tahunOptions = useMemo(() => {
    const set = new Set<string>([
      ...settings.tahunPelajaranList,
      sekolah.tahun_pelajaran_aktif,
      ...db.KELAS.map((k) => k.tahun_pelajaran).filter(Boolean),
    ]);
    return Array.from(set).sort();
  }, [db.KELAS, sekolah.tahun_pelajaran_aktif, settings.tahunPelajaranList]);

  const guruMap = useMemo(
    () => new Map(db.GURU.map((g) => [g.id_guru, g.nama_lengkap])),
    [db.GURU]
  );

  const waliByKelasMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of db.WALI_KELAS) {
      if (w.status !== 'Aktif') continue;
      if (
        w.tahun_pelajaran === sekolah.tahun_pelajaran_aktif &&
        w.semester === sekolah.semester_aktif
      ) {
        const nama = guruMap.get(w.id_guru);
        if (nama) map.set(w.id_kelas, nama);
      }
    }
    return map;
  }, [db.WALI_KELAS, guruMap, sekolah.semester_aktif, sekolah.tahun_pelajaran_aktif]);

  const studentCountsMap = useMemo(() => {
    const map = new Map<string, { active: number; laki: number; perempuan: number }>();
    for (const s of db.SISWA) {
      if (!s.id_kelas || s.status !== 'Aktif') continue;
      const cur = map.get(s.id_kelas) || { active: 0, laki: 0, perempuan: 0 };
      cur.active++;
      if (s.jenis_kelamin === 'L') cur.laki++;
      else if (s.jenis_kelamin === 'P') cur.perempuan++;
      map.set(s.id_kelas, cur);
    }
    return map;
  }, [db.SISWA]);

  const scopedClasses = useMemo(() => {
    return db.KELAS.filter((k) => allowedClassIds === null || allowedClassIds.includes(k.id_kelas));
  }, [allowedClassIds, db.KELAS]);

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedClasses
      .filter((k) => {
        if (filterTahun && k.tahun_pelajaran !== filterTahun) return false;
        if (filterTingkat && k.tingkat !== filterTingkat) return false;
        if (filterStatus && k.status !== filterStatus) return false;
        if (q) {
          const wali = (waliByKelasMap.get(k.id_kelas) || '').toLowerCase();
          const match =
            k.nama_kelas.toLowerCase().includes(q) ||
            k.id_kelas.toLowerCase().includes(q) ||
            k.jurusan.toLowerCase().includes(q) ||
            wali.includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const tpCmp = (b.tahun_pelajaran || '').localeCompare(a.tahun_pelajaran || '');
        if (tpCmp !== 0) return tpCmp;
        return a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true });
      });
  }, [filterStatus, filterTahun, filterTingkat, scopedClasses, search, waliByKelasMap]);

  const summary = useMemo(() => {
    const activeList = scopedClasses.filter((k) => k.status === 'Aktif');
    let totalSiswa = 0;
    activeList.forEach((k) => {
      totalSiswa += studentCountsMap.get(k.id_kelas)?.active || 0;
    });
    const avg = activeList.length > 0 ? Math.round(totalSiswa / activeList.length) : 0;
    return {
      total: scopedClasses.length,
      aktif: activeList.length,
      nonaktif: scopedClasses.length - activeList.length,
      totalSiswa,
      avg,
    };
  }, [scopedClasses, studentCountsMap]);

  const visibleSelectedIds = useMemo(() => {
    const visibleSet = new Set(filteredClasses.map((k) => k.id_kelas));
    return selectedIds.filter((id) => visibleSet.has(id));
  }, [filteredClasses, selectedIds]);

  const allVisibleSelected =
    filteredClasses.length > 0 && visibleSelectedIds.length === filteredClasses.length;

  const openAddModal = () => {
    setEditingKelas(null);
    setForm({
      nama_kelas: '',
      tingkat: (filterTingkat as 'X' | 'XI' | 'XII') || 'X',
      jurusan: '',
      jenjang: sekolah.jenjang,
      tahun_pelajaran: filterTahun || sekolah.tahun_pelajaran_aktif,
      kapasitas: '36',
      status: 'Aktif',
    });
    setModalOpen(true);
  };

  const openEditModal = (row: Kelas) => {
    setEditingKelas(row);
    setForm({
      nama_kelas: row.nama_kelas,
      tingkat: row.tingkat,
      jurusan: row.jurusan,
      jenjang: row.jenjang,
      tahun_pelajaran: row.tahun_pelajaran || sekolah.tahun_pelajaran_aktif,
      kapasitas: row.kapasitas || '36',
      status: row.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const rawInput = form.nama_kelas.trim();
    if (!rawInput) {
      pushToast('error', 'Nama kelas wajib diisi.');
      return;
    }

    const kapasitasClean = String(Math.max(1, Math.min(100, Number(form.kapasitas) || 36)));
    const jurusanClean = form.jurusan.trim();
    const tahunClean = form.tahun_pelajaran || sekolah.tahun_pelajaran_aktif;
    const now = nowTimestampID();

    if (editingKelas) {
      const duplicate = db.KELAS.some(
        (k) =>
          k.id_kelas !== editingKelas.id_kelas &&
          k.nama_kelas.trim().toLowerCase() === rawInput.toLowerCase() &&
          k.tahun_pelajaran === tahunClean
      );
      if (duplicate) {
        pushToast('error', `Kelas "${rawInput}" sudah terdaftar pada tahun pelajaran ${tahunClean}.`);
        return;
      }

      const updated: Kelas = {
        ...editingKelas,
        nama_kelas: rawInput,
        tingkat: form.tingkat,
        jurusan: jurusanClean,
        jenjang: form.jenjang,
        tahun_pelajaran: tahunClean,
        kapasitas: kapasitasClean,
        status: form.status,
        diperbarui_pada: now,
      };
      const ok = await commitSheets(
        { KELAS: db.KELAS.map((k) => (k.id_kelas === editingKelas.id_kelas ? updated : k)) },
        {
          aktivitas: `Mengubah data kelas ${rawInput}`,
          modul: 'Kelas',
          jenis: 'Ubah',
          detail: `${updated.jenjang} Tingkat ${updated.tingkat} · TA ${tahunClean}`,
        },
        {
          title: 'Simpan Perubahan Kelas',
          message: `Perbarui data rombongan belajar "${rawInput}" (${tahunClean})?`,
          confirmLabel: 'Simpan Perubahan',
        }
      );
      if (ok) {
        setModalOpen(false);
        pushToast('success', `Kelas ${rawInput} berhasil diperbarui.`);
      }
      return;
    }

    // Create single or batch (comma/newline separated)
    const requestedNames = Array.from(
      new Set(
        rawInput
          .split(/[,\n]+/)
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
    if (requestedNames.length === 0) {
      pushToast('error', 'Masukkan minimal satu nama kelas.');
      return;
    }

    const existingKeys = new Set(
      db.KELAS.filter((k) => k.tahun_pelajaran === tahunClean).map((k) =>
        k.nama_kelas.trim().toLowerCase()
      )
    );
    const duplicates = requestedNames.filter((name) => existingKeys.has(name.toLowerCase()));
    const freshNames = requestedNames.filter((name) => !existingKeys.has(name.toLowerCase()));

    if (freshNames.length === 0) {
      pushToast(
        'error',
        `Semua kelas (${duplicates.join(', ')}) sudah terdaftar pada TA ${tahunClean}.`
      );
      return;
    }

    const existingIds = db.KELAS.map((k) => k.id_kelas);
    const newRecords: Kelas[] = freshNames.map((nama) => {
      const nextId = generateNextId('KLS', existingIds);
      existingIds.push(nextId);
      return {
        id_kelas: nextId,
        nama_kelas: nama,
        tingkat: form.tingkat,
        jurusan: jurusanClean,
        jenjang: form.jenjang,
        tahun_pelajaran: tahunClean,
        kapasitas: kapasitasClean,
        status: form.status,
        dibuat_pada: now,
        diperbarui_pada: now,
      };
    });

    const isBatch = newRecords.length > 1;
    const ok = await commitSheets(
      { KELAS: [...db.KELAS, ...newRecords] },
      {
        aktivitas: isBatch
          ? `Menambah ${newRecords.length} rombongan belajar (${freshNames.join(', ')})`
          : `Menambah rombongan belajar ${freshNames[0]}`,
        modul: 'Kelas',
        jenis: 'Tambah',
        detail: `${form.jenjang} Tingkat ${form.tingkat} · TA ${tahunClean}`,
      },
      {
        title: isBatch ? `Tambah ${newRecords.length} Kelas Baru` : 'Tambah Kelas Baru',
        message: isBatch
          ? `Simpan ${newRecords.length} rombongan belajar (${freshNames.join(', ')}) untuk tahun pelajaran ${tahunClean}?`
          : `Simpan rombongan belajar "${freshNames[0]}" untuk tahun pelajaran ${tahunClean}?`,
        details:
          duplicates.length > 0
            ? [`Dilewati karena sudah ada: ${duplicates.join(', ')}.`]
            : undefined,
        confirmLabel: isBatch ? `Simpan ${newRecords.length} Kelas` : 'Simpan Kelas',
      }
    );

    if (ok) {
      setModalOpen(false);
      pushToast(
        'success',
        isBatch
          ? `${newRecords.length} kelas berhasil ditambahkan.`
          : `Kelas ${freshNames[0]} berhasil ditambahkan.`
      );
    }
  };

  const handleDelete = async (targets: Kelas[]) => {
    if (!isAdmin || targets.length === 0) return;
    const { updates, affectedStudents, confirmOptions } = buildDeleteClassesPayload(db, targets);
    const names = targets.map((k) => k.nama_kelas).join(', ');
    const ok = await commitSheets(
      updates,
      {
        aktivitas:
          targets.length === 1
            ? `Menghapus kelas ${targets[0].nama_kelas}`
            : `Menghapus ${targets.length} kelas (${names})`,
        modul: 'Kelas',
        jenis: 'Hapus',
        detail:
          affectedStudents > 0
            ? `${affectedStudents} siswa dilepaskan dari kelas`
            : targets.map((k) => k.id_kelas).join(', '),
      },
      confirmOptions
    );
    if (ok) {
      const removed = new Set(targets.map((k) => k.id_kelas));
      setSelectedIds((prev) => prev.filter((id) => !removed.has(id)));
      pushToast(
        'success',
        targets.length === 1
          ? `Kelas ${targets[0].nama_kelas} berhasil dihapus.`
          : `${targets.length} kelas berhasil dihapus.`
      );
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredClasses.map((k) => k.id_kelas));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...filteredClasses.map((k) => k.id_kelas)])));
    }
  };

  const selectedTargets = useMemo(() => {
    const set = new Set(visibleSelectedIds);
    return filteredClasses.filter((k) => set.has(k.id_kelas));
  }, [filteredClasses, visibleSelectedIds]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Data Kelas / Rombel</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Tambah, ubah, dan hapus rombongan belajar SMA, SMK, maupun MA per tahun pelajaran.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && visibleSelectedIds.length > 0 && (
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void handleDelete(selectedTargets)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              <span>Hapus Terpilih ({visibleSelectedIds.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePage('siswa_kelas')}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0F2744] transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <span>Atur Siswa per Kelas</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#16355B] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Kelas</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="border-r border-slate-200 p-4 sm:p-5 lg:border-r-0">
          <p className="text-xs font-medium text-slate-500">Total Kelas</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#0F2744]">
            {summary.total}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {summary.aktif} aktif · {summary.nonaktif} nonaktif
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Rombel Aktif</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#2563EB]">
            {summary.aktif}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {sekolah.jenjang} {sekolah.status_sekolah}
          </p>
        </div>
        <div className="border-r border-slate-200 p-4 sm:p-5 lg:border-r-0">
          <p className="text-xs font-medium text-slate-500">Siswa Terdaftar</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#0F2744]">
            {summary.totalSiswa}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">pada rombel aktif</p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Rata-rata per Kelas</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#0F2744]">
            {summary.avg}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">siswa aktif</p>
        </div>
      </section>

      {!isAdmin && (
        <p className="text-xs text-slate-500">
          Anda sedang melihat daftar kelas yang terhubung dengan penugasan Anda. Penambahan,
          perubahan, dan penghapusan kelas hanya dapat dilakukan oleh Administrator.
        </p>
      )}

      {/* Filter Bar */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kelas, jurusan, wali kelas..."
            className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm focus:border-[#2563EB] focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter tahun pelajaran"
          value={filterTahun}
          onChange={(e) => setFilterTahun(e.target.value)}
          className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
        >
          <option value="">Semua Tahun Pelajaran</option>
          {tahunOptions.map((tp) => (
            <option key={tp} value={tp}>
              TA {tp}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter tingkat kelas"
          value={filterTingkat}
          onChange={(e) => setFilterTingkat(e.target.value)}
          className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">Semua Tingkat</option>
          <option value="X">Tingkat X</option>
          <option value="XI">Tingkat XI</option>
          <option value="XII">Tingkat XII</option>
        </select>
        <select
          aria-label="Filter status kelas"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">Semua Status</option>
          <option value="Aktif">Aktif</option>
          <option value="Nonaktif">Nonaktif</option>
        </select>
      </div>

      {/* Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filteredClasses.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <Layers className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#0F2744]">
              {scopedClasses.length === 0
                ? 'Belum ada data kelas atau rombel'
                : 'Tidak ada kelas yang sesuai filter'}
            </p>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              {scopedClasses.length === 0
                ? 'Tambahkan rombongan belajar pertama Anda (bisa satu per satu atau sekaligus dipisahkan koma, misalnya X-1, X-2, X-3).'
                : 'Ubah kata kunci pencarian atau pilihan filter tahun pelajaran, tingkat, dan status.'}
            </p>
            {isAdmin && scopedClasses.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Kelas Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  {isAdmin && (
                    <th className="w-11 px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua kelas"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-slate-300 text-[#0F2744]"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Nama Kelas</th>
                  <th className="px-4 py-3">Jenjang / Tingkat</th>
                  <th className="px-4 py-3">Jurusan</th>
                  <th className="px-4 py-3">Tahun Pelajaran</th>
                  <th className="px-4 py-3">Wali Kelas</th>
                  <th className="px-4 py-3 text-right">Siswa</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredClasses.map((row) => {
                  const counts = studentCountsMap.get(row.id_kelas) || {
                    active: 0,
                    laki: 0,
                    perempuan: 0,
                  };
                  const wali = waliByKelasMap.get(row.id_kelas);
                  const checked = selectedIds.includes(row.id_kelas);
                  return (
                    <tr
                      key={row.id_kelas}
                      className={checked ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'}
                    >
                      {isAdmin && (
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Pilih kelas ${row.nama_kelas}`}
                            checked={checked}
                            onChange={() => toggleSelectOne(row.id_kelas)}
                            className="h-4 w-4 rounded border-slate-300 text-[#0F2744]"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {row.id_kelas}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F2744] whitespace-nowrap">
                        {row.nama_kelas}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {row.jenjang} · Kelas {row.tingkat}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{row.jurusan || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        {row.tahun_pelajaran || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {wali || <span className="text-slate-400">Belum ditetapkan</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-[#0F2744]">{counts.active}</span>
                        <span className="text-slate-400"> / {row.kapasitas || '-'}</span>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span
                          className={
                            row.status === 'Aktif'
                              ? 'font-semibold text-emerald-700'
                              : 'font-medium text-slate-400'
                          }
                        >
                          {row.status}
                        </span>
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-[#2563EB] hover:bg-blue-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Ubah</span>
                          </button>
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => void handleDelete([row])}
                            className="ml-1 inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Class Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingKelas ? 'Ubah Kelas / Rombel' : 'Tambah Kelas / Rombel'}
        subtitle={
          editingKelas
            ? `Kode ${editingKelas.id_kelas}`
            : 'Isi satu nama kelas atau pisahkan dengan koma untuk membuat beberapa kelas sekaligus.'
        }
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
              form="kelas-crud-form"
              disabled={isMutating}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{editingKelas ? 'Simpan Perubahan' : 'Simpan Kelas'}</span>
            </button>
          </>
        }
      >
        <form id="kelas-crud-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nama Kelas / Rombel <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={form.nama_kelas}
              onChange={(e) => setForm({ ...form, nama_kelas: e.target.value })}
              placeholder={editingKelas ? 'Contoh: X-1, XI IPA 2' : 'Contoh: X-1 atau X-1, X-2, X-3'}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#2563EB] focus:outline-none"
            />
            {!editingKelas && (
              <p className="mt-1 text-[11px] text-slate-500">
                Tips: ketik beberapa nama dipisah koma (mis. <span className="font-mono">X-1, X-2, X-3</span>) untuk menyimpan sekaligus.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tahun Pelajaran</label>
              <select
                value={form.tahun_pelajaran}
                onChange={(e) => setForm({ ...form, tahun_pelajaran: e.target.value })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
              >
                {tahunOptions.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as ActiveStatus })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="Aktif">Aktif</option>
                <option value="Nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Jenjang</label>
              <select
                value={form.jenjang}
                onChange={(e) => setForm({ ...form, jenjang: e.target.value as JenjangSekolah })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="SMA">SMA</option>
                <option value="SMK">SMK</option>
                <option value="MA">MA</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Tingkat</label>
              <select
                value={form.tingkat}
                onChange={(e) =>
                  setForm({ ...form, tingkat: e.target.value as 'X' | 'XI' | 'XII' })
                }
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="X">X</option>
                <option value="XI">XI</option>
                <option value="XII">XII</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Kapasitas</label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.kapasitas}
                onChange={(e) => setForm({ ...form, kapasitas: e.target.value })}
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Jurusan / Program Keahlian (opsional)
            </label>
            <input
              type="text"
              value={form.jurusan}
              onChange={(e) => setForm({ ...form, jurusan: e.target.value })}
              placeholder="Contoh: MIPA, IPS, TKJ, AKL, Keagamaan"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
