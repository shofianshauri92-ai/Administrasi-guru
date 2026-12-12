import React, { useMemo, useState } from 'react';
import { Download, Eye, EyeOff, FileDown, Printer } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { AttendanceCode, SemesterType } from '../../types';
import { exportReportToPDF, exportRowsToExcel } from '../../lib/exportUtils';
import {
  ATTENDANCE_LABELS,
  calculateWeightedFinal,
  formatDateID,
  formatDateLongID,
  formatSchoolAddress,
  formatScore,
  getMonthNameID,
  getPredicate,
  parseNumber,
  todayISO,
} from '../../lib/utils';
import { SchoolLogo } from '../ui/SchoolLogo';

type ReportId =
  | 'abs_harian'
  | 'abs_mingguan'
  | 'abs_bulanan'
  | 'abs_semester'
  | 'abs_kelas'
  | 'abs_siswa'
  | 'abs_terlambat'
  | 'abs_sering_alpa'
  | 'nil_harian'
  | 'nil_tugas'
  | 'nil_psat'
  | 'nil_asas'
  | 'nil_rekap'
  | 'nil_siswa'
  | 'nil_kelas'
  | 'nil_mapel'
  | 'nil_belum_tuntas';

const REPORT_CATALOG: Array<{
  group: 'Laporan Absensi' | 'Laporan Nilai';
  items: Array<{ id: ReportId; label: string; defaultOrientation: 'portrait' | 'landscape' }>;
}> = [
  {
    group: 'Laporan Absensi',
    items: [
      { id: 'abs_harian', label: 'Absensi Harian', defaultOrientation: 'portrait' },
      { id: 'abs_mingguan', label: 'Absensi Mingguan', defaultOrientation: 'portrait' },
      { id: 'abs_bulanan', label: 'Absensi Bulanan', defaultOrientation: 'portrait' },
      { id: 'abs_semester', label: 'Absensi Semester', defaultOrientation: 'portrait' },
      { id: 'abs_kelas', label: 'Absensi Per Kelas', defaultOrientation: 'portrait' },
      { id: 'abs_siswa', label: 'Absensi Per Siswa', defaultOrientation: 'portrait' },
      { id: 'abs_terlambat', label: 'Laporan Keterlambatan', defaultOrientation: 'portrait' },
      { id: 'abs_sering_alpa', label: 'Siswa Sering Alpa', defaultOrientation: 'portrait' },
    ],
  },
  {
    group: 'Laporan Nilai',
    items: [
      { id: 'nil_harian', label: 'Nilai Harian', defaultOrientation: 'landscape' },
      { id: 'nil_tugas', label: 'Nilai Tugas', defaultOrientation: 'landscape' },
      { id: 'nil_psat', label: 'Nilai PSAT', defaultOrientation: 'portrait' },
      { id: 'nil_asas', label: 'Nilai ASAS', defaultOrientation: 'portrait' },
      { id: 'nil_rekap', label: 'Rekap Nilai Akhir', defaultOrientation: 'landscape' },
      { id: 'nil_siswa', label: 'Nilai Per Siswa', defaultOrientation: 'landscape' },
      { id: 'nil_kelas', label: 'Nilai Per Kelas', defaultOrientation: 'landscape' },
      { id: 'nil_mapel', label: 'Nilai Per Mata Pelajaran', defaultOrientation: 'landscape' },
      { id: 'nil_belum_tuntas', label: 'Siswa Belum Tuntas', defaultOrientation: 'landscape' },
    ],
  },
];

const CODES: AttendanceCode[] = ['H', 'S', 'I', 'A', 'T'];

