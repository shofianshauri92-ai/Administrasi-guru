import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Loader2, Pencil, Plus, Printer, Trash2, UserMinus, UserPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { JenjangSekolah, Kelas, Siswa, SiswaKelas } from '../../types';
import { buildDeleteClassesPayload } from '../../lib/classActions';
import { exportReportToPDF } from '../../lib/exportUtils';
import {
  formatDateID,
  generateNextId,
  generateUniqueId,
  nowTimestampID,
  todayISO,
} from '../../lib/utils';
import { Modal } from '../ui/Modal';

export const SiswaKelasPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    logoBlobUrl,
    currentUserRecord,
    isAdmin,
    allowedClassIds,
    isMutating,
    commitSheets,
    pushToast,
  } = useApp();

  const [tahun, setTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [tingkat, setTingkat] = useState<string>('');
  const [jurusan, setJurusan] = useState<string>('');
  const [selectedKelasId, setSelectedKelasId] = useState<string>('');

  // Quick Add Student to Class modal
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [studentSearch, setStudentSearch] = useState('');

  // Transfer modal
  const [transferTarget, setTransferTarget] = useState<Siswa | null>(null);
  const [destKelasId, setDestKelasId] = useState('');
  const [transferNote, setTransferNote] = useState('');

  // Quick Add / Edit Class modal (Admin)
  const [addClassOpen, setAddClassOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<Kelas | null>(null);
  const [newClass, setNewClass] = useState<{
    nama_kelas: string;
    tingkat: 'X' | 'XI' | 'XII';
    jurusan: string;
    jenjang: JenjangSekolah;
    kapasitas: string;
  }>({
    nama_kelas: '',
    tingkat: 'X',
    jurusan: '',
    jenjang: sekolah.jenjang,
    kapasitas: '36',
  });

  const jurusanOptions = useMemo(() => {
    const set = new Set<string>();
    db.KELAS.forEach((k) => {
      if (k.jurusan.trim()) set.add(k.jurusan.trim());
    });
    return Array.from(set).sort();
  }, [db.KELAS]);

  const filteredClasses = useMemo(() => {
    return db.KELAS.filter((k) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(k.id_kelas)) return false;
      if (tahun && k.tahun_pelajaran && k.tahun_pelajaran !== tahun) return false;
      if (tingkat && k.tingkat !== tingkat) return false;
      if (jurusan && k.jurusan !== jurusan) return false;
      return k.status === 'Aktif';
    }).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true }));
  }, [allowedClassIds, db.KELAS, jurusan, tahun, tingkat]);

  const activeKelas = useMemo(
    () =>
      filteredClasses.find((k) => k.id_kelas === selectedKelasId) || filteredClasses[0] || null,
    [filteredClasses, selectedKelasId]
  );

  const roster = useMemo(() => {
    if (!activeKelas) return [];
    return db.SISWA.filter((s) => s.id_kelas === activeKelas.id_kelas && s.status === 'Aktif').sort(
      (a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')
    );
  }, [activeKelas, db.SISWA]);

  const waliKelasName = useMemo(() => {
    if (!activeKelas) return null;
    const assign = db.WALI_KELAS.find(
      (w) =>
        w.id_kelas === activeKelas.id_kelas &&
        w.tahun_pelajaran === tahun &&
        w.semester === sekolah.semester_aktif &&
        w.status === 'Aktif'
    );
    if (!assign) return null;
    const guru = db.GURU.find((g) => g.id_guru === assign.id_guru);
    return guru || null;
  }, [activeKelas, db.GURU, db.WALI_KELAS, sekolah.semester_aktif, tahun]);

  const countL = roster.filter((s) => s.jenis_kelamin === 'L').length;
  const countP = roster.filter((s) => s.jenis_kelamin === 'P').length;

  const candidateStudents = useMemo(() => {
    if (!activeKelas) return [];
    const q = studentSearch.trim().toLowerCase();
    return db.SISWA.filter(
      (s) =>
        s.status === 'Aktif' &&
        s.id_kelas !== activeKelas.id_kelas &&
        (!q ||
          s.nama_lengkap.toLowerCase().includes(q) ||
          s.nis.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q))
    ).sort((a, b) => {
      if (!a.id_kelas && b.id_kelas) return -1;
      if (a.id_kelas && !b.id_kelas) return 1;
      return a.nama_lengkap.localeCompare(b.nama_lengkap, 'id');
    });
  }, [activeKelas, db.SISWA, studentSearch]);

  const kelasMap = useMemo(() => new Map(db.KELAS.map((k) => [k.id_kelas, k])), [db.KELAS]);

  const handleAssignStudents = async () => {
    if (!activeKelas || selectedStudentIds.length === 0) return;
    const now = nowTimestampID();
    const today = todayISO();
    const picked = new Set(selectedStudentIds);

    const nextSiswa = db.SISWA.map((s) =>
      picked.has(s.id_siswa) ? { ...s, id_kelas: activeKelas.id_kelas, diperbarui_pada: now } : s
    );
    const nextHistory: SiswaKelas[] = db.SISWA_KELAS.map((sk) =>
      picked.has(sk.id_siswa) && sk.status === 'Aktif'
        ? { ...sk, status: 'Pindah', tanggal_keluar: today, diperbarui_pada: now }
        : sk
    );
    selectedStudentIds.forEach((idSiswa) => {
      nextHistory.push({
        id_siswa_kelas: generateUniqueId('SKL'),
        id_siswa: idSiswa,
        id_kelas: activeKelas.id_kelas,
        tahun_pelajaran: tahun,
        status: 'Aktif',
        tanggal_masuk: today,
        tanggal_keluar: '',
        catatan: `Dimasukkan ke kelas ${activeKelas.nama_kelas}`,
        dibuat_pada: now,
        diperbarui_pada: now,
      });
    });

    const ok = await commitSheets(
      { SISWA: nextSiswa, SISWA_KELAS: nextHistory },
      {
        aktivitas: `Menambahkan ${selectedStudentIds.length} siswa ke ${activeKelas.nama_kelas}`,
        modul: 'Siswa Per Kelas',
        jenis: 'Ubah',
        detail: `TA ${tahun}`,
      },
      {
        title: 'Masukkan Siswa ke Kelas',
        message: `${selectedStudentIds.length} siswa terpilih akan ditempatkan pada rombongan belajar ${activeKelas.nama_kelas}.`,
        confirmLabel: 'Tambahkan',
      }
    );
    if (ok) {
      setSelectedStudentIds([]);
      setAddStudentOpen(false);
      pushToast('success', `${selectedStudentIds.length} siswa berhasil ditempatkan di ${activeKelas.nama_kelas}.`);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferTarget || !destKelasId || !activeKelas) return;
    const dest = kelasMap.get(destKelasId);
    if (!dest) return;
    const now = nowTimestampID();
    const today = todayISO();

    const nextSiswa = db.SISWA.map((s) =>
      s.id_siswa === transferTarget.id_siswa
        ? { ...s, id_kelas: destKelasId, diperbarui_pada: now }
        : s
    );
    const nextHistory: SiswaKelas[] = [
      ...db.SISWA_KELAS.map((sk) =>
        sk.id_siswa === transferTarget.id_siswa && sk.status === 'Aktif'
          ? {
              ...sk,
              status: 'Pindah' as const,
              tanggal_keluar: today,
              catatan: transferNote.trim() || `Pindah ke ${dest.nama_kelas}`,
              diperbarui_pada: now,
            }
          : sk
      ),
      {
        id_siswa_kelas: generateUniqueId('SKL'),
        id_siswa: transferTarget.id_siswa,
        id_kelas: destKelasId,
        tahun_pelajaran: tahun,
        status: 'Aktif',
        tanggal_masuk: today,
        tanggal_keluar: '',
        catatan: transferNote.trim() || `Pindah dari ${activeKelas.nama_kelas}`,
        dibuat_pada: now,
        diperbarui_pada: now,
      },
    ];

    const ok = await commitSheets(
      { SISWA: nextSiswa, SISWA_KELAS: nextHistory },
      {
        aktivitas: `Memindahkan ${transferTarget.nama_lengkap} dari ${activeKelas.nama_kelas} ke ${dest.nama_kelas}`,
        modul: 'Siswa Per Kelas',
        jenis: 'Ubah',
        detail: transferNote.trim(),
      },
      {
        title: 'Pindahkan Siswa',
        message: `Pindahkan "${transferTarget.nama_lengkap}" dari kelas ${activeKelas.nama_kelas} ke ${dest.nama_kelas}?`,
        confirmLabel: 'Pindahkan',
      }
    );
    if (ok) {
      setTransferTarget(null);
      setDestKelasId('');
      setTransferNote('');
      pushToast('success', `${transferTarget.nama_lengkap} dipindahkan ke ${dest.nama_kelas}.`);
    }
  };

  const handleRemoveFromClass = async (student: Siswa) => {
    if (!activeKelas) return;
    const now = nowTimestampID();
    const today = todayISO();
    const nextSiswa = db.SISWA.map((s) =>
      s.id_siswa === student.id_siswa ? { ...s, id_kelas: '', diperbarui_pada: now } : s
    );
    const nextHistory: SiswaKelas[] = db.SISWA_KELAS.map((sk) =>
      sk.id_siswa === student.id_siswa && sk.status === 'Aktif'
        ? {
            ...sk,
            status: 'Keluar',
            tanggal_keluar: today,
            catatan: `Dikeluarkan dari rombel ${activeKelas.nama_kelas}`,
            diperbarui_pada: now,
          }
        : sk
    );
    const ok = await commitSheets(
      { SISWA: nextSiswa, SISWA_KELAS: nextHistory },
      {
        aktivitas: `Mengeluarkan ${student.nama_lengkap} dari kelas ${activeKelas.nama_kelas}`,
        modul: 'Siswa Per Kelas',
        jenis: 'Ubah',
        detail: 'Data induk siswa tetap tersimpan',
      },
      {
        title: 'Keluarkan dari Kelas Aktif',
        message: `Keluarkan "${student.nama_lengkap}" dari rombongan belajar ${activeKelas.nama_kelas}? Data induk siswa tidak dihapus dan dapat ditempatkan kembali kapan saja.`,
        confirmLabel: 'Keluarkan',
        variant: 'danger',
      }
    );
    if (ok) pushToast('success', `${student.nama_lengkap} dikeluarkan dari kelas aktif.`);
  };

  const openCreateClassModal = () => {
    setEditingClass(null);
    setNewClass({
      nama_kelas: '',
      tingkat: (tingkat as 'X' | 'XI' | 'XII') || 'X',
      jurusan: jurusan || '',
      jenjang: sekolah.jenjang,
      kapasitas: '36',
    });
    setAddClassOpen(true);
  };

  const openEditClassModal = (target: Kelas) => {
    setEditingClass(target);
    setNewClass({
      nama_kelas: target.nama_kelas,
      tingkat: target.tingkat,
      jurusan: target.jurusan,
      jenjang: target.jenjang,
      kapasitas: target.kapasitas || '36',
    });
    setAddClassOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const rawName = newClass.nama_kelas.trim();
    if (!rawName) return;
    const now = nowTimestampID();
    const kapasitasClean = String(Math.max(1, Math.min(100, Number(newClass.kapasitas) || 36)));

    if (editingClass) {
      if (
        db.KELAS.some(
          (k) =>
            k.id_kelas !== editingClass.id_kelas &&
            k.nama_kelas.trim().toLowerCase() === rawName.toLowerCase() &&
            k.tahun_pelajaran === (editingClass.tahun_pelajaran || tahun)
        )
      ) {
        pushToast('error', `Kelas ${rawName} sudah ada pada tahun pelajaran tersebut.`);
        return;
      }
      const updated: Kelas = {
        ...editingClass,
        nama_kelas: rawName,
        tingkat: newClass.tingkat,
        jurusan: newClass.jurusan.trim(),
        jenjang: newClass.jenjang,
        kapasitas: kapasitasClean,
        diperbarui_pada: now,
      };
      const ok = await commitSheets(
        { KELAS: db.KELAS.map((k) => (k.id_kelas === editingClass.id_kelas ? updated : k)) },
        {
          aktivitas: `Mengubah rombongan belajar ${rawName}`,
          modul: 'Kelas',
          jenis: 'Ubah',
          detail: `${updated.jenjang} Tingkat ${updated.tingkat} · TA ${updated.tahun_pelajaran}`,
        },
        {
          title: 'Simpan Perubahan Rombel',
          message: `Perbarui data kelas "${rawName}"?`,
          confirmLabel: 'Simpan Perubahan',
        }
      );
      if (ok) {
        setAddClassOpen(false);
        setEditingClass(null);
        pushToast('success', `Kelas ${rawName} berhasil diperbarui.`);
      }
      return;
    }

    const requested = Array.from(
      new Set(
        rawName
          .split(/[,\n]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    const existingSet = new Set(
      db.KELAS.filter((k) => k.tahun_pelajaran === tahun).map((k) =>
        k.nama_kelas.trim().toLowerCase()
      )
    );
    const duplicates = requested.filter((name) => existingSet.has(name.toLowerCase()));
    const freshNames = requested.filter((name) => !existingSet.has(name.toLowerCase()));

    if (freshNames.length === 0) {
      pushToast('error', `Kelas ${duplicates.join(', ')} sudah ada pada tahun pelajaran ${tahun}.`);
      return;
    }

    const ids = db.KELAS.map((k) => k.id_kelas);
    const createdList: Kelas[] = freshNames.map((nama) => {
      const id = generateNextId('KLS', ids);
      ids.push(id);
      return {
        id_kelas: id,
        nama_kelas: nama,
        tingkat: newClass.tingkat,
        jurusan: newClass.jurusan.trim(),
        jenjang: newClass.jenjang,
        tahun_pelajaran: tahun,
        kapasitas: kapasitasClean,
        status: 'Aktif',
        dibuat_pada: now,
        diperbarui_pada: now,
      };
    });
    const isBatch = createdList.length > 1;
    const ok = await commitSheets(
      { KELAS: [...db.KELAS, ...createdList] },
      {
        aktivitas: isBatch
          ? `Menambah ${createdList.length} rombongan belajar (${freshNames.join(', ')})`
          : `Menambah rombongan belajar ${freshNames[0]}`,
        modul: 'Kelas',
        jenis: 'Tambah',
        detail: `${newClass.jenjang} Tingkat ${newClass.tingkat} · TA ${tahun}`,
      },
      {
        title: isBatch ? `Tambah ${createdList.length} Rombongan Belajar` : 'Tambah Rombongan Belajar',
        message: isBatch
          ? `Simpan ${createdList.length} kelas baru (${freshNames.join(', ')}) untuk tahun pelajaran ${tahun}?`
          : `Simpan kelas baru "${freshNames[0]}" untuk tahun pelajaran ${tahun}?`,
        details:
          duplicates.length > 0 ? [`Dilewati karena sudah ada: ${duplicates.join(', ')}.`] : undefined,
        confirmLabel: 'Simpan Kelas',
      }
    );
    if (ok) {
      setAddClassOpen(false);
      setSelectedKelasId(createdList[0].id_kelas);
      setNewClass({ ...newClass, nama_kelas: '' });
      pushToast(
        'success',
        isBatch
          ? `${createdList.length} kelas berhasil ditambahkan.`
          : `Kelas ${freshNames[0]} berhasil ditambahkan.`
      );
    }
  };

  const handleDeleteActiveClass = async () => {
    if (!isAdmin || !activeKelas) return;
    const target = activeKelas;
    const { updates, affectedStudents, confirmOptions } = buildDeleteClassesPayload(db, [target]);
    const ok = await commitSheets(
      updates,
      {
        aktivitas: `Menghapus rombongan belajar ${target.nama_kelas}`,
        modul: 'Kelas',
        jenis: 'Hapus',
        detail:
          affectedStudents > 0
            ? `${affectedStudents} siswa dilepaskan dari kelas`
            : target.id_kelas,
      },
      confirmOptions
    );
    if (ok) {
      setSelectedKelasId('');
      pushToast('success', `Kelas ${target.nama_kelas} berhasil dihapus.`);
    }
  };

  const handlePrintRoster = async () => {
    if (!activeKelas) return;
    try {
      const res = await exportReportToPDF({
        filename: `Daftar_Siswa_${activeKelas.nama_kelas.replace(/\s+/g, '_')}.pdf`,
        title: `Daftar Siswa Kelas ${activeKelas.nama_kelas}`,
        subtitle: `${activeKelas.jenjang} Tingkat ${activeKelas.tingkat}${
          activeKelas.jurusan ? ` · ${activeKelas.jurusan}` : ''
        } · Tahun Pelajaran ${tahun}`,
        orientation: 'portrait',
        sekolah,
        logoSrc: logoBlobUrl,
        reportConfig: settings.report,
        headers: ['No', 'NIS', 'NISN', 'Nama Lengkap', 'JK', 'Tempat, Tgl Lahir', 'No HP Ortu'],
        rows: roster.map((s, i) => [
          i + 1,
          s.nis || '-',
          s.nisn || '-',
          s.nama_lengkap,
          s.jenis_kelamin,
          `${s.tempat_lahir || '-'}, ${formatDateID(s.tanggal_lahir)}`,
          s.no_hp_ortu || '-',
        ]),
        numericColumns: [0],
        summaryLines: [`Total Siswa: ${roster.length}  (Laki-laki: ${countL}, Perempuan: ${countP})`],
        rightSignerTitle: `Wali Kelas ${activeKelas.nama_kelas}`,
        rightSignerName: waliKelasName?.nama_lengkap,
        rightSignerNip: waliKelasName?.nip,
        printedBy: currentUserRecord?.nama_lengkap,
      });
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal membuat dokumen PDF daftar siswa kelas.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Dokumen PDF tersimpan di: ${res.location}`
          : 'Dokumen PDF daftar siswa kelas mulai diunduh.'
      );
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat dokumen PDF daftar siswa kelas.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Data Siswa Per Kelas</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Kelola rombongan belajar SMA, SMK, maupun MA beserta riwayat perpindahan siswa.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={openCreateClassModal}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#0F2744] bg-white px-4 text-sm font-semibold text-[#0F2744] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Rombel</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600">Tahun Pelajaran</label>
          <select
            value={tahun}
            onChange={(e) => {
              setTahun(e.target.value);
              setSelectedKelasId('');
            }}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
          >
            {Array.from(new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])).map(
              (tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              )
            )}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600">Tingkat</label>
          <select
            value={tingkat}
            onChange={(e) => {
              setTingkat(e.target.value);
              setSelectedKelasId('');
            }}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">Semua Tingkat</option>
            <option value="X">Kelas X</option>
            <option value="XI">Kelas XI</option>
            <option value="XII">Kelas XII</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600">
            Jurusan / Program Keahlian
          </label>
          <select
            value={jurusan}
            onChange={(e) => {
              setJurusan(e.target.value);
              setSelectedKelasId('');
            }}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">Semua Jurusan</option>
            {jurusanOptions.map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600">Rombongan Belajar</label>
          <select
            value={activeKelas?.id_kelas || ''}
            onChange={(e) => setSelectedKelasId(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F2744]"
          >
            {filteredClasses.length === 0 ? (
              <option value="">Belum ada kelas</option>
            ) : (
              filteredClasses.map((k) => (
                <option key={k.id_kelas} value={k.id_kelas}>
                  {k.nama_kelas}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {!activeKelas ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <p className="text-sm font-semibold text-[#0F2744]">
            Tidak ada rombongan belajar untuk filter ini
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ubah pilihan tahun pelajaran/tingkat atau tambahkan rombongan belajar baru.
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateClassModal}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B]"
            >
              <Plus className="h-4 w-4" />
              <span>Tambah Rombel</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[#0F2744]">
                Kelas {activeKelas.nama_kelas}
                {activeKelas.jurusan ? ` — ${activeKelas.jurusan}` : ''}
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                {activeKelas.jenjang} Tingkat {activeKelas.tingkat} · Wali Kelas:{' '}
                <span className="font-medium text-slate-900">
                  {waliKelasName?.nama_lengkap || 'Belum ditetapkan'}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditClassModal(activeKelas)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Ubah Rombel</span>
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void handleDeleteActiveClass()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus Rombel</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void handlePrintRoster()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Cetak Daftar</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedStudentIds([]);
                  setStudentSearch('');
                  setAddStudentOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0F2744] px-3.5 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Tambah Siswa ke Kelas</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50 text-center">
            <div className="py-3">
              <p className="text-xs text-slate-500">Laki-laki</p>
              <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-[#0F2744]">
                {countL}
              </p>
            </div>
            <div className="py-3">
              <p className="text-xs text-slate-500">Perempuan</p>
              <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-[#0F2744]">
                {countP}
              </p>
            </div>
            <div className="py-3">
              <p className="text-xs text-slate-500">Total / Kapasitas</p>
              <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-[#0F2744]">
                {roster.length}
                <span className="text-sm font-normal text-slate-400">
                  {' '}
                  / {activeKelas.kapasitas || '-'}
                </span>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="w-12 px-4 py-3 text-right">No</th>
                  <th className="px-4 py-3">NIS</th>
                  <th className="px-4 py-3">NISN</th>
                  <th className="px-4 py-3">Nama Lengkap</th>
                  <th className="px-4 py-3 text-center">JK</th>
                  <th className="px-4 py-3">No HP Ortu</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roster.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-xs text-slate-500">
                      Belum ada siswa aktif di kelas {activeKelas.nama_kelas}. Klik &ldquo;Tambah
                      Siswa ke Kelas&rdquo; untuk memasukkan peserta didik.
                    </td>
                  </tr>
                ) : (
                  roster.map((s, idx) => (
                    <tr key={s.id_siswa} className="hover:bg-slate-50/80">
                      <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{s.nis || '-'}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                        {s.nisn || '-'}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-[#0F2744]">{s.nama_lengkap}</td>
                      <td className="px-4 py-2.5 text-center">{s.jenis_kelamin}</td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                        {s.no_hp_ortu || '-'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setTransferTarget(s);
                            setDestKelasId('');
                            setTransferNote('');
                          }}
                          title="Pindahkan ke kelas lain"
                          className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-[#2563EB] hover:bg-blue-50"
                        >
                          <ArrowRightLeft className="h-3.5 w-3.5" />
                          <span>Pindah</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveFromClass(s)}
                          title="Keluarkan dari kelas aktif"
                          className="ml-1 inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-red-600 hover:bg-red-50"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          <span>Keluarkan</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Student to Class Modal */}
      <Modal
        open={addStudentOpen}
        onClose={() => setAddStudentOpen(false)}
        title={`Tambah Siswa ke ${activeKelas?.nama_kelas || ''}`}
        subtitle="Siswa yang belum memiliki kelas ditampilkan paling atas."
        size="lg"
        footer={
          <>
            <span className="mr-auto text-xs font-mono tabular-nums text-slate-600">
              {selectedStudentIds.length} dipilih
            </span>
            <button
              type="button"
              onClick={() => setAddStudentOpen(false)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={isMutating || selectedStudentIds.length === 0}
              onClick={() => void handleAssignStudents()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {isMutating && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Masukkan ke Kelas</span>
            </button>
          </>
        }
      >
        <input
          type="text"
          value={studentSearch}
          onChange={(e) => setStudentSearch(e.target.value)}
          placeholder="Cari nama, NIS, atau NISN siswa..."
          className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#2563EB] focus:outline-none"
        />
        <div className="mt-3 max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {candidateStudents.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Tidak ada siswa lain yang tersedia untuk dimasukkan.
            </p>
          ) : (
            candidateStudents.map((s) => {
              const checked = selectedStudentIds.includes(s.id_siswa);
              const prevKelas = kelasMap.get(s.id_kelas)?.nama_kelas;
              return (
                <label
                  key={s.id_siswa}
                  className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedStudentIds((prev) =>
                          prev.includes(s.id_siswa)
                            ? prev.filter((id) => id !== s.id_siswa)
                            : [...prev, s.id_siswa]
                        )
                      }
                      className="h-4 w-4 rounded border-slate-300 text-[#0F2744]"
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{s.nama_lengkap}</p>
                      <p className="text-xs font-mono tabular-nums text-slate-500">
                        {s.nis ? `NIS ${s.nis}` : 'Tanpa NIS'} · {s.jenis_kelamin}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                    {prevKelas ? `Saat ini: ${prevKelas}` : 'Belum ada kelas'}
                  </span>
                </label>
              );
            })
          )}
        </div>
      </Modal>

      {/* Transfer Student Modal */}
      <Modal
        open={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        title="Pindahkan Siswa ke Kelas Lain"
        subtitle={
          transferTarget
            ? `${transferTarget.nama_lengkap} · ${
                transferTarget.nis ? `NIS ${transferTarget.nis}` : 'Tanpa NIS'
              }`
            : ''
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setTransferTarget(null)}
              className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              form="transfer-form"
              disabled={isMutating || !destKelasId}
              className="h-10 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              Pindahkan
            </button>
          </>
        }
      >
        <form id="transfer-form" onSubmit={(e) => void handleTransfer(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Kelas Tujuan</label>
            <select
              required
              value={destKelasId}
              onChange={(e) => setDestKelasId(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">— Pilih kelas tujuan —</option>
              {db.KELAS.filter(
                (k) => k.status === 'Aktif' && k.id_kelas !== activeKelas?.id_kelas
              ).map((k) => (
                <option key={k.id_kelas} value={k.id_kelas}>
                  {k.nama_kelas} ({k.tahun_pelajaran})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Catatan / Alasan</label>
            <input
              type="text"
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="Opsional"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
        </form>
      </Modal>

      {/* Quick Create / Edit Class Modal */}
      <Modal
        open={addClassOpen}
        onClose={() => {
          setAddClassOpen(false);
          setEditingClass(null);
        }}
        title={editingClass ? 'Ubah Rombongan Belajar' : 'Tambah Rombongan Belajar'}
        subtitle={
          editingClass
            ? `Tahun Pelajaran ${editingClass.tahun_pelajaran || tahun}`
            : `Tahun Pelajaran ${tahun} · Pisahkan dengan koma untuk menambah beberapa kelas sekaligus`
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setAddClassOpen(false);
                setEditingClass(null);
              }}
              className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              form="quick-class-form"
              disabled={isMutating}
              className="h-10 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50"
            >
              {editingClass ? 'Simpan Perubahan' : 'Simpan Kelas'}
            </button>
          </>
        }
      >
        <form id="quick-class-form" onSubmit={(e) => void handleSaveClass(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nama Kelas <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={newClass.nama_kelas}
              onChange={(e) => setNewClass({ ...newClass, nama_kelas: e.target.value })}
              placeholder={editingClass ? 'Contoh: X-1, XI IPA 2' : 'Contoh: X-1 atau X-1, X-2, X-3'}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Jenjang</label>
              <select
                value={newClass.jenjang}
                onChange={(e) => setNewClass({ ...newClass, jenjang: e.target.value as JenjangSekolah })}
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
                value={newClass.tingkat}
                onChange={(e) => setNewClass({ ...newClass, tingkat: e.target.value as 'X' | 'XI' | 'XII' })}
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
                max={60}
                value={newClass.kapasitas}
                onChange={(e) => setNewClass({ ...newClass, kapasitas: e.target.value })}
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
              value={newClass.jurusan}
              onChange={(e) => setNewClass({ ...newClass, jurusan: e.target.value })}
              placeholder="Contoh: MIPA, IPS, TKJ, AKL, Keagamaan"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
