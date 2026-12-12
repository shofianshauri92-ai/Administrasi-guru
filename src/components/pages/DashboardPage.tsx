import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck2,
  Check,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  RotateCcw,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import campusBannerUrl from '../../assets/images/login_campus_banner_1796961744019.jpg';
import { useApp } from '../../context/AppContext';
import type { AttendanceCode, NavPage, SemesterType } from '../../types';
import {
  ATTENDANCE_COLORS,
  ATTENDANCE_LABELS,
  calculateWeightedFinal,
  formatDateID,
  formatDateLongID,
  formatScore,
  parseNumber,
  todayISO,
} from '../../lib/utils';
import { SchoolLogo } from '../ui/SchoolLogo';
import {
  ChartEmptyState,
  DashboardChartTooltip,
  SvgColorSwatch,
  SvgProgressBar,
  SvgStackedBar,
} from './dashboard/DashboardWidgets';

const CODES_ORDER: AttendanceCode[] = ['H', 'T', 'I', 'S', 'A'];
const PIE_CODES: AttendanceCode[] = ['H', 'S', 'I', 'A', 'T'];

type ChartViewTab = 'semua' | 'kehadiran' | 'nilai' | 'demografi';

const CHART_TABS: Array<{ id: ChartViewTab; label: string }> = [
  { id: 'semua', label: 'Semua' },
  { id: 'kehadiran', label: 'Kehadiran' },
  { id: 'nilai', label: 'Nilai' },
  { id: 'demografi', label: 'Demografi' },
];

const ATTENDANCE_TEXT_TONE: Record<AttendanceCode, string> = {
  H: 'text-emerald-700',
  T: 'text-amber-700',
  I: 'text-[#2563EB]',
  S: 'text-sky-700',
  A: 'text-red-600',
};