export const LaporanPage: React.FC = () => {
  const {
    db,
    sekolah,
    settings,
    logoBlobUrl,
    currentUserRecord,
    allowedClassIds,
    allowedSubjectIds,
    pushToast,
  } = useApp();

  const [reportId, setReportId] = useState<ReportId>('abs_harian');
  const [tahun, setTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [semester, setSemester] = useState<SemesterType>(sekolah.semester_aktif);
  const [kelasId, setKelasId] = useState('');
  const [mapelId, setMapelId] = useState('');
  const [guruId, setGuruId] = useState('');
  const [siswaId, setSiswaId] = useState('');
  const [tglMulai, setTglMulai] = useState(todayISO());
  const [tglSelesai, setTglSelesai] = useState(todayISO());
  const [bulan, setBulan] = useState(() => todayISO().slice(0, 7));
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(
    settings.report.orientasiDefault
  );
  const [showPreview, setShowPreview] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);

  const visibleClasses = useMemo(
    () =>
      db.KELAS.filter(
        (k) => k.status === 'Aktif' && (allowedClassIds === null || allowedClassIds.includes(k.id_kelas))
      ).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true })),
    [allowedClassIds, db.KELAS]
  );

  const visibleSubjects = useMemo(
    () =>
      db.MATA_PELAJARAN.filter(
        (m) => m.status === 'Aktif' && (allowedSubjectIds === null || allowedSubjectIds.includes(m.id_mapel))
      ).sort((a, b) => a.nama_mapel.localeCompare(b.nama_mapel, 'id')),
    [allowedSubjectIds, db.MATA_PELAJARAN]
  );

  const visibleStudents = useMemo(
    () =>
      db.SISWA.filter((s) => {
        if (allowedClassIds !== null && !allowedClassIds.includes(s.id_kelas)) return false;
        if (kelasId && s.id_kelas !== kelasId) return false;
        return true;
      }).sort((a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')),
    [allowedClassIds, db.SISWA, kelasId]
  );

  const kelasMap = useMemo(() => new Map(db.KELAS.map((k) => [k.id_kelas, k.nama_kelas])), [db.KELAS]);
  const mapelMap = useMemo(() => new Map(db.MATA_PELAJARAN.map((m) => [m.id_mapel, m])), [db.MATA_PELAJARAN]);
  const guruMap = useMemo(() => new Map(db.GURU.map((g) => [g.id_guru, g])), [db.GURU]);
  const siswaMap = useMemo(() => new Map(db.SISWA.map((s) => [s.id_siswa, s])), [db.SISWA]);

  const handleSelectReport = (id: ReportId, defaultOri: 'portrait' | 'landscape') => {
    setReportId(id);
    setOrientation(defaultOri);
    if (id === 'abs_mingguan') {
      const end = new Date();
      const start = new Date();
      start.setDate(end.getDate() - 6);
      setTglMulai(start.toISOString().slice(0, 10));
      setTglSelesai(end.toISOString().slice(0, 10));
    }
  };

  // Build dynamic report dataset
  const report = useMemo(() => {
    const gc = settings.grading;
    const isAbs = reportId.startsWith('abs_');
    const selectedKelasName = kelasId ? kelasMap.get(kelasId) || '' : 'Semua Kelas';
    const selectedMapelObj = mapelId ? mapelMap.get(mapelId) : undefined;
    const selectedGuruObj = guruId ? guruMap.get(guruId) : undefined;

    let title = '';
    let period = `Tahun Pelajaran ${tahun} · Semester ${semester}`;
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let summaryLines: string[] = [];

    if (isAbs) {
      const base = db.ABSENSI.filter((a) => {
        if (allowedClassIds !== null && !allowedClassIds.includes(a.id_kelas)) return false;
        if (a.tahun_pelajaran !== tahun || a.semester !== semester) return false;
        if (kelasId && a.id_kelas !== kelasId) return false;
        if (siswaId && reportId === 'abs_siswa' && a.id_siswa !== siswaId) return false;
        if (reportId === 'abs_harian' && a.tanggal !== tglMulai) return false;
        if (reportId === 'abs_mingguan' && (a.tanggal < tglMulai || a.tanggal > tglSelesai)) return false;
        if (reportId === 'abs_bulanan' && bulan && !a.tanggal.startsWith(bulan)) return false;
        return true;
      });

      if (reportId === 'abs_harian') {
        title = 'Laporan Absensi Harian Siswa';
        period = `Tanggal ${formatDateID(tglMulai)}`;
        headers = ['No', 'NIS', 'Nama Siswa', 'Kelas', 'Status', 'Keterangan'];
        rows = base
          .sort((a, b) =>
            (kelasMap.get(a.id_kelas) || '').localeCompare(kelasMap.get(b.id_kelas) || '') ||
            (siswaMap.get(a.id_siswa)?.nama_lengkap || '').localeCompare(
              siswaMap.get(b.id_siswa)?.nama_lengkap || ''
            )
          )
          .map((a, i) => {
            const s = siswaMap.get(a.id_siswa);
            return [
              i + 1,
              s?.nis || '-',
              s?.nama_lengkap || a.id_siswa,
              kelasMap.get(a.id_kelas) || '-',
              `${a.status} (${ATTENDANCE_LABELS[a.status] || a.status})`,
              a.keterangan || '-',
            ];
          });
      } else if (reportId === 'abs_terlambat') {
        title = 'Laporan Keterlambatan Siswa';
        headers = ['No', 'Tanggal', 'NIS', 'Nama Siswa', 'Kelas', 'Keterangan'];
        rows = base
          .filter((a) => a.status === 'T')
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
          .map((a, i) => {
            const s = siswaMap.get(a.id_siswa);
            return [
              i + 1,
              formatDateID(a.tanggal),
              s?.nis || '-',
              s?.nama_lengkap || a.id_siswa,
              kelasMap.get(a.id_kelas) || '-',
              a.keterangan || '-',
            ];
          });
      } else if (reportId === 'abs_siswa') {
        const target = siswaMap.get(siswaId);
        title = `Laporan Absensi Per Siswa${target ? ` — ${target.nama_lengkap}` : ''}`;
        headers = ['No', 'Tanggal', 'Kelas', 'Status', 'Keterangan'];
        rows = base
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
          .map((a, i) => [
            i + 1,
            formatDateID(a.tanggal),
            kelasMap.get(a.id_kelas) || '-',
            `${a.status} (${ATTENDANCE_LABELS[a.status] || a.status})`,
            a.keterangan || '-',
          ]);
      } else if (reportId === 'abs_kelas') {
        title = 'Laporan Rekap Absensi Per Kelas';
        headers = ['No', 'Kelas', 'H', 'S', 'I', 'A', 'T', 'Total', 'Kehadiran (%)'];
        rows = visibleClasses
          .filter((k) => !kelasId || k.id_kelas === kelasId)
          .map((k, i) => {
            const list = base.filter((a) => a.id_kelas === k.id_kelas);
            const c: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
            list.forEach((a) => {
              if (CODES.includes(a.status)) c[a.status]++;
            });
            const tot = list.length;
            const pct = tot ? `${(((c.H + c.T) / tot) * 100).toFixed(1)}%` : '-';
            return [i + 1, k.nama_kelas, c.H, c.S, c.I, c.A, c.T, tot, pct];
          });
      } else {
        // mingguan, bulanan, semester, sering_alpa
        title =
          reportId === 'abs_mingguan'
            ? 'Laporan Absensi Mingguan'
            : reportId === 'abs_bulanan'
            ? 'Laporan Absensi Bulanan'
            : reportId === 'abs_sering_alpa'
            ? `Daftar Siswa Sering Alpa (≥ ${settings.report.ambangSeringAlpa} kali)`
            : 'Laporan Absensi Semester';
        if (reportId === 'abs_mingguan') {
          period = `${formatDateID(tglMulai)} s.d. ${formatDateID(tglSelesai)}`;
        } else if (reportId === 'abs_bulanan' && bulan) {
          period = `${getMonthNameID(Number(bulan.split('-')[1]))} ${bulan.split('-')[0]}`;
        }
        headers = ['No', 'NIS', 'Nama Siswa', 'Kelas', 'H', 'S', 'I', 'A', 'T', 'Kehadiran (%)'];
        const countsMap = new Map<string, Record<AttendanceCode, number>>();
        base.forEach((a) => {
          const c = countsMap.get(a.id_siswa) || { H: 0, S: 0, I: 0, A: 0, T: 0 };
          if (CODES.includes(a.status)) c[a.status]++;
          countsMap.set(a.id_siswa, c);
        });
        const items = visibleStudents
          .filter((s) => s.status === 'Aktif' || countsMap.has(s.id_siswa))
          .map((s) => {
            const c = countsMap.get(s.id_siswa) || { H: 0, S: 0, I: 0, A: 0, T: 0 };
            const tot = c.H + c.S + c.I + c.A + c.T;
            const pct = tot ? `${(((c.H + c.T) / tot) * 100).toFixed(1)}%` : '-';
            return { s, ...c, tot, pct };
          })
          .filter((x) =>
            reportId === 'abs_sering_alpa' ? x.A >= (settings.report.ambangSeringAlpa || 3) : true
          );
        rows = items.map((x, i) => [
          i + 1,
          x.s.nis || '-',
          x.s.nama_lengkap,
          kelasMap.get(x.s.id_kelas) || '-',
          x.H,
          x.S,
          x.I,
          x.A,
          x.T,
          x.pct,
        ]);
      }

      const totals: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, T: 0 };
      base.forEach((a) => {
        if (CODES.includes(a.status)) totals[a.status]++;
      });
      summaryLines = [
        `Total Catatan: ${base.length}  (Hadir: ${totals.H}, Sakit: ${totals.S}, Izin: ${totals.I}, Alpa: ${totals.A}, Terlambat: ${totals.T})`,
      ];
    } else {
      // Grade reports
      const matchGrade = (r: {
        tahun_pelajaran: string;
        semester: string;
        id_kelas: string;
        id_mapel: string;
        id_guru?: string;
        id_siswa: string;
        tanggal?: string;
      }) => {
        if (r.tahun_pelajaran !== tahun || r.semester !== semester) return false;
        if (allowedClassIds !== null && !allowedClassIds.includes(r.id_kelas)) return false;
        if (allowedSubjectIds !== null && !allowedSubjectIds.includes(r.id_mapel)) return false;
        if (kelasId && r.id_kelas !== kelasId) return false;
        if (mapelId && r.id_mapel !== mapelId) return false;
        if (guruId && r.id_guru && r.id_guru !== guruId) return false;
        if (siswaId && reportId === 'nil_siswa' && r.id_siswa !== siswaId) return false;
        return true;
      };

      if (reportId === 'nil_harian' || reportId === 'nil_tugas') {
        title = reportId === 'nil_harian' ? 'Laporan Nilai Harian' : 'Laporan Nilai Tugas';
        headers = [
          'No',
          'Tanggal',
          'NIS',
          'Nama Siswa',
          'Kelas',
          'Mata Pelajaran',
          reportId === 'nil_harian' ? 'Materi / Kompetensi' : 'Nama Tugas',
          'Nilai',
        ];
        const source =
          reportId === 'nil_harian'
            ? db.NILAI_HARIAN.filter(matchGrade).map((r) => ({ ...r, label: r.materi }))
            : db.NILAI_TUGAS.filter(matchGrade).map((r) => ({ ...r, label: r.nama_tugas }));
        rows = source
          .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
          .map((r, i) => {
            const s = siswaMap.get(r.id_siswa);
            return [
              i + 1,
              formatDateID(r.tanggal),
              s?.nis || '-',
              s?.nama_lengkap || r.id_siswa,
              kelasMap.get(r.id_kelas) || '-',
              mapelMap.get(r.id_mapel)?.nama_mapel || r.id_mapel,
              r.label,
              r.nilai,
            ];
          });
      } else if (reportId === 'nil_psat' || reportId === 'nil_asas') {
        title = reportId === 'nil_psat' ? `Laporan Nilai ${gc.labelPsat}` : `Laporan Nilai ${gc.labelAsas}`;
        headers = ['No', 'Tanggal', 'NIS', 'Nama Siswa', 'Kelas', 'Mata Pelajaran', 'Nilai', 'Catatan'];
        const source = (reportId === 'nil_psat' ? db.NILAI_PSAT : db.NILAI_ASAS).filter(matchGrade);
        rows = source.map((r, i) => {
          const s = siswaMap.get(r.id_siswa);
          return [
            i + 1,
            formatDateID(r.tanggal),
            s?.nis || '-',
            s?.nama_lengkap || r.id_siswa,
            kelasMap.get(r.id_kelas) || '-',
            mapelMap.get(r.id_mapel)?.nama_mapel || r.id_mapel,
            r.nilai,
            r.catatan || '-',
          ];
        });
      } else {
        // Live computed recap tuples (kelas, mapel, siswa)
        const mapKey = new Map<
          string,
          { id_kelas: string; id_mapel: string; id_siswa: string; h: number[]; t: number[]; p: number | null; a: number | null; l: number | null }
        >();
        const ensure = (id_kelas: string, id_mapel: string, id_siswa: string) => {
          const k = `${id_kelas}|${id_mapel}|${id_siswa}`;
          let item = mapKey.get(k);
          if (!item) {
            item = { id_kelas, id_mapel, id_siswa, h: [], t: [], p: null, a: null, l: null };
            mapKey.set(k, item);
          }
          return item;
        };
        db.NILAI_HARIAN.filter(matchGrade).forEach((r) => {
          const v = parseNumber(r.nilai);
          if (v !== null) ensure(r.id_kelas, r.id_mapel, r.id_siswa).h.push(v);
        });
        db.NILAI_TUGAS.filter(matchGrade).forEach((r) => {
          const v = parseNumber(r.nilai);
          if (v !== null) ensure(r.id_kelas, r.id_mapel, r.id_siswa).t.push(v);
        });
        db.NILAI_PSAT.filter(matchGrade).forEach((r) => {
          const v = parseNumber(r.nilai);
          if (v !== null) ensure(r.id_kelas, r.id_mapel, r.id_siswa).p = v;
        });
        db.NILAI_ASAS.filter(matchGrade).forEach((r) => {
          const v = parseNumber(r.nilai);
          if (v !== null) ensure(r.id_kelas, r.id_mapel, r.id_siswa).a = v;
        });
        db.REKAP_NILAI.filter(matchGrade).forEach((r) => {
          const v = parseNumber(r.nilai_lain);
          if (v !== null) ensure(r.id_kelas, r.id_mapel, r.id_siswa).l = v;
        });

        const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
        let tuples = Array.from(mapKey.values()).map((x) => {
          const rh = avg(x.h);
          const rt = avg(x.t);
          const na = calculateWeightedFinal({ harian: rh, tugas: rt, psat: x.p, asas: x.a, lainnya: x.l }, gc);
          const kkm = parseNumber(mapelMap.get(x.id_mapel)?.kkm) ?? gc.kkmDefault;
          const ket =
            na === null
              ? 'Belum Lengkap'
              : !gc.sudahDikonfigurasi
              ? `Perlu Verifikasi ${gc.istilahKetuntasan}`
              : na >= kkm
              ? 'Tuntas'
              : 'Belum Tuntas';
          return {
            ...x,
            rh,
            rt,
            na,
            kkm,
            predikat: getPredicate(na, gc),
            ket,
          };
        });

        if (reportId === 'nil_belum_tuntas') {
          tuples = tuples.filter((t) => t.na !== null && t.na < t.kkm);
        }

        tuples.sort(
          (a, b) =>
            (kelasMap.get(a.id_kelas) || '').localeCompare(kelasMap.get(b.id_kelas) || '') ||
            (mapelMap.get(a.id_mapel)?.nama_mapel || '').localeCompare(
              mapelMap.get(b.id_mapel)?.nama_mapel || ''
            ) ||
            (siswaMap.get(a.id_siswa)?.nama_lengkap || '').localeCompare(
              siswaMap.get(b.id_siswa)?.nama_lengkap || ''
            )
        );

        title =
          reportId === 'nil_siswa'
            ? `Laporan Nilai Per Siswa${siswaId ? ` — ${siswaMap.get(siswaId)?.nama_lengkap || ''}` : ''}`
            : reportId === 'nil_kelas'
            ? `Laporan Nilai Per Kelas — ${selectedKelasName}`
            : reportId === 'nil_mapel'
            ? `Laporan Nilai Per Mata Pelajaran${selectedMapelObj ? ` — ${selectedMapelObj.nama_mapel}` : ''}`
            : reportId === 'nil_belum_tuntas'
            ? `Daftar Siswa Belum Mencapai ${gc.istilahKetuntasan}`
            : 'Laporan Rekap Nilai Akhir';

        headers = [
          'No',
          'NIS',
          'Nama Siswa',
          'Kelas',
          'Mata Pelajaran',
          'Harian',
          'Tugas',
          gc.labelPsat,
          gc.labelAsas,
          'Akhir',
          gc.istilahKetuntasan,
          'Pred.',
          'Keterangan',
        ];
        rows = tuples.map((t, i) => {
          const s = siswaMap.get(t.id_siswa);
          return [
            i + 1,
            s?.nis || '-',
            s?.nama_lengkap || t.id_siswa,
            kelasMap.get(t.id_kelas) || '-',
            mapelMap.get(t.id_mapel)?.nama_mapel || t.id_mapel,
            formatScore(t.rh),
            formatScore(t.rt),
            formatScore(t.p),
            formatScore(t.a),
            formatScore(t.na),
            t.kkm,
            t.predikat,
            t.ket,
          ];
        });
        const finals = tuples.map((t) => t.na).filter((n): n is number => n !== null);
        if (finals.length > 0) {
          const avgAll = (finals.reduce((a, b) => a + b, 0) / finals.length).toFixed(1);
          summaryLines = [`Jumlah Entri: ${tuples.length}  ·  Rata-rata Nilai Akhir: ${avgAll}`];
        }
      }
    }

    const subtitle = [
      selectedKelasName,
      selectedMapelObj ? `Mapel: ${selectedMapelObj.nama_mapel}` : '',
      selectedGuruObj ? `Guru: ${selectedGuruObj.nama_lengkap}` : '',
    ]
      .filter(Boolean)
      .join('  ·  ');

    // Right signer resolution
    let rightSignerTitle = 'Wali Kelas / Guru';
    let rightSignerName = selectedGuruObj?.nama_lengkap || currentUserRecord?.nama_lengkap || '';
    let rightSignerNip = selectedGuruObj?.nip || '';
    if (!selectedGuruObj && kelasId) {
      const wk = db.WALI_KELAS.find(
        (w) =>
          w.id_kelas === kelasId &&
          w.tahun_pelajaran === tahun &&
          w.semester === semester &&
          w.status === 'Aktif'
      );
      if (wk) {
        const g = guruMap.get(wk.id_guru);
        rightSignerTitle = `Wali Kelas ${kelasMap.get(kelasId) || ''}`;
        rightSignerName = g?.nama_lengkap || '';
        rightSignerNip = g?.nip || '';
      }
    } else if (selectedGuruObj && selectedMapelObj) {
      rightSignerTitle = `Guru ${selectedMapelObj.nama_mapel}`;
    }

    return { title, subtitle, period, headers, rows, summaryLines, rightSignerTitle, rightSignerName, rightSignerNip };
  }, [
    allowedClassIds,
    allowedSubjectIds,
    bulan,
    currentUserRecord?.nama_lengkap,
    db.ABSENSI,
    db.NILAI_ASAS,
    db.NILAI_HARIAN,
    db.NILAI_PSAT,
    db.NILAI_TUGAS,
    db.REKAP_NILAI,
    db.WALI_KELAS,
    guruId,
    guruMap,
    kelasId,
    kelasMap,
    mapelId,
    mapelMap,
    reportId,
    semester,
    settings.grading,
    settings.report.ambangSeringAlpa,
    siswaId,
    siswaMap,
    tahun,
    tglMulai,
    tglSelesai,
    visibleClasses,
    visibleStudents,
  ]);

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      const res = await exportReportToPDF({
        filename: `${report.title.replace(/[^a-zA-Z0-9]+/g, '_')}_${formatDateID(todayISO()).replace(/\//g, '-')}.pdf`,
        title: report.title,
        subtitle: report.subtitle,
        period: report.period,
        orientation,
        sekolah,
        logoSrc: logoBlobUrl,
        reportConfig: settings.report,
        headers: report.headers,
        rows: report.rows,
        summaryLines: report.summaryLines,
        rightSignerTitle: report.rightSignerTitle,
        rightSignerName: report.rightSignerName,
        rightSignerNip: report.rightSignerNip,
        printedBy: currentUserRecord?.nama_lengkap,
      });
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal mengunduh dokumen PDF.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Dokumen PDF tersimpan di: ${res.location}`
          : 'Dokumen PDF A4 berhasil diunduh.'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal membuat dokumen PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    try {
      const res = await exportRowsToExcel(
        `${report.title.replace(/[^a-zA-Z0-9]+/g, '_')}_${formatDateID(todayISO()).replace(/\//g, '-')}`,
        'LAPORAN',
        report.headers,
        report.rows
      );
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal mengekspor laporan ke Excel.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Laporan Excel tersimpan di: ${res.location}`
          : 'Laporan berhasil diekspor ke Excel.'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengekspor laporan ke Excel.');
    }
  };

  const city = settings.report.kotaCetak || sekolah.kabupaten_kota || 'Tempat';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between no-print">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Pusat Laporan</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Pratinjau, cetak langsung A4, unduh PDF resmi berkop surat, atau ekspor ke Excel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {showPreview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            <span>{showPreview ? 'Sembunyikan Pratinjau' : 'Pratinjau Cetak'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#0F2744] bg-white px-3.5 text-xs font-semibold text-[#0F2744] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="h-4 w-4" />
            <span>{exportingPdf ? 'Menyiapkan...' : 'Download PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowPreview(true);
              window.setTimeout(() => window.print(), 120);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 text-xs font-semibold text-white hover:bg-[#16355B] whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak</span>
          </button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Report Selector Sidebar */}
        <aside className="rounded-xl border border-slate-200 bg-white p-4 xl:col-span-3 no-print space-y-5">
          {REPORT_CATALOG.map((group) => (
            <div key={group.group}>
              <h2 className="px-2.5 pb-1.5 text-xs font-semibold text-[#0F2744]">{group.group}</h2>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = reportId === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectReport(item.id, item.defaultOrientation)}
                        className={`w-full rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#0F2744] text-white'
                            : 'text-slate-700 hover:bg-slate-100 hover:text-[#0F2744]'
                        }`}
                      >
                        {item.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </aside>

        {/* Filters & A4 Preview */}
        <div className="space-y-4 xl:col-span-9">
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4 no-print">
            <div>
              <label className="block text-xs font-semibold text-slate-600">Tahun Pelajaran</label>
              <select
                value={tahun}
                onChange={(e) => setTahun(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-mono tabular-nums"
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
              <label className="block text-xs font-semibold text-slate-600">Semester</label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value as SemesterType)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Kelas</label>
              <select
                value={kelasId}
                onChange={(e) => setKelasId(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="">Semua Kelas</option>
                {visibleClasses.map((k) => (
                  <option key={k.id_kelas} value={k.id_kelas}>
                    {k.nama_kelas}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Orientasi A4</label>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="portrait">Portrait (Tegak)</option>
                <option value="landscape">Landscape (Mendatar)</option>
              </select>
            </div>

            {reportId.startsWith('nil_') && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Mata Pelajaran</label>
                  <select
                    value={mapelId}
                    onChange={(e) => setMapelId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="">Semua Mapel</option>
                    {visibleSubjects.map((m) => (
                      <option key={m.id_mapel} value={m.id_mapel}>
                        {m.nama_mapel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Guru</label>
                  <select
                    value={guruId}
                    onChange={(e) => setGuruId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="">Semua Guru</option>
                    {db.GURU.map((g) => (
                      <option key={g.id_guru} value={g.id_guru}>
                        {g.nama_lengkap}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {(reportId === 'abs_siswa' || reportId === 'nil_siswa') && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600">Siswa</label>
                <select
                  value={siswaId}
                  onChange={(e) => setSiswaId(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="">Semua Siswa</option>
                  {visibleStudents.map((s) => (
                    <option key={s.id_siswa} value={s.id_siswa}>
                      {s.nis ? `${s.nis} — ` : ''}
                      {s.nama_lengkap}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {reportId === 'abs_harian' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600">Tanggal</label>
                <input
                  type="date"
                  value={tglMulai}
                  onChange={(e) => setTglMulai(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs font-mono tabular-nums"
                />
              </div>
            )}
            {reportId === 'abs_mingguan' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Dari Tanggal</label>
                  <input
                    type="date"
                    value={tglMulai}
                    onChange={(e) => setTglMulai(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Sampai Tanggal</label>
                  <input
                    type="date"
                    value={tglSelesai}
                    onChange={(e) => setTglSelesai(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs font-mono tabular-nums"
                  />
                </div>
              </>
            )}
            {reportId === 'abs_bulanan' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600">Bulan</label>
                <input
                  type="month"
                  value={bulan}
                  onChange={(e) => setBulan(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs font-mono tabular-nums"
                />
              </div>
            )}
          </div>

          {showPreview && (
            <article
              className={`print-surface rounded-xl border border-slate-200 bg-white p-6 sm:p-10 ${
                orientation === 'landscape' ? 'print-landscape' : ''
              }`}
            >
              {/* Institutional Kop Surat */}
              <div className="flex items-center gap-4 border-b-2 border-[#0F2744] pb-4">
                <SchoolLogo src={logoBlobUrl} alt={sekolah.nama_sekolah} sizeClass="h-16 w-16" />
                <div className="flex-1 text-center">
                  <h2 className="text-base sm:text-lg font-bold uppercase tracking-tight text-[#0F2744]">
                    {sekolah.nama_sekolah}
                  </h2>
                  <p className="text-xs text-slate-600">
                    Jenjang {sekolah.jenjang} {sekolah.status_sekolah}
                    {sekolah.npsn ? ` · NPSN ${sekolah.npsn}` : ''}
                    {sekolah.telepon ? ` · Telp. ${sekolah.telepon}` : ''}
                  </p>
                  {formatSchoolAddress(sekolah) && (
                    <p className="mt-0.5 text-xs text-slate-600">{formatSchoolAddress(sekolah)}</p>
                  )}
                  {(sekolah.email || sekolah.website) && (
                    <p className="text-[11px] text-slate-500">
                      {[sekolah.email, sekolah.website].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="my-6 text-center">
                <h3 className="text-sm sm:text-base font-bold uppercase text-[#0F2744]">
                  {report.title}
                </h3>
                {report.subtitle && <p className="mt-1 text-xs text-slate-600">{report.subtitle}</p>}
                <p className="mt-0.5 text-xs text-slate-500">Periode: {report.period}</p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#0F2744] text-white">
                      {report.headers.map((h) => (
                        <th
                          key={h}
                          className="border border-[#0F2744] px-2.5 py-2 font-semibold whitespace-nowrap"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={report.headers.length}
                          className="border border-slate-200 px-4 py-8 text-center text-slate-500"
                        >
                          Tidak ada data yang cocok dengan filter laporan saat ini.
                        </td>
                      </tr>
                    ) : (
                      report.rows.map((row, rIdx) => (
                        <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`border border-slate-200 px-2.5 py-1.5 text-slate-800 ${
                                typeof cell === 'number' || cIdx === 0
                                  ? 'font-mono tabular-nums text-right'
                                  : ''
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {report.summaryLines.length > 0 && (
                <div className="mt-4 space-y-1 text-xs font-mono tabular-nums text-slate-700">
                  {report.summaryLines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              )}

              {(settings.report.tampilkanTtdKepsek || settings.report.tampilkanTtdWali) && (
                <div className="mt-10 grid grid-cols-2 gap-8 text-xs text-slate-800">
                  <div>
                    {settings.report.tampilkanTtdKepsek && (
                      <div>
                        <p className="mt-4">Mengetahui,</p>
                        <p>Kepala Sekolah</p>
                        <div className="h-16" />
                        <p className="font-bold underline">
                          {sekolah.nama_kepala_sekolah || '........................................'}
                        </p>
                        <p className="font-mono tabular-nums">
                          NIP. {sekolah.nip_kepala_sekolah || '-'}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end">
                    {settings.report.tampilkanTtdWali && (
                      <div className="w-60">
                        <p>
                          {city}, {formatDateLongID(todayISO())}
                        </p>
                        <p>{report.rightSignerTitle}</p>
                        <div className="h-16" />
                        <p className="font-bold underline">
                          {report.rightSignerName || '........................................'}
                        </p>
                        <p className="font-mono tabular-nums">
                          NIP. {report.rightSignerNip || '-'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
                <span>
                  {settings.report.tampilkanPetugas
                    ? `Dicetak oleh: ${currentUserRecord?.nama_lengkap || '-'} (${
                        currentUserRecord?.peran || '-'
                      })`
                    : settings.report.catatanKaki}
                </span>
                <span className="font-mono tabular-nums">
                  Tanggal cetak: {formatDateID(todayISO())}
                </span>
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
};
