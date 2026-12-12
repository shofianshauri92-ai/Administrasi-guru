import React, { useEffect, useMemo, useState } from 'react';
import { CheckCheck, Download, Loader2, Printer, Save } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Absensi, AttendanceCode, SemesterType } from '../../types';
import { exportReportToPDF, exportRowsToExcel } from '../../lib/exportUtils';
import {
  ATTENDANCE_LABELS,
  formatDateID,
  generateUniqueId,
  getMonthNameID,
  nowTimestampID,
  todayISO,
} from '../../lib/utils';

type AbsensiTab = 'input' | 'siswa' | 'kelas' | 'bulanan' | 'semester' | 'alpa';

const CODES: AttendanceCode[] = ['H', 'S', 'I', 'A', 'T'];

const CODE_ACTIVE_STYLES: Record<AttendanceCode, string> = {
  H: 'bg-emerald-600 text-white border-emerald-600',
  S: 'bg-sky-600 text-white border-sky-600',
  I: 'bg-[#2563EB] text-white border-[#2563EB]',
  A: 'bg-red-600 text-white border-red-600',
  T: 'bg-amber-600 text-white border-amber-600',
};

interface DraftEntry {
  id_absensi?: string;
  dibuat_pada?: string;
  status: AttendanceCode;
  keterangan: string;
}