function getGreetingByHour(): string {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export const DashboardPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    allowedClassIds,
    isAdmin,
    isWaliKelas,
    currentUserRecord,
    logoBlobUrl,
    setActivePage,
  } = useApp();

  const shouldReduceMotion = useReducedMotion();
  const today = todayISO();

  const [tahun, setTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [semester, setSemester] = useState<SemesterType>(sekolah.semester_aktif);
  const [kelasId, setKelasId] = useState('');
  const [tanggal, setTanggal] = useState(today);
  const [chartTab, setChartTab] = useState<ChartViewTab>('semua');
  const [bannerFailed, setBannerFailed] = useState(false);

  const tahunOptions = useMemo(
    () => Array.from(new Set([...settings.tahunPelajaranList, sekolah.tahun_pelajaran_aktif])),
    [sekolah.tahun_pelajaran_aktif, settings.tahunPelajaranList]
  );

  const hasCustomFilter =
    tahun !== sekolah.tahun_pelajaran_aktif ||
    semester !== sekolah.semester_aktif ||
    kelasId !== '' ||
    tanggal !== today;

  const isViewingActivePeriod =
    tahun === sekolah.tahun_pelajaran_aktif && semester === sekolah.semester_aktif;

  const resetFilters = () => {
    setTahun(sekolah.tahun_pelajaran_aktif);
    setSemester(sekolah.semester_aktif);
    setKelasId('');
    setTanggal(todayISO());
  };

  const visibleClasses = useMemo(() => {
    return db.KELAS.filter((k) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(k.id_kelas)) return false;
      return k.status === 'Aktif';
    }).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true }));
  }, [allowedClassIds, db.KELAS]);

  const selectedClass = useMemo(
    () => visibleClasses.find((k) => k.id_kelas === kelasId) ?? null,
    [kelasId, visibleClasses]
  );

  const scopedStudents = useMemo(() => {
    return db.SISWA.filter((s) => {
      if (s.status !== 'Aktif') return false;
      if (allowedClassIds !== null && !allowedClassIds.includes(s.id_kelas)) return false;
      if (kelasId && s.id_kelas !== kelasId) return false;
      return true;
    });
  }, [allowedClassIds, db.SISWA, kelasId]);

  const scopedStudentGender = useMemo(() => {
    let laki = 0;
    let perempuan = 0;
    for (const s of scopedStudents) {
      if (s.jenis_kelamin === 'L') laki++;
      else if (s.jenis_kelamin === 'P') perempuan++;
    }
    return { laki, perempuan };
  }, [scopedStudents]);

  const activeTeachers = useMemo(() => db.GURU.filter((g) => g.status === 'Aktif'), [db.GURU]);

  const activeTeacherGender = useMemo(() => {
    let laki = 0;
    let perempuan = 0;
    for (const g of activeTeachers) {
      if (g.jenis_kelamin === 'L') laki++;
      else if (g.jenis_kelamin === 'P') perempuan++;
    }
    return { laki, perempuan };
  }, [activeTeachers]);

  const activeSubjects = useMemo(
    () => db.MATA_PELAJARAN.filter((m) => m.status === 'Aktif'),
    [db.MATA_PELAJARAN]
  );

  const allActiveStudentsCount = useMemo(
    () => db.SISWA.filter((s) => s.status === 'Aktif').length,
    [db.SISWA]
  );

  const periodAbsensiAllVisible = useMemo(() => {
    return db.ABSENSI.filter((a) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(a.id_kelas)) return false;
      if (a.tahun_pelajaran !== tahun || a.semester !== semester) return false;
      return true;
    });
  }, [allowedClassIds, db.ABSENSI, semester, tahun]);

  const periodAbsensi = useMemo(() => {
    if (!kelasId) return periodAbsensiAllVisible;
    return periodAbsensiAllVisible.filter((a) => a.id_kelas === kelasId);
  }, [kelasId, periodAbsensiAllVisible]);

  const todayAbsensiCounts = useMemo(() => {
    const c: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
    for (const r of periodAbsensi) {
      if (r.tanggal === tanggal && PIE_CODES.includes(r.status)) {
        c[r.status]++;
      }
    }
    const total = c.H + c.S + c.I + c.A + c.T;
    const presentTotal = c.H + c.T;
    const coverage =
      scopedStudents.length > 0 ? Math.min(100, Math.round((total / scopedStudents.length) * 100)) : 0;
    return { ...c, total, presentTotal, coverage };
  }, [periodAbsensi, scopedStudents.length, tanggal]);

  const periodAttendanceTotals = useMemo(() => {
    const c: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
    for (const r of periodAbsensi) {
      if (PIE_CODES.includes(r.status)) c[r.status]++;
    }
    const total = c.H + c.S + c.I + c.A + c.T;
    const presentCount = c.H + c.T;
    const pct = total > 0 ? Math.round((presentCount / total) * 1000) / 10 : null;
    return { ...c, total, presentCount, pct };
  }, [periodAbsensi]);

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
      const avg = (arr: number[]) =>
        arr.length ? arr.reduce((x, y) => x + y, 0) / arr.length : null;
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

  const kkm = settings.grading.kkmDefault;
  const kkmTerm = settings.grading.istilahKetuntasan;
  const scoreSpan = Math.max(1, settings.grading.nilaiMax - settings.grading.nilaiMin);
  const averageScorePct =
    averageScore !== null ? ((averageScore - settings.grading.nilaiMin) / scoreSpan) * 100 : 0;
  const kkmMarkerPct = ((kkm - settings.grading.nilaiMin) / scoreSpan) * 100;

  const scoreDeltaLabel = useMemo(() => {
    if (averageScore === null) return `Acuan ${kkmTerm} ${kkm}`;
    const diff = Math.round((averageScore - kkm) * 10) / 10;
    if (diff > 0) return `+${diff.toFixed(1)} di atas ${kkmTerm} ${kkm}`;
    if (diff < 0) return `${diff.toFixed(1)} di bawah ${kkmTerm} ${kkm}`;
    return `Tepat di ${kkmTerm} ${kkm}`;
  }, [averageScore, kkm, kkmTerm]);

  // Chart 1: Jumlah siswa per kelas
  const studentsPerClassChart = useMemo(() => {
    return visibleClasses.map((k) => {
      const list = db.SISWA.filter((s) => s.id_kelas === k.id_kelas && s.status === 'Aktif');
      return {
        id_kelas: k.id_kelas,
        kelas: k.nama_kelas,
        Laki: list.filter((s) => s.jenis_kelamin === 'L').length,
        Perempuan: list.filter((s) => s.jenis_kelamin === 'P').length,
      };
    });
  }, [db.SISWA, visibleClasses]);

  // Chart 2: Kehadiran harian (up to 14 latest recorded dates <= tanggal)
  const dailyAttendanceChart = useMemo(() => {
    const byDate = new Map<string, { Hadir: number; Terlambat: number; TidakHadir: number }>();
    for (const r of periodAbsensi) {
      if (tanggal && r.tanggal > tanggal) continue;
      const item = byDate.get(r.tanggal) || { Hadir: 0, Terlambat: 0, TidakHadir: 0 };
      if (r.status === 'H') item.Hadir++;
      else if (r.status === 'T') item.Terlambat++;
      else item.TidakHadir++;
      byDate.set(r.tanggal, item);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([iso, counts]) => ({
        iso,
        tanggal: formatDateID(iso).slice(0, 5),
        fullDate: formatDateLongID(iso),
        ...counts,
      }));
  }, [periodAbsensi, tanggal]);

  // Chart 3: Persentase absensi donut
  const attendancePieChart = useMemo(() => {
    return PIE_CODES.map((code) => ({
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
        iso,
        tanggal: formatDateID(iso).slice(0, 5),
        fullDate: formatDateLongID(iso),
        RataRata: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
      }));
  }, [allowedClassIds, db.NILAI_ASAS, db.NILAI_HARIAN, db.NILAI_PSAT, db.NILAI_TUGAS, kelasId, semester, tahun]);

  // Per-class average map (reused by Chart 5 & bottom class snapshot table)
  const classScoreAverageMap = useMemo(() => {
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

    const avgMap = new Map<string, number>();
    perClass.forEach((vals, idKls) => {
      if (vals.length > 0) {
        avgMap.set(idKls, Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10);
      }
    });
    return avgMap;
  }, [allowedClassIds, db.NILAI_ASAS, db.NILAI_HARIAN, db.NILAI_PSAT, db.NILAI_TUGAS, semester, tahun]);

  // Chart 5: Perbandingan rata-rata nilai antarkelas
  const classGradeChart = useMemo(() => {
    return visibleClasses
      .map((k) => ({
        id_kelas: k.id_kelas,
        kelas: k.nama_kelas,
        RataRata: classScoreAverageMap.get(k.id_kelas) ?? 0,
      }))
      .filter((d) => d.RataRata > 0);
  }, [classScoreAverageMap, visibleClasses]);

  const highestClassScore = useMemo(
    () => classGradeChart.reduce((max, item) => (item.RataRata > max ? item.RataRata : max), 0),
    [classGradeChart]
  );

  // Chart 6: Statistik jumlah guru dan siswa
  const teacherStudentChart = useMemo(() => {
    const allActiveStudents = db.SISWA.filter((s) => s.status === 'Aktif');
    return [
      {
        kelompok: 'Guru Aktif',
        Laki: activeTeacherGender.laki,
        Perempuan: activeTeacherGender.perempuan,
      },
      {
        kelompok: 'Siswa Aktif',
        Laki: allActiveStudents.filter((s) => s.jenis_kelamin === 'L').length,
        Perempuan: allActiveStudents.filter((s) => s.jenis_kelamin === 'P').length,
      },
    ];
  }, [activeTeacherGender.laki, activeTeacherGender.perempuan, db.SISWA]);

  const teacherStudentRatio =
    activeTeachers.length > 0 && allActiveStudentsCount > 0
      ? `Rasio 1 : ${Math.round(allActiveStudentsCount / activeTeachers.length)}`
      : 'Perbandingan pendidik dan peserta didik aktif';

  // Class snapshot rows (live per-class overview)
  const classSnapshots = useMemo(() => {
    const attendanceByClass = new Map<string, { present: number; total: number }>();
    for (const r of periodAbsensiAllVisible) {
      if (!PIE_CODES.includes(r.status)) continue;
      const entry = attendanceByClass.get(r.id_kelas) || { present: 0, total: 0 };
      entry.total++;
      if (r.status === 'H' || r.status === 'T') entry.present++;
      attendanceByClass.set(r.id_kelas, entry);
    }

    return visibleClasses.map((k) => {
      const students = db.SISWA.filter((s) => s.id_kelas === k.id_kelas && s.status === 'Aktif');
      const laki = students.filter((s) => s.jenis_kelamin === 'L').length;
      const perempuan = students.filter((s) => s.jenis_kelamin === 'P').length;
      const att = attendanceByClass.get(k.id_kelas);
      const attendancePct =
        att && att.total > 0 ? Math.round((att.present / att.total) * 1000) / 10 : null;
      const avg = classScoreAverageMap.get(k.id_kelas) ?? null;
      return {
        id_kelas: k.id_kelas,
        nama_kelas: k.nama_kelas,
        jurusan: k.jurusan,
        totalSiswa: students.length,
        laki,
        perempuan,
        attendancePct,
        avg,
      };
    });
  }, [classScoreAverageMap, db.SISWA, periodAbsensiAllVisible, visibleClasses]);

  const recentLogs = useMemo(() => {
    return [...db.LOG_AKTIVITAS].slice(-6).reverse();
  }, [db.LOG_AKTIVITAS]);

  // Onboarding guide state (real setup checks for brand new admin databases)
  const isBrandNew =
    db.GURU.length === 0 && db.SISWA.length === 0 && db.KELAS.length === 0 && isAdmin;

  const onboardingSteps = useMemo(() => {
    const schoolDone =
      Boolean(sekolah.npsn.trim()) ||
      (Boolean(sekolah.nama_sekolah.trim()) && sekolah.nama_sekolah !== 'Sekolah Belum Dikonfigurasi');
    return [
      {
        num: '01',
        title: 'Identitas Sekolah',
        desc: 'NPSN, alamat, kepala sekolah, dan logo resmi.',
        page: 'sekolah' as NavPage,
        done: schoolDone,
      },
      {
        num: '02',
        title: 'Kelas & Mapel',
        desc: 'Rombongan belajar, mata pelajaran, dan bobot nilai.',
        page: 'pengaturan' as NavPage,
        done: db.KELAS.length > 0 && db.MATA_PELAJARAN.length > 0,
      },
      {
        num: '03',
        title: 'Data Guru',
        desc: 'Daftar pendidik dan penugasan wali kelas.',
        page: 'guru' as NavPage,
        done: db.GURU.length > 0,
      },
      {
        num: '04',
        title: 'Data Siswa',
        desc: 'Tambah manual atau impor dari Excel dan CSV.',
        page: 'siswa' as NavPage,
        done: db.SISWA.length > 0,
      },
    ];
  }, [db.GURU.length, db.KELAS.length, db.MATA_PELAJARAN.length, db.SISWA.length, sekolah.nama_sekolah, sekolah.npsn]);

  const completedOnboardingCount = onboardingSteps.filter((s) => s.done).length;

  const avgStudentsPerClass =
    visibleClasses.length > 0 && allActiveStudentsCount > 0
      ? Math.round(
          visibleClasses.reduce(
            (sum, k) =>
              sum + db.SISWA.filter((s) => s.id_kelas === k.id_kelas && s.status === 'Aktif').length,
            0
          ) / visibleClasses.length
        )
      : null;

  const institutionalKpis: Array<{
    label: string;
    value: string;
    detail: string;
    icon: typeof Users;
    target?: NavPage;
  }> = [
    {
      label: 'Total Guru Aktif',
      value: activeTeachers.length.toLocaleString('id-ID'),
      detail:
        activeTeachers.length > 0
          ? `${activeTeacherGender.laki} L · ${activeTeacherGender.perempuan} P · dari ${db.GURU.length} terdaftar`
          : `dari ${db.GURU.length} terdaftar`,
      icon: UserCheck,
      target: isAdmin ? 'guru' : undefined,
    },
    {
      label: 'Total Siswa Aktif',
      value: scopedStudents.length.toLocaleString('id-ID'),
      detail:
        scopedStudents.length > 0
          ? `${scopedStudentGender.laki} L · ${scopedStudentGender.perempuan} P · ${selectedClass ? selectedClass.nama_kelas : `dari ${db.SISWA.length}`}`
          : selectedClass
            ? `pada ${selectedClass.nama_kelas}`
            : `dari ${db.SISWA.length} terdaftar`,
      icon: GraduationCap,
      target: 'siswa',
    },
    {
      label: 'Rombongan Belajar',
      value: visibleClasses.length.toLocaleString('id-ID'),
      detail:
        avgStudentsPerClass !== null
          ? `Rata-rata ~${avgStudentsPerClass} siswa per kelas`
          : `${sekolah.jenjang} ${sekolah.status_sekolah}`,
      icon: Layers,
      target: isAdmin || isWaliKelas ? 'kelas' : 'pengaturan',
    },
    {
      label: 'Mata Pelajaran',
      value: activeSubjects.length.toLocaleString('id-ID'),
      detail: `${sekolah.jenjang} ${sekolah.status_sekolah} · Kurikulum aktif`,
      icon: BookOpen,
      target: 'pengaturan',
    },
  ];

  const quickLinks: Array<{ label: string; icon: typeof ClipboardCheck; page: NavPage }> = [
    { label: 'Input Penilaian', icon: BookOpen, page: 'penilaian' },
    { label: 'Perangkat Ajar', icon: FileText, page: 'perangkat' },
    { label: 'Data Siswa', icon: Users, page: 'siswa' },
    { label: 'Pusat Laporan', icon: FileSpreadsheet, page: 'laporan' },
    ...(isAdmin ? [{ label: 'Identitas Sekolah', icon: Building2, page: 'sekolah' as NavPage }] : []),
  ];

  const todayStackedSegments = useMemo(
    () =>
      CODES_ORDER.map((code) => ({
        key: code,
        value: todayAbsensiCounts[code],
        color: ATTENDANCE_COLORS[code],
        label: ATTENDANCE_LABELS[code],
      })),
    [todayAbsensiCounts]
  );

  const greeting = getGreetingByHour();
  const displayName = currentUserRecord?.nama_lengkap?.trim();
  const heroHeadline = displayName ? `${greeting}, ${displayName}` : 'Dashboard Akademik';
  const scopeLabel = selectedClass
    ? `Fokus kelas ${selectedClass.nama_kelas}`
    : visibleClasses.length > 0
      ? isAdmin
        ? `Mencakup seluruh ${visibleClasses.length} rombongan belajar aktif`
        : `Mencakup ${visibleClasses.length} kelas ajar dan binaan`
      : 'Belum ada rombongan belajar aktif';

  const showAttendance = chartTab === 'semua' || chartTab === 'kehadiran';
  const showGrades = chartTab === 'semua' || chartTab === 'nilai';
  const showDemographics = chartTab === 'semua' || chartTab === 'demografi';
  const isFocusedTab = chartTab !== 'semua';

  const reveal = (delay = 0) =>
    shouldReduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.24, delay, ease: [0.16, 1, 0.3, 1] as const },
        };

  return (
    <div className="space-y-6 pb-4">
      {/* Editorial Navy Hero Overview */}
      <motion.section
        {...reveal(0)}
        className="relative overflow-hidden rounded-2xl bg-[#0F2744] text-white shadow-sm shadow-[#0F2744]/15"
      >
        {!bannerFailed && (
          <img
            src={campusBannerUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-20 mix-blend-luminosity"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#08172A]/96 via-[#0F2744]/90 to-[#1A4270]/80"
        />
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.06]"
        >
          <defs>
            <pattern id="sag-hero-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path d="M 36 0 L 0 0 0 36" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#sag-hero-grid)" />
        </svg>

        <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-12 lg:items-center lg:gap-0 lg:divide-x lg:divide-white/15">
          {/* Identity & Greeting */}
          <div className="flex items-start gap-4 lg:col-span-7 lg:pr-8">
            <SchoolLogo
              src={logoBlobUrl}
              alt={sekolah.nama_sekolah}
              sizeClass="h-12 w-12 sm:h-14 sm:w-14"
              className="mt-0.5 rounded-xl border-white/25 bg-white shadow-xs"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-sky-200/90">
                Tahun Pelajaran{' '}
                <span className="font-mono font-semibold tabular-nums text-white">{tahun}</span>
                <span aria-hidden="true" className="mx-1.5 text-white/35">
                  ·
                </span>
                Semester {semester}
                <span aria-hidden="true" className="mx-1.5 text-white/35">
                  ·
                </span>
                <span className="tabular-nums">{formatDateLongID(tanggal)}</span>
              </p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white text-balance sm:text-3xl">
                {heroHeadline}
              </h1>
              <p className="mt-1.5 truncate text-xs text-slate-300 sm:text-sm">
                {sekolah.nama_sekolah}
                <span aria-hidden="true" className="mx-1.5 text-white/35">
                  ·
                </span>
                {scopeLabel}
              </p>
            </div>
          </div>

          {/* Focal Academic Outcome Numerals */}
          <div className="grid grid-cols-2 gap-6 border-t border-white/15 pt-5 lg:col-span-5 lg:border-t-0 lg:pt-0 lg:pl-8">
            <div>
              <p className="text-xs font-medium text-slate-300">Persentase Kehadiran</p>
              <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums tracking-tight text-white sm:text-[34px]">
                {periodAttendanceTotals.pct !== null ? `${periodAttendanceTotals.pct.toFixed(1)}%` : '—'}
              </p>
              <div className="mt-2.5">
                <SvgProgressBar
                  percent={periodAttendanceTotals.pct ?? 0}
                  fillColor="#34D399"
                  trackColor="rgba(255,255,255,0.16)"
                  label="Persentase kehadiran semester"
                />
              </div>
              <p className="mt-2 text-[11px] leading-snug text-slate-300/90 tabular-nums">
                {periodAttendanceTotals.total > 0
                  ? `${periodAttendanceTotals.presentCount.toLocaleString('id-ID')} dari ${periodAttendanceTotals.total.toLocaleString('id-ID')} entri hadir`
                  : `Semester ${semester.toLowerCase()} belum tercatat`}
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-300">Rata-rata Nilai</p>
              <p className="mt-1.5 text-3xl font-bold font-mono tabular-nums tracking-tight text-white sm:text-[34px]">
                {averageScore !== null ? formatScore(averageScore) : '—'}
              </p>
              <div className="mt-2.5">
                <SvgProgressBar
                  percent={averageScorePct}
                  fillColor={averageScore !== null && averageScore < kkm ? '#FBBF24' : '#60A5FA'}
                  trackColor="rgba(255,255,255,0.16)"
                  markerPercent={kkmMarkerPct}
                  markerColor="#FDE68A"
                  label="Rata-rata nilai siswa terhadap batas ketuntasan"
                />
              </div>
              <p className="mt-2 text-[11px] leading-snug text-slate-300/90 tabular-nums">
                {scoreDeltaLabel}
              </p>
            </div>
          </div>
        </div>

        {/* Integrated Action Bar */}
        <div className="relative flex flex-wrap items-center justify-between gap-3 border-t border-white/12 bg-[#081628]/55 px-5 py-3 sm:px-7">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setActivePage('absensi')}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-sky-300/60 whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="h-4 w-4" />
              <span>Input Absensi</span>
            </button>
            {quickLinks.map((link) => {
              const Icon = link.icon;
              return (
                <button
                  key={link.page}
                  type="button"
                  onClick={() => setActivePage(link.page)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
                >
                  <Icon className="h-3.5 w-3.5 text-sky-200/80" />
                  <span>{link.label}</span>
                </button>
              );
            })}
          </div>

          <p className="hidden text-xs text-slate-300/85 xl:block whitespace-nowrap shrink-0">
            {isViewingActivePeriod ? (
              <>
                Periode aktif{' '}
                <span className="font-mono font-medium tabular-nums text-white">
                  {sekolah.tahun_pelajaran_aktif}
                </span>
                <span aria-hidden="true" className="mx-1.5 text-white/30">
                  ·
                </span>
                {sekolah.jenjang} {sekolah.status_sekolah}
              </>
            ) : (
              <>
                Periode aktif sekolah{' '}
                <span className="font-mono font-medium tabular-nums text-amber-200">
                  {sekolah.tahun_pelajaran_aktif} ({sekolah.semester_aktif})
                </span>
              </>
            )}
          </p>
        </div>
      </motion.section>

      {/* Filter Controls & Segmented Chart Focus Switcher */}
      <motion.section
        {...reveal(0.03)}
        aria-label="Filter dan tampilan grafik dashboard"
        className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between"
      >
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <select
            aria-label="Filter tahun pelajaran"
            value={tahun}
            onChange={(e) => setTahun(e.target.value)}
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-mono font-medium tabular-nums text-[#0F2744] shadow-[0_1px_2px_rgba(15,39,68,0.03)] transition-colors hover:border-slate-300 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
          >
            {tahunOptions.map((tp) => (
              <option key={tp} value={tp}>
                TA {tp}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter semester"
            value={semester}
            onChange={(e) => setSemester(e.target.value as SemesterType)}
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#0F2744] shadow-[0_1px_2px_rgba(15,39,68,0.03)] transition-colors hover:border-slate-300 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
          >
            <option value="Ganjil">Semester Ganjil</option>
            <option value="Genap">Semester Genap</option>
          </select>

          <select
            aria-label="Filter kelas"
            value={kelasId}
            onChange={(e) => setKelasId(e.target.value)}
            className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-[#0F2744] shadow-[0_1px_2px_rgba(15,39,68,0.03)] transition-colors hover:border-slate-300 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
          >
            <option value="">Semua Kelas</option>
            {visibleClasses.map((k) => (
              <option key={k.id_kelas} value={k.id_kelas}>
                {k.nama_kelas}
              </option>
            ))}
          </select>

          <div className="relative flex items-center">
            <Calendar
              aria-hidden="true"
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400"
            />
            <input
              aria-label="Filter tanggal absensi"
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs font-mono font-medium tabular-nums text-[#0F2744] shadow-[0_1px_2px_rgba(15,39,68,0.03)] transition-colors hover:border-slate-300 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15"
            />
          </div>

          {hasCustomFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="col-span-2 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#2563EB] transition-colors hover:bg-blue-50 sm:col-span-1 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Atur ulang</span>
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Kategori grafik"
          className="inline-flex w-full overflow-x-auto rounded-lg bg-slate-200/75 p-1 sm:w-auto shrink-0"
        >
          {CHART_TABS.map((tab) => {
            const active = chartTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setChartTab(tab.id)}
                className={`min-h-8 flex-1 rounded-md px-3.5 text-xs transition-all sm:flex-none whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white font-semibold text-[#0F2744] shadow-xs'
                    : 'font-medium text-slate-600 hover:text-[#0F2744]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </motion.section>

      {/* First-time Onboarding Guide (real empty database) */}
      {isBrandNew && (
        <motion.section
          {...reveal(0.05)}
          className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,39,68,0.04)]"
        >
          <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5 pb-4 sm:px-6">
            <div>
              <h2 className="text-sm font-bold text-[#0F2744]">
                Langkah awal penyiapan database sekolah
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Penyimpanan offline perangkat siap dipakai. Lengkapi data induk berikut agar
                absensi, penilaian, dan seluruh grafik terisi otomatis.
              </p>
            </div>
            <p className="text-xs font-mono font-semibold tabular-nums text-[#2563EB] whitespace-nowrap shrink-0">
              {completedOnboardingCount} dari {onboardingSteps.length} selesai
            </p>
          </div>
          <SvgProgressBar
            percent={(completedOnboardingCount / onboardingSteps.length) * 100}
            fillColor="#2563EB"
            trackColor="#E2E8F0"
            label="Progres penyiapan awal database sekolah"
            className="h-1 w-full rounded-none"
          />
          <div className="grid divide-y divide-slate-200/80 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {onboardingSteps.map((step) => (
              <button
                key={step.num}
                type="button"
                onClick={() => setActivePage(step.page)}
                className="group flex flex-col justify-between p-5 text-left transition-colors hover:bg-slate-50 sm:p-6"
              >
                <div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-400">
                    {step.num}
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-[#0F2744] group-hover:text-[#2563EB] transition-colors">
                    {step.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{step.desc}</p>
                </div>
                <span
                  className={`mt-4 inline-flex items-center gap-1 text-xs font-semibold ${
                    step.done ? 'text-emerald-700' : 'text-[#2563EB]'
                  }`}
                >
                  {step.done ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Sudah diisi</span>
                    </>
                  ) : (
                    <>
                      <span>Lengkapi sekarang</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </span>
              </button>
            ))}
          </div>
        </motion.section>
      )}

      {/* Primary Institutional KPI Strip */}
      <motion.section
        {...reveal(0.06)}
        aria-label="Ringkasan data induk sekolah"
        className="grid grid-cols-2 divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,39,68,0.04)] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        {institutionalKpis.map((item, idx) => {
          const Icon = item.icon;
          const borderRightMobile = idx % 2 === 0 ? 'border-r border-slate-200/80 lg:border-r-0' : '';
          const inner = (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-[#0F2744] transition-colors group-hover:bg-blue-50 group-hover:text-[#2563EB]">
                  <Icon className="h-4 w-4" />
                </span>
                {item.target && (
                  <ArrowUpRight className="h-4 w-4 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#2563EB]" />
                )}
              </div>
              <p className="mt-4 text-xs font-medium text-slate-500">{item.label}</p>
              <p className="mt-1 text-2xl font-bold font-mono tabular-nums tracking-tight text-[#0F2744] sm:text-3xl">
                {item.value}
              </p>
              <p className="mt-1.5 text-[11px] leading-snug text-slate-500 tabular-nums">
                {item.detail}
              </p>
            </>
          );

          if (item.target) {
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => setActivePage(item.target as NavPage)}
                className={`group flex flex-col text-left p-5 transition-colors hover:bg-slate-50/80 focus:bg-slate-50 focus:outline-none sm:p-6 ${borderRightMobile}`}
              >
                {inner}
              </button>
            );
          }

          return (
            <div key={item.label} className={`flex flex-col p-5 sm:p-6 ${borderRightMobile}`}>
              {inner}
            </div>
          );
        })}
      </motion.section>

      {/* Daily Attendance Pulse */}
      {showAttendance && (
        <motion.section
          {...reveal(0.08)}
          className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,39,68,0.04)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4 sm:px-6">
            <div>
              <h2 className="text-sm font-bold text-[#0F2744]">Ringkasan Kehadiran Harian</h2>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {formatDateLongID(tanggal)}
                <span aria-hidden="true" className="mx-1.5 text-slate-300">
                  ·
                </span>
                {todayAbsensiCounts.total > 0
                  ? `${todayAbsensiCounts.total.toLocaleString('id-ID')} dari ${scopedStudents.length.toLocaleString('id-ID')} siswa aktif tercatat (${todayAbsensiCounts.coverage}%)`
                  : 'Belum ada catatan absensi pada tanggal ini'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('absensi')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-[#2563EB] transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
            >
              <span>Kelola absensi</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 pb-4 sm:px-6">
            <SvgStackedBar
              segments={todayStackedSegments}
              trackColor="#EEF2F6"
              ariaLabel={`Komposisi kehadiran pada ${formatDateID(tanggal)}`}
              className="h-2.5 w-full"
            />
          </div>

          <div className="grid grid-cols-2 divide-y divide-slate-100 border-t border-slate-100 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
            {CODES_ORDER.map((code, idx) => {
              const count = todayAbsensiCounts[code];
              const share =
                todayAbsensiCounts.total > 0
                  ? `${((count / todayAbsensiCounts.total) * 100).toFixed(0)}%`
                  : '—';
              const spanClass =
                idx === CODES_ORDER.length - 1
                  ? 'col-span-2 sm:col-span-1'
                  : idx % 2 === 0
                    ? 'border-r border-slate-100 sm:border-r-0'
                    : '';
              return (
                <div key={code} className={`px-5 py-4 sm:px-6 ${spanClass}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                      <SvgColorSwatch color={ATTENDANCE_COLORS[code]} className="h-2 w-2 shrink-0" />
                      <span>{ATTENDANCE_LABELS[code]}</span>
                    </span>
                    <span className="font-mono text-[11px] font-medium text-slate-400">{code}</span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span
                      className={`text-2xl font-bold font-mono tabular-nums ${ATTENDANCE_TEXT_TONE[code]}`}
                    >
                      {count.toLocaleString('id-ID')}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      {share}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* 6 Interactive Charts — Asymmetric 12-Column Grid */}
      <motion.div {...reveal(0.1)} className="grid gap-6 lg:grid-cols-12">
        {/* Chart 2: Kehadiran Siswa Harian */}
        {showAttendance && (
          <section
            className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,39,68,0.04)] sm:p-6 ${
              isFocusedTab ? 'lg:col-span-7' : 'lg:col-span-8'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F2744]">Kehadiran Siswa Harian</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tren 14 hari pencatatan terakhir hingga {formatDateID(tanggal)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#16A34A" className="h-2 w-2" />
                  <span>Hadir</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#D97706" className="h-2 w-2" />
                  <span>Terlambat</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#DC2626" className="h-2 w-2" />
                  <span>S / I / A</span>
                </span>
              </div>
            </div>

            <div className={`mt-5 w-full ${isFocusedTab ? 'h-72 sm:h-80' : 'h-68'}`}>
              {dailyAttendanceChart.length === 0 ? (
                <ChartEmptyState
                  icon={CalendarCheck2}
                  title="Belum ada riwayat absensi"
                  description="Mulai catat kehadiran siswa agar tren 14 hari terakhir terlihat otomatis di grafik ini."
                  actionLabel="Input absensi"
                  onAction={() => setActivePage('absensi')}
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={dailyAttendanceChart}
                    margin={{ top: 8, right: 10, left: -18, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="sagGradHadir" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#16A34A" stopOpacity={0.24} />
                        <stop offset="100%" stopColor="#16A34A" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="sagGradTelat" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D97706" stopOpacity={0.2} />
                        <stop offset="100%" stopColor="#D97706" stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id="sagGradAbsen" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#DC2626" stopOpacity={0.18} />
                        <stop offset="100%" stopColor="#DC2626" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="tanggal"
                      axisLine={false}
                      tickLine={false}
                      dy={8}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                    />
                    <Tooltip
                      content={
                        <DashboardChartTooltip
                          valueSuffix=" siswa"
                          formatLabel={(lbl, raw) =>
                            typeof raw?.fullDate === 'string' ? raw.fullDate : lbl
                          }
                        />
                      }
                    />
                    <Area
                      type="monotone"
                      dataKey="Hadir"
                      name="Hadir"
                      stroke="#16A34A"
                      fill="url(#sagGradHadir)"
                      strokeWidth={2.25}
                      activeDot={{ r: 4.5, strokeWidth: 2, stroke: '#FFFFFF' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="Terlambat"
                      name="Terlambat"
                      stroke="#D97706"
                      fill="url(#sagGradTelat)"
                      strokeWidth={2}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: '#FFFFFF' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="TidakHadir"
                      name="S / I / A"
                      stroke="#DC2626"
                      fill="url(#sagGradAbsen)"
                      strokeWidth={2}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: '#FFFFFF' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        )}

        {/* Chart 3: Persentase Absensi Semester */}
        {showAttendance && (
          <section
            className={`flex flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,39,68,0.04)] sm:p-6 ${
              isFocusedTab ? 'lg:col-span-5' : 'lg:col-span-4'
            }`}
          >
            <div>
              <h2 className="text-sm font-bold text-[#0F2744]">Persentase Absensi Semester</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Proporsi status pada semester {semester.toLowerCase()} TA {tahun}
              </p>
            </div>

            {attendancePieChart.length === 0 ? (
              <div className="mt-5 flex-1">
                <ChartEmptyState
                  icon={ClipboardCheck}
                  title="Belum ada data semester"
                  description="Distribusi Hadir, Sakit, Izin, Alpa, dan Terlambat muncul setelah absensi disimpan."
                />
              </div>
            ) : (
              <div className="mt-4 flex flex-1 flex-col justify-between gap-4">
                <div className="relative mx-auto h-44 w-full max-w-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={attendancePieChart}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={56}
                        outerRadius={78}
                        paddingAngle={2.5}
                        stroke="none"
                      >
                        {attendancePieChart.map((entry) => (
                          <Cell key={entry.code} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<DashboardChartTooltip valueSuffix=" entri" />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-xl font-bold font-mono tabular-nums text-[#0F2744]">
                      {periodAttendanceTotals.pct !== null
                        ? `${periodAttendanceTotals.pct.toFixed(1)}%`
                        : '0%'}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {periodAttendanceTotals.total.toLocaleString('id-ID')} entri
                    </span>
                  </div>
                </div>

                <ul className="divide-y divide-slate-100 text-xs">
                  {PIE_CODES.map((code) => {
                    const count = periodAttendanceTotals[code];
                    const pctNum =
                      periodAttendanceTotals.total > 0
                        ? (count / periodAttendanceTotals.total) * 100
                        : 0;
                    return (
                      <li key={code} className="py-2 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                            <SvgColorSwatch color={ATTENDANCE_COLORS[code]} className="h-2 w-2" />
                            <span>{ATTENDANCE_LABELS[code]}</span>
                          </span>
                          <span className="font-mono tabular-nums text-[#0F2744]">
                            <span className="font-semibold">{count.toLocaleString('id-ID')}</span>
                            <span className="ml-1.5 text-slate-400">{pctNum.toFixed(1)}%</span>
                          </span>
                        </div>
                        <div className="mt-1">
                          <SvgProgressBar
                            percent={pctNum}
                            fillColor={ATTENDANCE_COLORS[code]}
                            trackColor="#F1F5F9"
                            label={`Proporsi ${ATTENDANCE_LABELS[code]}`}
                            className="h-1 w-full"
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Chart 4: Perkembangan Nilai Siswa */}
        {showGrades && (
          <section
            className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,39,68,0.04)] sm:p-6 ${
              isFocusedTab ? 'lg:col-span-6' : 'lg:col-span-7'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F2744]">Perkembangan Nilai Siswa</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Rata-rata seluruh komponen berdasarkan tanggal penilaian
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#2563EB" className="h-2 w-2" />
                  <span>Rata-rata</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-amber-700">
                  <SvgColorSwatch color="#D97706" className="h-2 w-2" />
                  <span>
                    {kkmTerm} {kkm}
                  </span>
                </span>
              </div>
            </div>

            <div className={`mt-5 w-full ${isFocusedTab ? 'h-72 sm:h-80' : 'h-64'}`}>
              {gradeTrendChart.length === 0 ? (
                <ChartEmptyState
                  icon={TrendingUp}
                  title="Belum ada nilai tersimpan"
                  description="Tambahkan nilai harian, tugas, PSAT, atau ASAS untuk memantau tren perkembangan nilai."
                  actionLabel="Input penilaian"
                  onAction={() => setActivePage('penilaian')}
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={gradeTrendChart}
                    margin={{ top: 10, right: 12, left: -18, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="sagGradNilai" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2563EB" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="#2563EB" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="tanggal"
                      axisLine={false}
                      tickLine={false}
                      dy={8}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                    />
                    <YAxis
                      domain={[settings.grading.nilaiMin, settings.grading.nilaiMax]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                    />
                    <Tooltip
                      content={
                        <DashboardChartTooltip
                          formatLabel={(lbl, raw) =>
                            typeof raw?.fullDate === 'string' ? raw.fullDate : lbl
                          }
                        />
                      }
                    />
                    <ReferenceLine
                      y={kkm}
                      stroke="#D97706"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                    />
                    <Area
                      type="monotone"
                      dataKey="RataRata"
                      name="Rata-rata Nilai"
                      stroke="#2563EB"
                      fill="url(#sagGradNilai)"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 1.5 }}
                      activeDot={{ r: 5, fill: '#1D4ED8', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        )}

        {/* Chart 5: Perbandingan Nilai Antarkelas */}
        {showGrades && (
          <section
            className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,39,68,0.04)] sm:p-6 ${
              isFocusedTab ? 'lg:col-span-6' : 'lg:col-span-5'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F2744]">Perbandingan Nilai Antarkelas</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Garis putus menunjukkan batas {kkmTerm}{' '}
                  <span className="font-mono tabular-nums">{kkm}</span>
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#0F2744" className="h-2 w-2" />
                  <span>Tuntas</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#D97706" className="h-2 w-2" />
                  <span>Di bawah</span>
                </span>
              </div>
            </div>

            <div className={`mt-5 w-full ${isFocusedTab ? 'h-72 sm:h-80' : 'h-64'}`}>
              {classGradeChart.length === 0 ? (
                <ChartEmptyState
                  icon={BarChart3}
                  title="Belum ada pembanding kelas"
                  description="Grafik perbandingan akan aktif setelah minimal satu kelas memiliki catatan nilai."
                  actionLabel="Buka penilaian"
                  onAction={() => setActivePage('penilaian')}
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={classGradeChart}
                    margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="kelas"
                      axisLine={false}
                      tickLine={false}
                      dy={8}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      domain={[settings.grading.nilaiMin, settings.grading.nilaiMax]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                    />
                    <Tooltip content={<DashboardChartTooltip labelPrefix="Kelas " />} />
                    <ReferenceLine
                      y={kkm}
                      stroke="#D97706"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                    />
                    <Bar dataKey="RataRata" name="Rata-rata" radius={[6, 6, 0, 0]} maxBarSize={38}>
                      {classGradeChart.map((entry) => {
                        const color =
                          entry.RataRata < kkm
                            ? '#D97706'
                            : entry.RataRata === highestClassScore && classGradeChart.length > 1
                              ? '#2563EB'
                              : '#0F2744';
                        return <Cell key={entry.id_kelas} fill={color} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        )}

        {/* Chart 1: Jumlah Siswa per Kelas */}
        {showDemographics && (
          <section
            className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,39,68,0.04)] sm:p-6 ${
              isFocusedTab ? 'lg:col-span-7' : 'lg:col-span-7'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F2744]">Jumlah Siswa per Kelas</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Sebaran peserta didik aktif berdasarkan jenis kelamin
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#0F2744" className="h-2 w-2" />
                  <span>Laki-laki</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#3B82F6" className="h-2 w-2" />
                  <span>Perempuan</span>
                </span>
              </div>
            </div>

            <div className={`mt-5 w-full ${isFocusedTab ? 'h-72 sm:h-80' : 'h-64'}`}>
              {studentsPerClassChart.length === 0 ? (
                <ChartEmptyState
                  icon={Users}
                  title="Belum ada kelas aktif"
                  description="Tambahkan rombongan belajar dan siswa aktif untuk melihat sebaran tiap kelas."
                  actionLabel="Kelola siswa"
                  onAction={() => setActivePage('siswa')}
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={studentsPerClassChart}
                    margin={{ top: 8, right: 10, left: -18, bottom: 0 }}
                    barGap={4}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="kelas"
                      axisLine={false}
                      tickLine={false}
                      dy={8}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                    />
                    <Tooltip
                      content={<DashboardChartTooltip labelPrefix="Kelas " valueSuffix=" siswa" />}
                    />
                    <Bar dataKey="Laki" name="Laki-laki" fill="#0F2744" radius={[5, 5, 0, 0]} maxBarSize={26} />
                    <Bar
                      dataKey="Perempuan"
                      name="Perempuan"
                      fill="#3B82F6"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={26}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        )}

        {/* Chart 6: Statistik Jumlah Guru dan Siswa */}
        {showDemographics && (
          <section
            className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,39,68,0.04)] sm:p-6 ${
              isFocusedTab ? 'lg:col-span-5' : 'lg:col-span-5'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F2744]">Statistik Guru dan Siswa</h2>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{teacherStudentRatio}</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#0F2744" className="h-2 w-2" />
                  <span>Laki-laki</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <SvgColorSwatch color="#60A5FA" className="h-2 w-2" />
                  <span>Perempuan</span>
                </span>
              </div>
            </div>

            <div className={`mt-5 w-full ${isFocusedTab ? 'h-72 sm:h-80' : 'h-64'}`}>
              {activeTeachers.length === 0 && db.SISWA.length === 0 ? (
                <ChartEmptyState
                  icon={GraduationCap}
                  title="Belum ada data pendidik & siswa"
                  description="Perbandingan jumlah guru dan siswa aktif akan ditampilkan setelah data tersimpan."
                  actionLabel={isAdmin ? 'Data guru' : 'Data siswa'}
                  onAction={() => setActivePage(isAdmin ? 'guru' : 'siswa')}
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={teacherStudentChart}
                    margin={{ top: 8, right: 10, left: -18, bottom: 0 }}
                    barGap={8}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="kelompok"
                      axisLine={false}
                      tickLine={false}
                      dy={8}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: '#64748B', fontFamily: 'IBM Plex Mono, monospace' }}
                    />
                    <Tooltip content={<DashboardChartTooltip valueSuffix=" orang" />} />
                    <Bar dataKey="Laki" name="Laki-laki" fill="#0F2744" radius={[6, 6, 0, 0]} maxBarSize={40} />
                    <Bar
                      dataKey="Perempuan"
                      name="Perempuan"
                      fill="#60A5FA"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={40}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
        )}
      </motion.div>

      {/* Bottom Operational Split: Per-Class Snapshot & Recent Activity */}
      <motion.div {...reveal(0.12)} className="grid gap-6 lg:grid-cols-12">
        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,39,68,0.04)] lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-sm font-bold text-[#0F2744]">Ringkasan per Kelas</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {kelasId
                  ? 'Klik baris aktif untuk kembali menampilkan seluruh kelas'
                  : 'Klik salah satu baris untuk memfokuskan filter dashboard'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('laporan')}
              className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0"
            >
              <span>Pusat laporan</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {classSnapshots.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-slate-500">
              Belum ada rombongan belajar aktif untuk ditampilkan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500">
                    <th className="py-2.5 pr-3 pl-5 font-medium sm:pl-6">Kelas</th>
                    <th className="px-3 py-2.5 text-right font-medium">Siswa</th>
                    <th className="px-3 py-2.5 text-right font-medium">Kehadiran</th>
                    <th className="px-3 py-2.5 text-right font-medium">Rata-rata</th>
                    <th className="py-2.5 pr-5 pl-3 text-right font-medium sm:pr-6">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classSnapshots.slice(0, 8).map((row) => {
                    const isSelected = kelasId === row.id_kelas;
                    const statusText =
                      row.avg === null
                        ? 'Belum dinilai'
                        : row.avg >= kkm
                          ? 'Tuntas'
                          : `Di bawah ${kkmTerm}`;
                    const statusTone =
                      row.avg === null
                        ? 'text-slate-400'
                        : row.avg >= kkm
                          ? 'text-emerald-700 font-medium'
                          : 'text-amber-700 font-medium';
                    return (
                      <tr
                        key={row.id_kelas}
                        tabIndex={0}
                        onClick={() => setKelasId(isSelected ? '' : row.id_kelas)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setKelasId(isSelected ? '' : row.id_kelas);
                          }
                        }}
                        className={`cursor-pointer transition-colors focus:bg-blue-50/70 focus:outline-none ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 pr-3 pl-5 sm:pl-6 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              isSelected ? 'text-[#2563EB]' : 'text-[#0F2744]'
                            }`}
                          >
                            {row.nama_kelas}
                          </span>
                          {row.jurusan && (
                            <span className="ml-2 hidden text-[11px] text-slate-400 sm:inline">
                              {row.jurusan}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-[#0F2744] whitespace-nowrap">
                          <span className="font-medium">{row.totalSiswa}</span>
                          <span className="ml-1.5 hidden text-[11px] text-slate-400 md:inline">
                            {row.laki}L/{row.perempuan}P
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {row.attendancePct !== null ? `${row.attendancePct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[#0F2744] whitespace-nowrap">
                          {row.avg !== null ? formatScore(row.avg) : '—'}
                        </td>
                        <td className={`py-3 pr-5 pl-3 text-right sm:pr-6 whitespace-nowrap ${statusTone}`}>
                          {statusText}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {classSnapshots.length > 8 && (
                <div className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500 sm:px-6">
                  Menampilkan 8 dari {classSnapshots.length} kelas aktif. Gunakan filter kelas di
                  atas untuk melihat kelas lainnya.
                </div>
              )}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,39,68,0.04)] lg:col-span-5">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <h2 className="text-sm font-bold text-[#0F2744]">Aktivitas Terkini</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Catatan perubahan terakhir yang tersimpan di perangkat ini
            </p>
          </div>

          {recentLogs.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-slate-500">
              Belum ada riwayat aktivitas tercatat.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentLogs.map((log) => (
                <li key={log.id_log} className="px-5 py-3.5 sm:px-6">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs font-medium leading-snug text-[#0F2744]">
                      {log.aktivitas}
                    </p>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                      {log.waktu ? log.waktu.slice(0, 5) : ''}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-slate-500 tabular-nums">
                    {log.modul}
                    {log.nama_pengguna ? (
                      <>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">
                          ·
                        </span>
                        {log.nama_pengguna}
                      </>
                    ) : null}
                    {log.tanggal ? (
                      <>
                        <span aria-hidden="true" className="mx-1.5 text-slate-300">
                          ·
                        </span>
                        {formatDateID(log.tanggal)}
                      </>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </motion.div>
    </div>
  );
};
