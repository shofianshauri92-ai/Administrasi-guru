import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AttendanceCode, SemesterType } from '../../types';
import {
  ATTENDANCE_COLORS,
  ATTENDANCE_LABELS,
  calculateWeightedFinal,
  formatDateID,
  formatScore,
  parseNumber,
  todayISO,
} from '../../lib/utils';

const CODES: AttendanceCode[] = ['H', 'S', 'I', 'A', 'T'];

export const DashboardPage: React.FC = () => {
  const { db, sekolah, settings, allowedClassIds, isAdmin, setActivePage } = useApp();

  const [tahun, setTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [semester, setSemester] = useState<SemesterType>(sekolah.semester_aktif);
  const [kelasId, setKelasId] = useState('');
  const [tanggal, setTanggal] = useState(todayISO());

  const visibleClasses = useMemo(() => {
    return db.KELAS.filter((k) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(k.id_kelas)) return false;
      return k.status === 'Aktif';
    }).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true }));
  }, [allowedClassIds, db.KELAS]);

  const scopedStudents = useMemo(() => {
    return db.SISWA.filter((s) => {
      if (s.status !== 'Aktif') return false;
      if (allowedClassIds !== null && !allowedClassIds.includes(s.id_kelas)) return false;
      if (kelasId && s.id_kelas !== kelasId) return false;
      return true;
    });
  }, [allowedClassIds, db.SISWA, kelasId]);

  const activeTeachers = useMemo(() => db.GURU.filter((g) => g.status === 'Aktif'), [db.GURU]);
  const activeSubjects = useMemo(
    () => db.MATA_PELAJARAN.filter((m) => m.status === 'Aktif'),
    [db.MATA_PELAJARAN]
  );

  const periodAbsensi = useMemo(() => {
    return db.ABSENSI.filter((a) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(a.id_kelas)) return false;
      if (a.tahun_pelajaran !== tahun || a.semester !== semester) return false;
      if (kelasId && a.id_kelas !== kelasId) return false;
      return true;
    });
  }, [allowedClassIds, db.ABSENSI, kelasId, semester, tahun]);

  const todayAbsensiCounts = useMemo(() => {
    const c: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
    for (const r of periodAbsensi) {
      if (r.tanggal === tanggal && CODES.includes(r.status)) {
        c[r.status]++;
      }
    }
    return c;
  }, [periodAbsensi, tanggal]);

  const periodAttendanceTotals = useMemo(() => {
    const c: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
    for (const r of periodAbsensi) {
      if (CODES.includes(r.status)) c[r.status]++;
    }
    const total = c.H + c.S + c.I + c.A + c.T;
    const pct = total > 0 ? Math.round(((c.H + c.T) / total) * 1000) / 10 : null;
    return { ...c, total, pct };
  }, [periodAbsensi]);

  // Average score derived live from stored REKAP_NILAI or component tables
  const allFinalScores = useMemo(() => {
    const scopeCheck = (r: { tahun_pelajaran: string; semester: string; id_kelas: string }) =>
      r.tahun_pelajaran === tahun &&
      r.semester === semester &&
      (allowedClassIds === null || allowedClassIds.includes(r.id_kelas)) &&
      (!kelasId || r.id_kelas === kelasId);

    const bucket = new Map<
      string,
      { id_kelas: string; h: number[]; t: number[]; p: number | null; a: number | null; l: number | null }
    >();
    const getOrInit = (k: string, idKls: string) => {
      let item = bucket.get(k);
      if (!item) {
        item = { id_kelas: idKls, h: [], t: [], p: null, a: null, l: null };
        bucket.set(k, item);
      }
      return item;
    };

    db.NILAI_HARIAN.filter(scopeCheck).forEach((r) => {
      const v = parseNumber(r.nilai);
      if (v !== null) getOrInit(`${r.id_kelas}|${r.id_mapel}|${r.id_siswa}`, r.id_kelas).h.push(v);
    });
    db.NILAI_TUGAS.filter(scopeCheck).forEach((r) => {
      const v = parseNumber(r.nilai);
      if (v !== null) getOrInit(`${r.id_kelas}|${r.id_mapel}|${r.id_siswa}`, r.id_kelas).t.push(v);
    });
    db.NILAI_PSAT.filter(scopeCheck).forEach((r) => {
      const v = parseNumber(r.nilai);
      if (v !== null) getOrInit(`${r.id_kelas}|${r.id_mapel}|${r.id_siswa}`, r.id_kelas).p = v;
    });
    db.NILAI_ASAS.filter(scopeCheck).forEach((r) => {
      const v = parseNumber(r.nilai);
      if (v !== null) getOrInit(`${r.id_kelas}|${r.id_mapel}|${r.id_siswa}`, r.id_kelas).a = v;
    });
    db.REKAP_NILAI.filter(scopeCheck).forEach((r) => {
      const v = parseNumber(r.nilai_lain);
      if (v !== null) getOrInit(`${r.id_kelas}|${r.id_mapel}|${r.id_siswa}`, r.id_kelas).l = v;
    });

    const out: Array<{ id_kelas: string; score: number }> = [];
    bucket.forEach((b) => {
      const avg = (arr: number[]) => (arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : null);
      const finalScore = calculateWeightedFinal(
        { harian: avg(b.h), tugas: avg(b.t), psat: b.p, asas: b.a, lainnya: b.l },
        settings.grading
      );
      if (finalScore !== null) out.push({ id_kelas: b.id_kelas, score: finalScore });
    });
    return out;
  }, [
    allowedClassIds,
    db.NILAI_ASAS,
    db.NILAI_HARIAN,
    db.NILAI_PSAT,
    db.NILAI_TUGAS,
    db.REKAP_NILAI,
    kelasId,
    semester,
    settings.grading,
    tahun,
  ]);

  const averageScore = useMemo(() => {
    if (allFinalScores.length === 0) return null;
    const sum = allFinalScores.reduce((a, b) => a + b.score, 0);
    return Math.round((sum / allFinalScores.length) * 10) / 10;
  }, [allFinalScores]);

  // Chart 1: Jumlah siswa per kelas
  const studentsPerClassChart = useMemo(() => {
    return visibleClasses.map((k) => {
      const list = db.SISWA.filter((s) => s.id_kelas === k.id_kelas && s.status === 'Aktif');
      return {
        kelas: k.nama_kelas,
        Laki: list.filter((s) => s.jenis_kelamin === 'L').length,
        Perempuan: list.filter((s) => s.jenis_kelamin === 'P').length,
      };
    });
  }, [db.SISWA, visibleClasses]);

  // Chart 2: Kehadiran harian (up to 14 latest recorded dates <= tanggal)
  const dailyAttendanceChart = useMemo(() => {
    const byDate = new Map<string, { Hadir: number; TidakHadir: number; Terlambat: number }>();
    for (const r of periodAbsensi) {
      if (tanggal && r.tanggal > tanggal) continue;
      const item = byDate.get(r.tanggal) || { Hadir: 0, TidakHadir: 0, Terlambat: 0 };
      if (r.status === 'H') item.Hadir++;
      else if (r.status === 'T') item.Terlambat++;
      else item.TidakHadir++;
      byDate.set(r.tanggal, item);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([iso, counts]) => ({
        tanggal: formatDateID(iso).slice(0, 5),
        ...counts,
      }));
  }, [periodAbsensi, tanggal]);

  // Chart 3: Persentase absensi donut
  const attendancePieChart = useMemo(() => {
    return CODES.map((code) => ({
      code,
      name: `${code} · ${ATTENDANCE_LABELS[code]}`,
      value: periodAttendanceTotals[code],
      color: ATTENDANCE_COLORS[code],
    })).filter((d) => d.value > 0);
  }, [periodAttendanceTotals]);

  // Chart 4: Perkembangan nilai siswa berdasarkan tanggal
  const gradeTrendChart = useMemo(() => {
    const byDate = new Map<string, number[]>();
    const pushRows = (
      rows: Array<{ tahun_pelajaran: string; semester: string; id_kelas: string; tanggal: string; nilai: string }>
    ) => {
      for (const r of rows) {
        if (r.tahun_pelajaran !== tahun || r.semester !== semester) continue;
        if (allowedClassIds !== null && !allowedClassIds.includes(r.id_kelas)) continue;
        if (kelasId && r.id_kelas !== kelasId) continue;
        const v = parseNumber(r.nilai);
        if (v === null || !r.tanggal) continue;
        const list = byDate.get(r.tanggal) || [];
        list.push(v);
        byDate.set(r.tanggal, list);
      }
    };
    pushRows(db.NILAI_HARIAN);
    pushRows(db.NILAI_TUGAS);
    pushRows(db.NILAI_PSAT);
    pushRows(db.NILAI_ASAS);

    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([iso, vals]) => ({
        tanggal: formatDateID(iso).slice(0, 5),
        RataRata: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
      }));
  }, [allowedClassIds, db.NILAI_ASAS, db.NILAI_HARIAN, db.NILAI_PSAT, db.NILAI_TUGAS, kelasId, semester, tahun]);

  // Chart 5: Perbandingan rata-rata nilai antarkelas
  const classGradeChart = useMemo(() => {
    const scopeCheck = (r: { tahun_pelajaran: string; semester: string; id_kelas: string }) =>
      r.tahun_pelajaran === tahun &&
      r.semester === semester &&
      (allowedClassIds === null || allowedClassIds.includes(r.id_kelas));
    const perClass = new Map<string, number[]>();
    const collect = (
      rows: Array<{ tahun_pelajaran: string; semester: string; id_kelas: string; nilai: string }>
    ) => {
      rows.filter(scopeCheck).forEach((r) => {
        const v = parseNumber(r.nilai);
        if (v === null) return;
        const arr = perClass.get(r.id_kelas) || [];
        arr.push(v);
        perClass.set(r.id_kelas, arr);
      });
    };
    collect(db.NILAI_HARIAN);
    collect(db.NILAI_TUGAS);
    collect(db.NILAI_PSAT);
    collect(db.NILAI_ASAS);

    return visibleClasses
      .map((k) => {
        const vals = perClass.get(k.id_kelas) || [];
        return {
          kelas: k.nama_kelas,
          RataRata: vals.length
            ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10
            : 0,
        };
      })
      .filter((d) => d.RataRata > 0);
  }, [allowedClassIds, db.NILAI_ASAS, db.NILAI_HARIAN, db.NILAI_PSAT, db.NILAI_TUGAS, semester, tahun, visibleClasses]);

  // Chart 6: Statistik jumlah guru dan siswa
  const teacherStudentChart = useMemo(() => {
    const allActiveStudents = db.SISWA.filter((s) => s.status === 'Aktif');
    return [
      {
        kelompok: 'Guru Aktif',
        Laki: activeTeachers.filter((g) => g.jenis_kelamin === 'L').length,
        Perempuan: activeTeachers.filter((g) => g.jenis_kelamin === 'P').length,
      },
      {
        kelompok: 'Siswa Aktif',
        Laki: allActiveStudents.filter((s) => s.jenis_kelamin === 'L').length,
        Perempuan: allActiveStudents.filter((s) => s.jenis_kelamin === 'P').length,
      },
    ];
  }, [activeTeachers, db.SISWA]);

  const isBrandNew =
    db.GURU.length === 0 && db.SISWA.length === 0 && db.KELAS.length === 0 && isAdmin;

  const primaryKpis = [
    { label: 'Total Guru Aktif', value: String(activeTeachers.length), note: `dari ${db.GURU.length} terdaftar` },
    { label: 'Total Siswa Aktif', value: String(scopedStudents.length), note: kelasId ? 'pada kelas terpilih' : `dari ${db.SISWA.length} terdaftar` },
    { label: 'Rombongan Belajar', value: String(visibleClasses.length), note: `${sekolah.jenjang} ${sekolah.status_sekolah}` },
    { label: 'Mata Pelajaran', value: String(activeSubjects.length), note: 'kurikulum aktif' },
    {
      label: 'Persentase Kehadiran',
      value: periodAttendanceTotals.pct !== null ? `${periodAttendanceTotals.pct}%` : '-',
      note: `semester ${semester.toLowerCase()}`,
    },
    {
      label: 'Rata-rata Nilai',
      value: formatScore(averageScore),
      note: `${settings.grading.istilahKetuntasan} acuan ${settings.grading.kkmDefault}`,
    },
  ];

  const attendanceTodayKpis = [
    { label: 'Hadir', value: todayAbsensiCounts.H, tone: 'text-emerald-700' },
    { label: 'Izin', value: todayAbsensiCounts.I, tone: 'text-[#2563EB]' },
    { label: 'Sakit', value: todayAbsensiCounts.S, tone: 'text-sky-700' },
    { label: 'Alpa', value: todayAbsensiCounts.A, tone: 'text-red-600' },
    { label: 'Terlambat', value: todayAbsensiCounts.T, tone: 'text-amber-700' },
  ];

  const renderEmptyChart = (msg: string) => (
    <div className="flex h-60 items-center justify-center text-center text-xs text-slate-400">
      {msg}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Page Title & Filters */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Dashboard Akademik</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Tahun Pelajaran Aktif{' '}
            <span className="font-mono font-semibold tabular-nums text-[#0F2744]">
              {sekolah.tahun_pelajaran_aktif}
            </span>{' '}
            · Semester {sekolah.semester_aktif} · Tanggal {formatDateID(tanggal)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <select
            aria-label="Filter tahun pelajaran"
            value={tahun}
            onChange={(e) => setTahun(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-mono tabular-nums text-slate-800"
          >
            {Array.from(new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])).map(
              (tp) => (
                <option key={tp} value={tp}>
                  TA {tp}
                </option>
              )
            )}
          </select>
          <select
            aria-label="Filter semester"
            value={semester}
            onChange={(e) => setSemester(e.target.value as SemesterType)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
          >
            <option value="Ganjil">Semester Ganjil</option>
            <option value="Genap">Semester Genap</option>
          </select>
          <select
            aria-label="Filter kelas"
            value={kelasId}
            onChange={(e) => setKelasId(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
          >
            <option value="">Semua Kelas</option>
            {visibleClasses.map((k) => (
              <option key={k.id_kelas} value={k.id_kelas}>
                {k.nama_kelas}
              </option>
            ))}
          </select>
          <input
            aria-label="Filter tanggal absensi"
            type="date"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-mono tabular-nums text-slate-800"
          />
        </div>
      </div>

      {/* First-time Onboarding Strip (real empty database) */}
      {isBrandNew && (
        <section className="rounded-xl border border-blue-200 bg-white p-6">
          <h2 className="text-sm font-semibold text-[#0F2744]">
            Langkah awal penyiapan database sekolah
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Penyimpanan lokal perangkat sudah siap digunakan. Mulai lengkapi data induk agar
            absensi, penilaian, dan grafik dashboard terisi otomatis.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: '01. Identitas Sekolah', desc: 'Lengkapi NPSN, alamat, kepala sekolah & logo sekolah', page: 'sekolah' as const },
              { title: '02. Kelas & Mapel', desc: 'Tambahkan rombel, mata pelajaran & bobot nilai', page: 'pengaturan' as const },
              { title: '03. Data Guru', desc: 'Input guru mata pelajaran dan penugasan wali kelas', page: 'guru' as const },
              { title: '04. Data Siswa', desc: 'Tambah siswa atau impor massal dari Excel/CSV', page: 'siswa' as const },
            ].map((step) => (
              <button
                key={step.title}
                type="button"
                onClick={() => setActivePage(step.page)}
                className="flex flex-col justify-between rounded-lg border border-slate-200 p-4 text-left transition-colors hover:border-[#2563EB] hover:bg-slate-50"
              >
                <div>
                  <p className="text-xs font-semibold text-[#0F2744]">{step.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{step.desc}</p>
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB]">
                  <span>Buka menu</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Primary KPI Strip (6 key institutional metrics + active academic year) */}
      <section className="grid grid-cols-2 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x lg:grid-cols-6 lg:divide-y-0">
        {primaryKpis.map((item) => (
          <div key={item.label} className="p-5">
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums tracking-tight text-[#0F2744]">
              {item.value}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">{item.note}</p>
          </div>
        ))}
      </section>

      {/* Daily Attendance Breakdown Strip (5 status metrics + quick action) */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#0F2744]">
              Ringkasan Kehadiran · {formatDateID(tanggal)}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('absensi')}
            className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
          >
            Input absensi sekarang
          </button>
        </div>
        <div className="grid grid-cols-5 divide-x divide-slate-100">
          {attendanceTodayKpis.map((k) => (
            <div key={k.label} className="px-3 py-4 text-center sm:px-5">
              <p className="text-xs text-slate-500">{k.label}</p>
              <p className={`mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums ${k.tone}`}>
                {k.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 6 Interactive Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Siswa per Kelas */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2744]">Jumlah Siswa per Kelas</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Sebaran peserta didik aktif laki-laki dan perempuan
          </p>
          <div className="mt-4 h-60 w-full">
            {studentsPerClassChart.length === 0 ? (
              renderEmptyChart('Belum ada data kelas dan siswa aktif.')
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studentsPerClassChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="kelas" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Laki" name="Laki-laki" fill="#0F2744" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Perempuan" name="Perempuan" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* 2. Kehadiran Siswa Harian */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2744]">Kehadiran Siswa Harian</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Tren 14 hari absensi terakhir hingga {formatDateID(tanggal)}
          </p>
          <div className="mt-4 h-60 w-full">
            {dailyAttendanceChart.length === 0 ? (
              renderEmptyChart('Belum ada riwayat absensi pada periode ini.')
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyAttendanceChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="tanggal" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="Hadir" stroke="#16A34A" fill="#16A34A" fillOpacity={0.14} strokeWidth={2} />
                  <Area type="monotone" dataKey="Terlambat" stroke="#D97706" fill="#D97706" fillOpacity={0.12} strokeWidth={2} />
                  <Area type="monotone" dataKey="TidakHadir" name="S / I / A" stroke="#DC2626" fill="#DC2626" fillOpacity={0.1} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* 3. Persentase Absensi */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2744]">Persentase Absensi Semester</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Proporsi status Hadir, Sakit, Izin, Alpa, dan Terlambat
          </p>
          <div className="mt-4 h-60 w-full">
            {attendancePieChart.length === 0 ? (
              renderEmptyChart('Belum ada catatan absensi pada semester ini.')
            ) : (
              <div className="grid h-full grid-cols-1 items-center gap-4 sm:grid-cols-2">
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={attendancePieChart}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {attendancePieChart.map((entry) => (
                        <Cell key={entry.code} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <ul className="space-y-2 text-xs">
                  {CODES.map((code) => {
                    const count = periodAttendanceTotals[code];
                    const pct =
                      periodAttendanceTotals.total > 0
                        ? ((count / periodAttendanceTotals.total) * 100).toFixed(1)
                        : '0.0';
                    return (
                      <li key={code} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                        <span className="font-medium text-slate-700">
                          {code} — {ATTENDANCE_LABELS[code]}
                        </span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {count} ({pct}%)
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* 4. Perkembangan Nilai Siswa */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2744]">Perkembangan Nilai Siswa</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Rata-rata nilai seluruh komponen berdasarkan tanggal penilaian
          </p>
          <div className="mt-4 h-60 w-full">
            {gradeTrendChart.length === 0 ? (
              renderEmptyChart('Belum ada nilai yang tersimpan pada periode ini.')
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gradeTrendChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="tanggal" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[settings.grading.nilaiMin, settings.grading.nilaiMax]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <ReferenceLine y={settings.grading.kkmDefault} stroke="#D97706" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="RataRata" name="Rata-rata Nilai" stroke="#2563EB" strokeWidth={2.2} dot={{ r: 3.5 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* 5. Perbandingan Nilai Antarkelas */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2744]">Perbandingan Nilai Antarkelas</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Garis putus menandakan {settings.grading.istilahKetuntasan} acuan ({settings.grading.kkmDefault})
          </p>
          <div className="mt-4 h-60 w-full">
            {classGradeChart.length === 0 ? (
              renderEmptyChart('Belum ada nilai untuk dibandingkan antarkelas.')
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classGradeChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="kelas" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[settings.grading.nilaiMin, settings.grading.nilaiMax]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <ReferenceLine y={settings.grading.kkmDefault} stroke="#D97706" strokeDasharray="4 4" />
                  <Bar dataKey="RataRata" name="Rata-rata" fill="#0284C7" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* 6. Statistik Jumlah Guru & Siswa */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#0F2744]">Statistik Jumlah Guru dan Siswa</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Perbandingan pendidik dan peserta didik aktif berdasarkan jenis kelamin
          </p>
          <div className="mt-4 h-60 w-full">
            {activeTeachers.length === 0 && db.SISWA.length === 0 ? (
              renderEmptyChart('Belum ada data guru maupun siswa aktif.')
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={teacherStudentChart} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="kelompok" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Laki" name="Laki-laki" fill="#0F2744" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="Perempuan" name="Perempuan" fill="#60A5FA" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