export const AbsensiPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    logoBlobUrl,
    currentUserRecord,
    allowedClassIds,
    isMutating,
    commitSheets,
    pushToast,
  } = useApp();

  const [tab, setTab] = useState<AbsensiTab>('input');
  const [tahun, setTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [semester, setSemester] = useState<SemesterType>(sekolah.semester_aktif);
  const [tanggal, setTanggal] = useState(todayISO());
  const [bulan, setBulan] = useState(() => todayISO().slice(0, 7)); // YYYY-MM
  const [selectedKelasId, setSelectedKelasId] = useState('');
  const [alpaThreshold, setAlpaThreshold] = useState(settings.report.ambangSeringAlpa || 3);
  const [draft, setDraft] = useState<Record<string, DraftEntry>>({});

  const visibleClasses = useMemo(() => {
    return db.KELAS.filter((k) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(k.id_kelas)) return false;
      return k.status === 'Aktif';
    }).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true }));
  }, [allowedClassIds, db.KELAS]);

  const activeKelas = useMemo(
    () => visibleClasses.find((k) => k.id_kelas === selectedKelasId) || visibleClasses[0] || null,
    [selectedKelasId, visibleClasses]
  );

  const roster = useMemo(() => {
    if (!activeKelas) return [];
    return db.SISWA.filter((s) => s.id_kelas === activeKelas.id_kelas && s.status === 'Aktif').sort(
      (a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')
    );
  }, [activeKelas, db.SISWA]);

  const existingForDate = useMemo(() => {
    if (!activeKelas) return [];
    return db.ABSENSI.filter(
      (a) =>
        a.tahun_pelajaran === tahun &&
        a.semester === semester &&
        a.tanggal === tanggal &&
        a.id_kelas === activeKelas.id_kelas
    );
  }, [activeKelas, db.ABSENSI, semester, tahun, tanggal]);

  // Initialize / hydrate draft whenever date, class, period, or saved rows change
  useEffect(() => {
    const byStudent = new Map<string, Absensi>();
    existingForDate.forEach((a) => byStudent.set(a.id_siswa, a));
    const next: Record<string, DraftEntry> = {};
    for (const s of roster) {
      const saved = byStudent.get(s.id_siswa);
      next[s.id_siswa] = saved
        ? {
            id_absensi: saved.id_absensi,
            dibuat_pada: saved.dibuat_pada,
            status: (CODES.includes(saved.status) ? saved.status : 'H') as AttendanceCode,
            keterangan: saved.keterangan || '',
          }
        : {
            status: 'H',
            keterangan: '',
          };
    }
    setDraft(next);
  }, [roster, existingForDate]);

  const setAllPresent = () => {
    setDraft((prev) => {
      const next: Record<string, DraftEntry> = {};
      for (const s of roster) {
        next[s.id_siswa] = {
          ...(prev[s.id_siswa] || { keterangan: '' }),
          status: 'H',
        };
      }
      return next;
    });
  };

  const updateStudentStatus = (idSiswa: string, status: AttendanceCode) => {
    setDraft((prev) => ({
      ...prev,
      [idSiswa]: {
        ...(prev[idSiswa] || { keterangan: '' }),
        status,
      },
    }));
  };

  const updateStudentNote = (idSiswa: string, keterangan: string) => {
    setDraft((prev) => ({
      ...prev,
      [idSiswa]: {
        ...(prev[idSiswa] || { status: 'H' }),
        keterangan,
      },
    }));
  };

  const draftCounts = useMemo(() => {
    const c: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
    for (const s of roster) {
      const st = draft[s.id_siswa]?.status || 'H';
      c[st]++;
    }
    return c;
  }, [draft, roster]);

  const handleSaveAttendance = async () => {
    if (!activeKelas || roster.length === 0) return;
    const isEdit = existingForDate.length > 0;
    const now = nowTimestampID();
    const otherRows = db.ABSENSI.filter(
      (a) =>
        !(
          a.tahun_pelajaran === tahun &&
          a.semester === semester &&
          a.tanggal === tanggal &&
          a.id_kelas === activeKelas.id_kelas
        )
    );

    const newRows: Absensi[] = roster.map((s) => {
      const entry = draft[s.id_siswa] || { status: 'H' as AttendanceCode, keterangan: '' };
      return {
        id_absensi: entry.id_absensi || generateUniqueId('ABS'),
        tahun_pelajaran: tahun,
        semester,
        tanggal,
        id_kelas: activeKelas.id_kelas,
        id_siswa: s.id_siswa,
        status: entry.status,
        keterangan: entry.keterangan.trim(),
        dicatat_oleh: currentUserRecord?.email || currentUserRecord?.nip || currentUserRecord?.no_hp || '',
        dibuat_pada: entry.dibuat_pada || now,
        diperbarui_pada: now,
      };
    });

    const saved = await commitSheets(
      { ABSENSI: [...otherRows, ...newRows] },
      {
        aktivitas: isEdit
          ? `Memperbarui absensi ${activeKelas.nama_kelas}`
          : `Mencatat absensi ${activeKelas.nama_kelas}`,
        modul: 'Absensi',
        jenis: isEdit ? 'Ubah' : 'Tambah',
        detail: `${formatDateID(tanggal)} · H:${draftCounts.H} S:${draftCounts.S} I:${draftCounts.I} A:${draftCounts.A} T:${draftCounts.T}`,
      },
      {
        title: isEdit ? 'Perbarui Data Absensi' : 'Simpan Absensi Kelas',
        message: `Absensi kelas ${activeKelas.nama_kelas} tanggal ${formatDateID(tanggal)} (${roster.length} siswa) akan disimpan di penyimpanan perangkat tanpa mengubah tanggal lain.`,
        details: [
          `Hadir (H): ${draftCounts.H}`,
          `Sakit (S): ${draftCounts.S}`,
          `Izin (I): ${draftCounts.I}`,
          `Alpa (A): ${draftCounts.A}`,
          `Terlambat (T): ${draftCounts.T}`,
        ],
        confirmLabel: isEdit ? 'Perbarui Absensi' : 'Simpan Absensi',
      }
    );

    if (saved) {
      pushToast(
        'success',
        `Absensi ${activeKelas.nama_kelas} tanggal ${formatDateID(tanggal)} berhasil disimpan.`
      );
    }
  };

  // Filtered records for recaps
  const periodAbsensi = useMemo(() => {
    return db.ABSENSI.filter((a) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(a.id_kelas)) return false;
      if (a.tahun_pelajaran !== tahun || a.semester !== semester) return false;
      if (tab === 'bulanan' && bulan && !a.tanggal.startsWith(bulan)) return false;
      return true;
    });
  }, [allowedClassIds, bulan, db.ABSENSI, semester, tab, tahun]);

  const siswaRecap = useMemo(() => {
    const map = new Map<string, Record<AttendanceCode, number>>();
    const targetRecords = activeKelas
      ? periodAbsensi.filter((a) => a.id_kelas === activeKelas.id_kelas)
      : periodAbsensi;
    for (const r of targetRecords) {
      const counts = map.get(r.id_siswa) || { H: 0, S: 0, I: 0, A: 0, T: 0 };
      if (CODES.includes(r.status)) counts[r.status]++;
      map.set(r.id_siswa, counts);
    }
    return roster.map((s) => {
      const c = map.get(s.id_siswa) || { H: 0, S: 0, I: 0, A: 0, T: 0 };
      const total = c.H + c.S + c.I + c.A + c.T;
      const pct = total > 0 ? Math.round(((c.H + c.T) / total) * 1000) / 10 : 0;
      return { siswa: s, ...c, total, pct };
    });
  }, [activeKelas, periodAbsensi, roster]);

  const kelasRecap = useMemo(() => {
    return visibleClasses.map((k) => {
      const rows = periodAbsensi.filter((a) => a.id_kelas === k.id_kelas);
      const c: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
      const uniqueDates = new Set<string>();
      for (const r of rows) {
        if (CODES.includes(r.status)) c[r.status]++;
        uniqueDates.add(r.tanggal);
      }
      const total = rows.length;
      const pct = total > 0 ? Math.round(((c.H + c.T) / total) * 1000) / 10 : 0;
      const siswaAktif = db.SISWA.filter((s) => s.id_kelas === k.id_kelas && s.status === 'Aktif').length;
      return { kelas: k, siswaAktif, hariTercatat: uniqueDates.size, ...c, total, pct };
    });
  }, [db.SISWA, periodAbsensi, visibleClasses]);

  const kelasMap = useMemo(() => new Map(db.KELAS.map((k) => [k.id_kelas, k.nama_kelas])), [db.KELAS]);

  const frequentAbsent = useMemo(() => {
    const map = new Map<string, { S: number; I: number; A: number; T: number; H: number }>();
    for (const r of periodAbsensi) {
      const c = map.get(r.id_siswa) || { H: 0, S: 0, I: 0, A: 0, T: 0 };
      if (CODES.includes(r.status)) c[r.status]++;
      map.set(r.id_siswa, c);
    }
    return db.SISWA.filter((s) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(s.id_kelas)) return false;
      const c = map.get(s.id_siswa);
      if (!c) return false;
      return c.A >= alpaThreshold || c.S + c.I + c.A >= alpaThreshold * 2;
    })
      .map((s) => {
        const c = map.get(s.id_siswa)!;
        const total = c.H + c.S + c.I + c.A + c.T;
        const pct = total > 0 ? Math.round(((c.H + c.T) / total) * 1000) / 10 : 0;
        return { siswa: s, kelas: kelasMap.get(s.id_kelas) || '-', ...c, total, pct };
      })
      .sort((a, b) => b.A - a.A || b.S + b.I - (a.S + a.I));
  }, [allowedClassIds, alpaThreshold, db.SISWA, kelasMap, periodAbsensi]);

  const handleExportCurrentRecap = async (kind: 'pdf' | 'xlsx') => {
    let title = 'Rekap Absensi';
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let period = `TA ${tahun} Semester ${semester}`;

    if (tab === 'input' && activeKelas) {
      title = `Daftar Hadir Kelas ${activeKelas.nama_kelas}`;
      period = formatDateID(tanggal);
      headers = ['No', 'NIS', 'Nama Lengkap', 'JK', 'Status', 'Keterangan'];
      rows = roster.map((s, i) => {
        const entry = draft[s.id_siswa] || { status: 'H' as AttendanceCode, keterangan: '' };
        return [
          i + 1,
          s.nis || '-',
          s.nama_lengkap,
          s.jenis_kelamin,
          `${entry.status} (${ATTENDANCE_LABELS[entry.status]})`,
          entry.keterangan || '-',
        ];
      });
    } else if (tab === 'kelas') {
      title = 'Rekap Absensi Per Kelas';
      headers = ['No', 'Kelas', 'Siswa', 'Hari', 'H', 'S', 'I', 'A', 'T', 'Kehadiran (%)'];
      rows = kelasRecap.map((r, i) => [
        i + 1,
        r.kelas.nama_kelas,
        r.siswaAktif,
        r.hariTercatat,
        r.H,
        r.S,
        r.I,
        r.A,
        r.T,
        `${r.pct}%`,
      ]);
    } else if (tab === 'alpa') {
      title = `Daftar Siswa Sering Tidak Hadir (Alpa >= ${alpaThreshold})`;
      headers = ['No', 'NIS', 'Nama Lengkap', 'Kelas', 'H', 'S', 'I', 'A', 'T', 'Kehadiran (%)'];
      rows = frequentAbsent.map((r, i) => [
        i + 1,
        r.siswa.nis || '-',
        r.siswa.nama_lengkap,
        r.kelas,
        r.H,
        r.S,
        r.I,
        r.A,
        r.T,
        `${r.pct}%`,
      ]);
    } else {
      const mLabel =
        tab === 'bulanan' && bulan
          ? `${getMonthNameID(Number(bulan.split('-')[1]))} ${bulan.split('-')[0]}`
          : period;
      period = mLabel;
      title = `Rekap Absensi ${activeKelas ? `Kelas ${activeKelas.nama_kelas}` : ''}`;
      headers = ['No', 'NIS', 'Nama Lengkap', 'JK', 'H', 'S', 'I', 'A', 'T', 'Total', 'Hadir (%)'];
      rows = siswaRecap.map((r, i) => [
        i + 1,
        r.siswa.nis || '-',
        r.siswa.nama_lengkap,
        r.siswa.jenis_kelamin,
        r.H,
        r.S,
        r.I,
        r.A,
        r.T,
        r.total,
        `${r.pct}%`,
      ]);
    }

    const baseName = `${title.replace(/[^a-zA-Z0-9]+/g, '_')}_${formatDateID(todayISO()).replace(/\//g, '-')}`;
    try {
      const res =
        kind === 'xlsx'
          ? await exportRowsToExcel(baseName, 'ABSENSI', headers, rows)
          : await exportReportToPDF({
              filename: `${baseName}.pdf`,
              title,
              period,
              orientation: 'portrait',
              sekolah,
              logoSrc: logoBlobUrl,
              reportConfig: settings.report,
              headers,
              rows,
              printedBy: currentUserRecord?.nama_lengkap,
            });
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal mengekspor data absensi.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Berkas absensi tersimpan di: ${res.location}`
          : `Berkas ${kind === 'xlsx' ? 'Excel' : 'PDF'} absensi mulai diunduh.`
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengekspor data absensi.');
    }
  };

  const tabs: Array<{ id: AbsensiTab; label: string }> = [
    { id: 'input', label: 'Input Absensi' },
    { id: 'siswa', label: 'Rekap Siswa' },
    { id: 'kelas', label: 'Rekap Kelas' },
    { id: 'bulanan', label: 'Rekap Bulanan' },
    { id: 'semester', label: 'Rekap Semester' },
    { id: 'alpa', label: 'Sering Tidak Hadir' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Absensi Siswa</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Pencatatan kehadiran sekali klik per tanggal dan kelas, lengkap dengan rekap otomatis.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleExportCurrentRecap('xlsx')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCurrentRecap('pdf')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak PDF</span>
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="overflow-x-auto">
        <div className="inline-flex gap-1 rounded-lg bg-slate-200/70 p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`h-9 rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-[#0F2744] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F2744]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Context Filter Bar */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600">Tahun Pelajaran</label>
          <select
            value={tahun}
            onChange={(e) => setTahun(e.target.value)}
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
          <label className="block text-xs font-semibold text-slate-600">Semester</label>
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value as SemesterType)}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="Ganjil">Ganjil</option>
            <option value="Genap">Genap</option>
          </select>
        </div>
        {tab === 'input' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600">
              Tanggal ({formatDateID(tanggal)})
            </label>
            <input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
            />
          </div>
        )}
        {tab === 'bulanan' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600">Bulan</label>
            <input
              type="month"
              value={bulan}
              onChange={(e) => setBulan(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
            />
          </div>
        )}
        {tab === 'alpa' && (
          <div>
            <label className="block text-xs font-semibold text-slate-600">Minimal Alpa</label>
            <input
              type="number"
              min={1}
              max={50}
              value={alpaThreshold}
              onChange={(e) => setAlpaThreshold(Math.max(1, Number(e.target.value) || 1))}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono tabular-nums"
            />
          </div>
        )}
        {(tab === 'input' || tab === 'siswa' || tab === 'bulanan' || tab === 'semester') && (
          <div>
            <label className="block text-xs font-semibold text-slate-600">Kelas</label>
            <select
              value={activeKelas?.id_kelas || ''}
              onChange={(e) => setSelectedKelasId(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F2744]"
            >
              {visibleClasses.length === 0 ? (
                <option value="">Belum ada kelas</option>
              ) : (
                visibleClasses.map((k) => (
                  <option key={k.id_kelas} value={k.id_kelas}>
                    {k.nama_kelas}
                  </option>
                ))
              )}
            </select>
          </div>
        )}
      </div>

      {/* Tab Content */}
      {tab === 'input' ? (
        !activeKelas ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Tambahkan kelas dan siswa aktif terlebih dahulu untuk mencatat absensi.
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="text-xs text-slate-600">
                <p className="text-sm font-semibold text-[#0F2744]">
                  {activeKelas.nama_kelas} · {formatDateID(tanggal)}
                </p>
                <p className="mt-0.5 font-mono tabular-nums">
                  {existingForDate.length > 0
                    ? 'Sudah tersimpan (mode ubah)'
                    : 'Belum dicatat (default Hadir)'}{' '}
                  · H {draftCounts.H} · S {draftCounts.S} · I {draftCounts.I} · A {draftCounts.A} · T{' '}
                  {draftCounts.T}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={roster.length === 0}
                  onClick={setAllPresent}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-40 whitespace-nowrap"
                >
                  <CheckCheck className="h-4 w-4" />
                  <span>HADIR SEMUA</span>
                </button>
                <button
                  type="button"
                  disabled={isMutating || roster.length === 0}
                  onClick={() => void handleSaveAttendance()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap"
                >
                  {isMutating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  <span>Simpan Absensi</span>
                </button>
              </div>
            </div>

            <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-xs text-slate-600">
              Keterangan kode: H = Hadir · S = Sakit · I = Izin · A = Alpa · T = Terlambat
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-xs font-semibold text-slate-600">
                    <th className="w-12 px-4 py-2.5 text-right">No</th>
                    <th className="w-28 px-4 py-2.5">NIS</th>
                    <th className="px-4 py-2.5">Nama Siswa</th>
                    <th className="w-12 px-3 py-2.5 text-center">JK</th>
                    <th className="w-64 px-4 py-2.5 text-center">Status Kehadiran</th>
                    <th className="w-56 px-4 py-2.5">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roster.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-10 text-center text-xs text-slate-500">
                        Belum ada siswa aktif di kelas {activeKelas.nama_kelas}.
                      </td>
                    </tr>
                  ) : (
                    roster.map((s, idx) => {
                      const entry = draft[s.id_siswa] || {
                        status: 'H' as AttendanceCode,
                        keterangan: '',
                      };
                      return (
                        <tr key={s.id_siswa} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2 text-right font-mono text-xs tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2 font-mono text-xs tabular-nums text-slate-600">
                            {s.nis || '-'}
                          </td>
                          <td className="px-4 py-2 font-medium text-[#0F2744]">{s.nama_lengkap}</td>
                          <td className="px-3 py-2 text-center text-xs text-slate-600">
                            {s.jenis_kelamin}
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex items-center justify-center gap-1">
                              {CODES.map((code) => {
                                const selected = entry.status === code;
                                return (
                                  <button
                                    key={code}
                                    type="button"
                                    title={ATTENDANCE_LABELS[code]}
                                    aria-label={`${s.nama_lengkap} ${ATTENDANCE_LABELS[code]}`}
                                    aria-pressed={selected}
                                    onClick={() => updateStudentStatus(s.id_siswa, code)}
                                    className={`h-9 w-10 rounded-md border text-xs font-bold transition-colors ${
                                      selected
                                        ? CODE_ACTIVE_STYLES[code]
                                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {code}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-2">
                            <input
                              type="text"
                              value={entry.keterangan}
                              onChange={(e) => updateStudentNote(s.id_siswa, e.target.value)}
                              placeholder="Opsional..."
                              className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : tab === 'kelas' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="w-12 px-4 py-3 text-right">No</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3 text-right">Siswa Aktif</th>
                <th className="px-4 py-3 text-right">Hari Tercatat</th>
                <th className="px-4 py-3 text-right">H</th>
                <th className="px-4 py-3 text-right">S</th>
                <th className="px-4 py-3 text-right">I</th>
                <th className="px-4 py-3 text-right">A</th>
                <th className="px-4 py-3 text-right">T</th>
                <th className="px-4 py-3 text-right">Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kelasRecap.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-10 text-center text-xs text-slate-500">
                    Belum ada kelas aktif.
                  </td>
                </tr>
              ) : (
                kelasRecap.map((r, i) => (
                  <tr key={r.kelas.id_kelas} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                      {i + 1}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#0F2744]">{r.kelas.nama_kelas}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.siswaAktif}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.hariTercatat}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">{r.H}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-700">{r.S}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#2563EB]">{r.I}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-600">{r.A}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700">{r.T}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F2744]">
                      {r.total > 0 ? `${r.pct}%` : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : tab === 'alpa' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="w-12 px-4 py-3 text-right">No</th>
                <th className="px-4 py-3">NIS</th>
                <th className="px-4 py-3">Nama Siswa</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3 text-right">H</th>
                <th className="px-4 py-3 text-right">S</th>
                <th className="px-4 py-3 text-right">I</th>
                <th className="px-4 py-3 text-right">A</th>
                <th className="px-4 py-3 text-right">T</th>
                <th className="px-4 py-3 text-right">Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {frequentAbsent.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-10 text-center text-xs text-slate-500">
                    Tidak ada siswa dengan jumlah Alpa mencapai {alpaThreshold} kali pada periode ini.
                  </td>
                </tr>
              ) : (
                frequentAbsent.map((r, i) => (
                  <tr key={r.siswa.id_siswa} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                      {i + 1}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{r.siswa.nis || '-'}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#0F2744]">{r.siswa.nama_lengkap}</td>
                    <td className="px-4 py-2.5 text-slate-700">{r.kelas}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.H}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.S}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.I}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-red-600">
                      {r.A}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700">{r.T}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.pct}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="w-12 px-4 py-3 text-right">No</th>
                <th className="px-4 py-3">NIS</th>
                <th className="px-4 py-3">Nama Siswa</th>
                <th className="px-4 py-3 text-center">JK</th>
                <th className="px-4 py-3 text-right">H</th>
                <th className="px-4 py-3 text-right">S</th>
                <th className="px-4 py-3 text-right">I</th>
                <th className="px-4 py-3 text-right">A</th>
                <th className="px-4 py-3 text-right">T</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Kehadiran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {siswaRecap.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-10 text-center text-xs text-slate-500">
                    Belum ada data siswa pada kelas yang dipilih.
                  </td>
                </tr>
              ) : (
                siswaRecap.map((r, i) => (
                  <tr key={r.siswa.id_siswa} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                      {i + 1}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums">{r.siswa.nis || '-'}</td>
                    <td className="px-4 py-2.5 font-medium text-[#0F2744]">{r.siswa.nama_lengkap}</td>
                    <td className="px-4 py-2.5 text-center text-xs">{r.siswa.jenis_kelamin}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">{r.H}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-700">{r.S}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#2563EB]">{r.I}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-600">{r.A}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700">{r.T}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600">
                      {r.total}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F2744]">
                      {r.total > 0 ? `${r.pct}%` : '-'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
