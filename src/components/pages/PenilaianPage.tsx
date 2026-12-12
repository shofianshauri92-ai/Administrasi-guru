import React, { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Plus, Printer, Save, Settings2, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  NilaiHarian,
  NilaiTugas,
  NilaiUjian,
  RekapNilai,
  SemesterType,
} from '../../types';
import { exportReportToPDF } from '../../lib/exportUtils';
import {
  calculateWeightedFinal,
  formatDateID,
  formatScore,
  generateUniqueId,
  getPredicate,
  nowTimestampID,
  parseNumber,
  todayISO,
} from '../../lib/utils';
import { GradeImportExportModal } from '../modals/GradeImportExportModal';

type GradeTab = 'harian' | 'tugas' | 'nilai' | 'psat' | 'asas' | 'rekap';

interface SessionKey {
  key: string;
  title: string;
  tanggal: string;
  id_guru: string;
}

export const PenilaianPage: React.FC = () => {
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
    setActivePage,
  } = useApp();

  const gc = settings.grading;
  const [tab, setTab] = useState<GradeTab>('harian');
  const [tahun, setTahun] = useState(sekolah.tahun_pelajaran_aktif);
  const [semester, setSemester] = useState<SemesterType>(sekolah.semester_aktif);
  const [kelasId, setKelasId] = useState('');
  const [mapelId, setMapelId] = useState('');
  const [guruId, setGuruId] = useState(currentUserRecord?.id_guru || '');
  const [tanggal, setTanggal] = useState(todayISO());
  const [judulSesi, setJudulSesi] = useState('');
  const [selectedSessionKey, setSelectedSessionKey] = useState('__new__');
  const [filterTuntas, setFilterTuntas] = useState('');

  const [scoreDraft, setScoreDraft] = useState<Record<string, { nilai: string; catatan: string }>>(
    {}
  );
  const [extraDraft, setExtraDraft] = useState<Record<string, string>>({});
  const [ioModal, setIoModal] = useState<{ open: boolean; mode: 'import' | 'export' }>({
    open: false,
    mode: 'import',
  });

  const visibleClasses = useMemo(() => {
    return db.KELAS.filter((k) => {
      if (allowedClassIds !== null && !allowedClassIds.includes(k.id_kelas)) return false;
      return k.status === 'Aktif';
    }).sort((a, b) => a.nama_kelas.localeCompare(b.nama_kelas, 'id', { numeric: true }));
  }, [allowedClassIds, db.KELAS]);

  const visibleSubjects = useMemo(() => {
    return db.MATA_PELAJARAN.filter((m) => {
      if (allowedSubjectIds !== null && !allowedSubjectIds.includes(m.id_mapel)) return false;
      return m.status === 'Aktif';
    }).sort((a, b) => a.nama_mapel.localeCompare(b.nama_mapel, 'id'));
  }, [allowedSubjectIds, db.MATA_PELAJARAN]);

  const activeKelas = useMemo(
    () => visibleClasses.find((k) => k.id_kelas === kelasId) || visibleClasses[0] || null,
    [kelasId, visibleClasses]
  );
  const activeMapel = useMemo(
    () => visibleSubjects.find((m) => m.id_mapel === mapelId) || visibleSubjects[0] || null,
    [mapelId, visibleSubjects]
  );
  const activeGurus = useMemo(
    () => db.GURU.filter((g) => g.status === 'Aktif'),
    [db.GURU]
  );
  const activeGuru = useMemo(
    () => activeGurus.find((g) => g.id_guru === guruId) || activeGurus[0] || null,
    [activeGurus, guruId]
  );

  const roster = useMemo(() => {
    if (!activeKelas) return [];
    return db.SISWA.filter((s) => s.id_kelas === activeKelas.id_kelas && s.status === 'Aktif').sort(
      (a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')
    );
  }, [activeKelas, db.SISWA]);

  const effectiveKkm = useMemo(() => {
    const mapelKkm = parseNumber(activeMapel?.kkm);
    return mapelKkm !== null ? mapelKkm : gc.kkmDefault;
  }, [activeMapel?.kkm, gc.kkmDefault]);

  // Existing Harian or Tugas sessions for current class & subject
  const harianSessions = useMemo<SessionKey[]>(() => {
    if (!activeKelas || !activeMapel) return [];
    const seen = new Map<string, SessionKey>();
    for (const r of db.NILAI_HARIAN) {
      if (
        r.tahun_pelajaran === tahun &&
        r.semester === semester &&
        r.id_kelas === activeKelas.id_kelas &&
        r.id_mapel === activeMapel.id_mapel
      ) {
        const key = `${r.tanggal}||${r.materi}`;
        if (!seen.has(key)) {
          seen.set(key, { key, title: r.materi, tanggal: r.tanggal, id_guru: r.id_guru });
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }, [activeKelas, activeMapel, db.NILAI_HARIAN, semester, tahun]);

  const tugasSessions = useMemo<SessionKey[]>(() => {
    if (!activeKelas || !activeMapel) return [];
    const seen = new Map<string, SessionKey>();
    for (const r of db.NILAI_TUGAS) {
      if (
        r.tahun_pelajaran === tahun &&
        r.semester === semester &&
        r.id_kelas === activeKelas.id_kelas &&
        r.id_mapel === activeMapel.id_mapel
      ) {
        const key = `${r.tanggal}||${r.nama_tugas}`;
        if (!seen.has(key)) {
          seen.set(key, { key, title: r.nama_tugas, tanggal: r.tanggal, id_guru: r.id_guru });
        }
      }
    }
    return Array.from(seen.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  }, [activeKelas, activeMapel, db.NILAI_TUGAS, semester, tahun]);

  const activeSessions = tab === 'harian' ? harianSessions : tab === 'tugas' ? tugasSessions : [];

  // Reset selected session when switching context or tab
  useEffect(() => {
    if (tab === 'harian' || tab === 'tugas') {
      const list = tab === 'harian' ? harianSessions : tugasSessions;
      if (list.length > 0) {
        const stillExists = list.some((s) => s.key === selectedSessionKey);
        if (selectedSessionKey !== '__new__' && !stillExists) {
          setSelectedSessionKey(list[0].key);
        }
      } else {
        setSelectedSessionKey('__new__');
        setJudulSesi('');
        setTanggal(todayISO());
      }
    }
  }, [tab, activeKelas?.id_kelas, activeMapel?.id_mapel, tahun, semester, harianSessions, tugasSessions, selectedSessionKey]);

  // Hydrate input grid
  useEffect(() => {
    if (!activeKelas || !activeMapel) {
      setScoreDraft({});
      return;
    }
    const next: Record<string, { nilai: string; catatan: string }> = {};
    if (tab === 'harian') {
      if (selectedSessionKey === '__new__') {
        roster.forEach((s) => {
          next[s.id_siswa] = { nilai: '', catatan: '' };
        });
      } else {
        const [sesDate, sesTitle] = selectedSessionKey.split('||');
        setTanggal(sesDate || todayISO());
        setJudulSesi(sesTitle || '');
        const rows = db.NILAI_HARIAN.filter(
          (r) =>
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === activeMapel.id_mapel &&
            r.tanggal === sesDate &&
            r.materi === sesTitle
        );
        const map = new Map(rows.map((r) => [r.id_siswa, r]));
        roster.forEach((s) => {
          const m = map.get(s.id_siswa);
          next[s.id_siswa] = { nilai: m?.nilai ?? '', catatan: m?.catatan ?? '' };
        });
      }
    } else if (tab === 'tugas') {
      if (selectedSessionKey === '__new__') {
        roster.forEach((s) => {
          next[s.id_siswa] = { nilai: '', catatan: '' };
        });
      } else {
        const [sesDate, sesTitle] = selectedSessionKey.split('||');
        setTanggal(sesDate || todayISO());
        setJudulSesi(sesTitle || '');
        const rows = db.NILAI_TUGAS.filter(
          (r) =>
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === activeMapel.id_mapel &&
            r.tanggal === sesDate &&
            r.nama_tugas === sesTitle
        );
        const map = new Map(rows.map((r) => [r.id_siswa, r]));
        roster.forEach((s) => {
          const m = map.get(s.id_siswa);
          next[s.id_siswa] = { nilai: m?.nilai ?? '', catatan: m?.catatan ?? '' };
        });
      }
    } else if (tab === 'psat' || tab === 'asas') {
      const source = tab === 'psat' ? db.NILAI_PSAT : db.NILAI_ASAS;
      const rows = source.filter(
        (r) =>
          r.tahun_pelajaran === tahun &&
          r.semester === semester &&
          r.id_kelas === activeKelas.id_kelas &&
          r.id_mapel === activeMapel.id_mapel
      );
      if (rows[0]?.tanggal) setTanggal(rows[0].tanggal);
      const map = new Map(rows.map((r) => [r.id_siswa, r]));
      roster.forEach((s) => {
        const m = map.get(s.id_siswa);
        next[s.id_siswa] = { nilai: m?.nilai ?? '', catatan: m?.catatan ?? '' };
      });
    }
    setScoreDraft(next);
  }, [
    activeKelas,
    activeMapel,
    db.NILAI_ASAS,
    db.NILAI_HARIAN,
    db.NILAI_PSAT,
    db.NILAI_TUGAS,
    roster,
    selectedSessionKey,
    semester,
    tab,
    tahun,
  ]);

  // Hydrate optional extra component score from REKAP_NILAI
  useEffect(() => {
    if (!activeKelas || !activeMapel) return;
    const saved = db.REKAP_NILAI.filter(
      (r) =>
        r.tahun_pelajaran === tahun &&
        r.semester === semester &&
        r.id_kelas === activeKelas.id_kelas &&
        r.id_mapel === activeMapel.id_mapel
    );
    const map: Record<string, string> = {};
    saved.forEach((r) => {
      map[r.id_siswa] = r.nilai_lain || '';
    });
    setExtraDraft(map);
  }, [activeKelas, activeMapel, db.REKAP_NILAI, semester, tahun]);

  const validateScoreValue = (raw: string): string | null => {
    if (!raw.trim()) return null;
    const num = parseNumber(raw);
    if (num === null) return 'Harus berupa angka';
    if (num < gc.nilaiMin || num > gc.nilaiMax) {
      return `Rentang ${gc.nilaiMin}–${gc.nilaiMax}`;
    }
    return null;
  };

  const hasInvalidScores = useMemo(() => {
    return roster.some((s) => validateScoreValue(scoreDraft[s.id_siswa]?.nilai || '') !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, scoreDraft, gc.nilaiMin, gc.nilaiMax]);

  const hasInvalidExtraScores = useMemo(() => {
    if (!gc.aktifkanLainnya) return false;
    return roster.some((s) => validateScoreValue(extraDraft[s.id_siswa] || '') !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, extraDraft, gc.aktifkanLainnya, gc.nilaiMin, gc.nilaiMax]);

  const handleKeyTraverse = (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = document.getElementById(`grade-input-${rowIdx + 1}`) as HTMLInputElement | null;
      next?.focus();
      next?.select();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = document.getElementById(`grade-input-${rowIdx - 1}`) as HTMLInputElement | null;
      prev?.focus();
      prev?.select();
    }
  };

  const handleSaveScores = async () => {
    if (!activeKelas || !activeMapel || roster.length === 0) return;
    if (hasInvalidScores) {
      pushToast('error', `Periksa kembali nilai di luar rentang ${gc.nilaiMin}–${gc.nilaiMax}.`);
      return;
    }
    const now = nowTimestampID();
    const usedGuruId = activeGuru?.id_guru || '';

    if (tab === 'harian') {
      const cleanTitle = judulSesi.trim();
      if (!cleanTitle) {
        pushToast('error', 'Masukkan nama materi atau kompetensi penilaian harian.');
        return;
      }
      const [oldDate, oldTitle] =
        selectedSessionKey === '__new__' ? [tanggal, cleanTitle] : selectedSessionKey.split('||');
      const remaining = db.NILAI_HARIAN.filter(
        (r) =>
          !(
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === activeMapel.id_mapel &&
            ((r.tanggal === oldDate && r.materi === oldTitle) ||
              (r.tanggal === tanggal && r.materi === cleanTitle))
          )
      );
      const fresh: NilaiHarian[] = roster
        .filter((s) => (scoreDraft[s.id_siswa]?.nilai || '').trim() !== '')
        .map((s) => ({
          id_nilai: generateUniqueId('NHR'),
          tahun_pelajaran: tahun,
          semester,
          id_kelas: activeKelas.id_kelas,
          id_mapel: activeMapel.id_mapel,
          id_guru: usedGuruId,
          tanggal,
          materi: cleanTitle,
          id_siswa: s.id_siswa,
          nilai: String(parseNumber(scoreDraft[s.id_siswa].nilai)),
          catatan: (scoreDraft[s.id_siswa]?.catatan || '').trim(),
          dibuat_pada: now,
          diperbarui_pada: now,
        }));

      const ok = await commitSheets(
        { NILAI_HARIAN: [...remaining, ...fresh] },
        {
          aktivitas: `Menyimpan nilai harian ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`,
          modul: 'Penilaian',
          jenis: selectedSessionKey === '__new__' ? 'Tambah' : 'Ubah',
          detail: `${cleanTitle} · ${fresh.length} siswa`,
        },
        {
          title: 'Simpan Nilai Harian',
          message: `Simpan ${fresh.length} nilai harian materi "${cleanTitle}" untuk kelas ${activeKelas.nama_kelas} (${activeMapel.nama_mapel})?`,
          confirmLabel: 'Simpan Nilai',
        }
      );
      if (ok) {
        setSelectedSessionKey(`${tanggal}||${cleanTitle}`);
        pushToast('success', 'Nilai harian berhasil disimpan.');
      }
    } else if (tab === 'tugas') {
      const cleanTitle = judulSesi.trim();
      if (!cleanTitle) {
        pushToast('error', 'Masukkan nama tugas terlebih dahulu.');
        return;
      }
      const [oldDate, oldTitle] =
        selectedSessionKey === '__new__' ? [tanggal, cleanTitle] : selectedSessionKey.split('||');
      const remaining = db.NILAI_TUGAS.filter(
        (r) =>
          !(
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === activeMapel.id_mapel &&
            ((r.tanggal === oldDate && r.nama_tugas === oldTitle) ||
              (r.tanggal === tanggal && r.nama_tugas === cleanTitle))
          )
      );
      const fresh: NilaiTugas[] = roster
        .filter((s) => (scoreDraft[s.id_siswa]?.nilai || '').trim() !== '')
        .map((s) => ({
          id_nilai: generateUniqueId('NTG'),
          tahun_pelajaran: tahun,
          semester,
          id_kelas: activeKelas.id_kelas,
          id_mapel: activeMapel.id_mapel,
          id_guru: usedGuruId,
          tanggal,
          nama_tugas: cleanTitle,
          id_siswa: s.id_siswa,
          nilai: String(parseNumber(scoreDraft[s.id_siswa].nilai)),
          catatan: (scoreDraft[s.id_siswa]?.catatan || '').trim(),
          dibuat_pada: now,
          diperbarui_pada: now,
        }));

      const ok = await commitSheets(
        { NILAI_TUGAS: [...remaining, ...fresh] },
        {
          aktivitas: `Menyimpan nilai tugas ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`,
          modul: 'Penilaian',
          jenis: selectedSessionKey === '__new__' ? 'Tambah' : 'Ubah',
          detail: `${cleanTitle} · ${fresh.length} siswa`,
        },
        {
          title: 'Simpan Nilai Tugas',
          message: `Simpan ${fresh.length} nilai tugas "${cleanTitle}" untuk kelas ${activeKelas.nama_kelas} (${activeMapel.nama_mapel})?`,
          confirmLabel: 'Simpan Nilai',
        }
      );
      if (ok) {
        setSelectedSessionKey(`${tanggal}||${cleanTitle}`);
        pushToast('success', 'Nilai tugas berhasil disimpan.');
      }
    } else if (tab === 'psat' || tab === 'asas') {
      const sheetName = tab === 'psat' ? 'NILAI_PSAT' : 'NILAI_ASAS';
      const label = tab === 'psat' ? gc.labelPsat : gc.labelAsas;
      const existing = db[sheetName];
      const remaining = existing.filter(
        (r) =>
          !(
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === activeMapel.id_mapel
          )
      );
      const fresh: NilaiUjian[] = roster
        .filter((s) => (scoreDraft[s.id_siswa]?.nilai || '').trim() !== '')
        .map((s) => ({
          id_nilai: generateUniqueId(tab === 'psat' ? 'PST' : 'ASS'),
          tahun_pelajaran: tahun,
          semester,
          id_kelas: activeKelas.id_kelas,
          id_mapel: activeMapel.id_mapel,
          id_guru: usedGuruId,
          tanggal,
          id_siswa: s.id_siswa,
          nilai: String(parseNumber(scoreDraft[s.id_siswa].nilai)),
          catatan: (scoreDraft[s.id_siswa]?.catatan || '').trim(),
          dibuat_pada: now,
          diperbarui_pada: now,
        }));

      const ok = await commitSheets(
        { [sheetName]: [...remaining, ...fresh] },
        {
          aktivitas: `Menyimpan ${label} ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`,
          modul: 'Penilaian',
          jenis: 'Ubah',
          detail: `${fresh.length} siswa`,
        },
        {
          title: `Simpan Nilai ${label}`,
          message: `Simpan ${fresh.length} nilai ${label} untuk kelas ${activeKelas.nama_kelas} mata pelajaran ${activeMapel.nama_mapel}?`,
          confirmLabel: 'Simpan Nilai',
        }
      );
      if (ok) pushToast('success', `Nilai ${label} berhasil disimpan.`);
    }
  };

  const handleDeleteSession = async () => {
    if (!activeKelas || !activeMapel || selectedSessionKey === '__new__') return;
    const [sesDate, sesTitle] = selectedSessionKey.split('||');
    if (tab === 'harian') {
      const next = db.NILAI_HARIAN.filter(
        (r) =>
          !(
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === activeMapel.id_mapel &&
            r.tanggal === sesDate &&
            r.materi === sesTitle
          )
      );
      const ok = await commitSheets(
        { NILAI_HARIAN: next },
        {
          aktivitas: `Menghapus sesi nilai harian "${sesTitle}"`,
          modul: 'Penilaian',
          jenis: 'Hapus',
          detail: `${activeKelas.nama_kelas} · ${activeMapel.nama_mapel}`,
        },
        {
          title: 'Hapus Sesi Nilai Harian',
          message: `Hapus seluruh nilai siswa pada materi "${sesTitle}" (${formatDateID(sesDate)})?`,
          confirmLabel: 'Hapus Sesi',
          variant: 'danger',
        }
      );
      if (ok) {
        setSelectedSessionKey('__new__');
        setJudulSesi('');
        pushToast('success', 'Sesi nilai harian dihapus.');
      }
    } else if (tab === 'tugas') {
      const next = db.NILAI_TUGAS.filter(
        (r) =>
          !(
            r.tahun_pelajaran === tahun &&
            r.semester === semester &&
            r.id_kelas === activeKelas.id_kelas &&
            r.id_mapel === activeMapel.id_mapel &&
            r.tanggal === sesDate &&
            r.nama_tugas === sesTitle
          )
      );
      const ok = await commitSheets(
        { NILAI_TUGAS: next },
        {
          aktivitas: `Menghapus sesi nilai tugas "${sesTitle}"`,
          modul: 'Penilaian',
          jenis: 'Hapus',
          detail: `${activeKelas.nama_kelas} · ${activeMapel.nama_mapel}`,
        },
        {
          title: 'Hapus Sesi Nilai Tugas',
          message: `Hapus seluruh nilai siswa pada tugas "${sesTitle}" (${formatDateID(sesDate)})?`,
          confirmLabel: 'Hapus Sesi',
          variant: 'danger',
        }
      );
      if (ok) {
        setSelectedSessionKey('__new__');
        setJudulSesi('');
        pushToast('success', 'Sesi nilai tugas dihapus.');
      }
    }
  };

  // Live recap calculation
  const computedRecap = useMemo(() => {
    if (!activeKelas || !activeMapel) return [];
    const filterScope = (r: {
      tahun_pelajaran: string;
      semester: string;
      id_kelas: string;
      id_mapel: string;
    }) =>
      r.tahun_pelajaran === tahun &&
      r.semester === semester &&
      r.id_kelas === activeKelas.id_kelas &&
      r.id_mapel === activeMapel.id_mapel;

    const hRows = db.NILAI_HARIAN.filter(filterScope);
    const tRows = db.NILAI_TUGAS.filter(filterScope);
    const pMap = new Map(db.NILAI_PSAT.filter(filterScope).map((r) => [r.id_siswa, parseNumber(r.nilai)]));
    const aMap = new Map(db.NILAI_ASAS.filter(filterScope).map((r) => [r.id_siswa, parseNumber(r.nilai)]));

    const avgFor = (rows: Array<{ id_siswa: string; nilai: string }>, idSiswa: string) => {
      const vals = rows
        .filter((r) => r.id_siswa === idSiswa)
        .map((r) => parseNumber(r.nilai))
        .filter((v): v is number => v !== null);
      if (vals.length === 0) return null;
      return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
    };

    return roster.map((s) => {
      const rataHarian = avgFor(hRows, s.id_siswa);
      const rataTugas = avgFor(tRows, s.id_siswa);
      const nilaiPsat = pMap.get(s.id_siswa) ?? null;
      const nilaiAsas = aMap.get(s.id_siswa) ?? null;
      const nilaiLain = gc.aktifkanLainnya ? parseNumber(extraDraft[s.id_siswa]) : null;
      const nilaiAkhir = calculateWeightedFinal(
        { harian: rataHarian, tugas: rataTugas, psat: nilaiPsat, asas: nilaiAsas, lainnya: nilaiLain },
        gc
      );
      const predikat = getPredicate(nilaiAkhir, gc);
      const keterangan =
        nilaiAkhir === null
          ? 'Belum Lengkap'
          : !gc.sudahDikonfigurasi
          ? `Perlu Verifikasi ${gc.istilahKetuntasan}`
          : nilaiAkhir >= effectiveKkm
          ? 'Tuntas'
          : 'Belum Tuntas';
      return {
        siswa: s,
        rataHarian,
        rataTugas,
        nilaiPsat,
        nilaiAsas,
        nilaiLain,
        nilaiAkhir,
        predikat,
        keterangan,
      };
    });
  }, [
    activeKelas,
    activeMapel,
    db.NILAI_ASAS,
    db.NILAI_HARIAN,
    db.NILAI_PSAT,
    db.NILAI_TUGAS,
    effectiveKkm,
    extraDraft,
    gc,
    roster,
    semester,
    tahun,
  ]);

  const filteredRecap = useMemo(() => {
    if (!filterTuntas) return computedRecap;
    return computedRecap.filter((r) => r.keterangan === filterTuntas);
  }, [computedRecap, filterTuntas]);

  const handleSaveRecapToSheet = async () => {
    if (!activeKelas || !activeMapel || computedRecap.length === 0) return;
    if (hasInvalidExtraScores) {
      pushToast(
        'error',
        `Periksa kembali nilai ${gc.labelLainnya} di luar rentang ${gc.nilaiMin}–${gc.nilaiMax}.`
      );
      return;
    }
    const now = nowTimestampID();
    const remaining = db.REKAP_NILAI.filter(
      (r) =>
        !(
          r.tahun_pelajaran === tahun &&
          r.semester === semester &&
          r.id_kelas === activeKelas.id_kelas &&
          r.id_mapel === activeMapel.id_mapel
        )
    );
    const fresh: RekapNilai[] = computedRecap.map((r) => ({
      id_rekap: generateUniqueId('RKP'),
      tahun_pelajaran: tahun,
      semester,
      id_kelas: activeKelas.id_kelas,
      id_mapel: activeMapel.id_mapel,
      id_siswa: r.siswa.id_siswa,
      rata_harian: r.rataHarian !== null ? String(r.rataHarian) : '',
      rata_tugas: r.rataTugas !== null ? String(r.rataTugas) : '',
      nilai_psat: r.nilaiPsat !== null ? String(r.nilaiPsat) : '',
      nilai_asas: r.nilaiAsas !== null ? String(r.nilaiAsas) : '',
      nilai_lain: r.nilaiLain !== null ? String(r.nilaiLain) : '',
      nilai_akhir: r.nilaiAkhir !== null ? String(r.nilaiAkhir) : '',
      kkm: String(effectiveKkm),
      predikat: r.predikat,
      keterangan: r.keterangan,
      diperbarui_pada: now,
    }));

    const ok = await commitSheets(
      { REKAP_NILAI: [...remaining, ...fresh] },
      {
        aktivitas: `Menyimpan rekap nilai ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`,
        modul: 'Penilaian',
        jenis: 'Ubah',
        detail: `${fresh.length} siswa · ${gc.istilahKetuntasan} ${effectiveKkm}`,
      },
      {
        title: 'Simpan Rekap Nilai',
        message: `Hasil perhitungan nilai akhir (${fresh.length} siswa) untuk kelas ${activeKelas.nama_kelas} mata pelajaran ${activeMapel.nama_mapel} akan disimpan di penyimpanan perangkat.`,
        confirmLabel: 'Simpan Rekap',
      }
    );
    if (ok) pushToast('success', 'Rekap nilai berhasil disimpan di perangkat.');
  };

  const handleExportPdf = async () => {
    if (!activeKelas || !activeMapel) return;
    let title = `Nilai ${activeMapel.nama_mapel} - ${activeKelas.nama_kelas}`;
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];

    if (tab === 'rekap' || tab === 'nilai') {
      title = `Rekap Nilai ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`;
      headers = [
        'No',
        'NIS',
        'Nama Siswa',
        `${gc.labelHarian} (${gc.bobotHarian}%)`,
        `${gc.labelTugas} (${gc.bobotTugas}%)`,
        `${gc.labelPsat} (${gc.bobotPsat}%)`,
        `${gc.labelAsas} (${gc.bobotAsas}%)`,
        ...(gc.aktifkanLainnya ? [`${gc.labelLainnya} (${gc.bobotLainnya}%)`] : []),
        'Nilai Akhir',
        'Predikat',
        'Keterangan',
      ];
      rows = filteredRecap.map((r, i) => [
        i + 1,
        r.siswa.nis || '-',
        r.siswa.nama_lengkap,
        formatScore(r.rataHarian),
        formatScore(r.rataTugas),
        formatScore(r.nilaiPsat),
        formatScore(r.nilaiAsas),
        ...(gc.aktifkanLainnya ? [formatScore(r.nilaiLain)] : []),
        formatScore(r.nilaiAkhir),
        r.predikat,
        r.keterangan,
      ]);
    } else {
      const kindLabel =
        tab === 'harian'
          ? `${gc.labelHarian}: ${judulSesi || 'Baru'}`
          : tab === 'tugas'
          ? `${gc.labelTugas}: ${judulSesi || 'Baru'}`
          : tab === 'psat'
          ? gc.labelPsat
          : gc.labelAsas;
      title = `${kindLabel} — ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`;
      headers = ['No', 'NIS', 'Nama Siswa', 'JK', 'Nilai', 'Catatan'];
      rows = roster.map((s, i) => [
        i + 1,
        s.nis || '-',
        s.nama_lengkap,
        s.jenis_kelamin,
        scoreDraft[s.id_siswa]?.nilai || '-',
        scoreDraft[s.id_siswa]?.catatan || '-',
      ]);
    }

    const base = `${title.replace(/[^a-zA-Z0-9]+/g, '_')}_${formatDateID(todayISO()).replace(/\//g, '-')}`;
    try {
      const res = await exportReportToPDF({
        filename: `${base}.pdf`,
        title,
        subtitle: `Tahun Pelajaran ${tahun} Semester ${semester} · ${gc.istilahKetuntasan}: ${effectiveKkm}`,
        period: tab === 'rekap' || tab === 'nilai' ? `TA ${tahun} ${semester}` : formatDateID(tanggal),
        orientation: tab === 'rekap' || tab === 'nilai' ? 'landscape' : 'portrait',
        sekolah,
        logoSrc: logoBlobUrl,
        reportConfig: settings.report,
        headers,
        rows,
        rightSignerTitle: `Guru ${activeMapel.nama_mapel}`,
        rightSignerName: activeGuru?.nama_lengkap,
        rightSignerNip: activeGuru?.nip,
        printedBy: currentUserRecord?.nama_lengkap,
      });
      if (res.canceled) return;
      if (!res.ok) {
        pushToast('error', res.error || 'Gagal membuat dokumen PDF nilai.');
        return;
      }
      pushToast(
        'success',
        res.method === 'android' || res.method === 'desktop'
          ? `Dokumen PDF tersimpan di: ${res.location}`
          : 'Dokumen PDF penilaian mulai diunduh.'
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal membuat dokumen PDF nilai.');
    }
  };

  const formulaSummary = [
    `${gc.labelHarian} ${gc.bobotHarian}%`,
    `${gc.labelTugas} ${gc.bobotTugas}%`,
    `${gc.labelPsat} ${gc.bobotPsat}%`,
    `${gc.labelAsas} ${gc.bobotAsas}%`,
    ...(gc.aktifkanLainnya ? [`${gc.labelLainnya} ${gc.bobotLainnya}%`] : []),
  ].join(' + ');

  const tabs: Array<{ id: GradeTab; label: string }> = [
    { id: 'harian', label: 'Nilai Harian' },
    { id: 'tugas', label: 'Nilai Tugas' },
    { id: 'nilai', label: 'Nilai & Komponen' },
    { id: 'psat', label: 'Nilai PSAT' },
    { id: 'asas', label: 'Nilai ASAS' },
    { id: 'rekap', label: 'Rekap Nilai' },
  ];

  const isBulkEntry = tab === 'harian' || tab === 'tugas' || tab === 'psat' || tab === 'asas';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Penilaian Siswa</h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
            Rumus aktif: {formulaSummary} · Rentang {gc.nilaiMin}–{gc.nilaiMax} ·{' '}
            {gc.istilahKetuntasan} {effectiveKkm}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActivePage('pengaturan')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Atur Bobot & {gc.istilahKetuntasan}</span>
            </button>
          )}
          <button
            type="button"
            disabled={!activeKelas || !activeMapel}
            onClick={() => void handleExportPdf()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak PDF</span>
          </button>
          <button
            type="button"
            disabled={!activeKelas || !activeMapel}
            onClick={() => setIoModal({ open: true, mode: 'export' })}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor</span>
          </button>
          <button
            type="button"
            disabled={!activeKelas || !activeMapel}
            onClick={() => setIoModal({ open: true, mode: 'import' })}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Impor</span>
          </button>
        </div>
      </div>

      {!gc.sudahDikonfigurasi && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Bobot penilaian dan kriteria ketuntasan ({gc.istilahKetuntasan}) masih menggunakan nilai
            awal. Administrator perlu meninjau dan menyimpan kebijakan resmi sekolah agar status
            ketuntasan aktif.
          </span>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActivePage('pengaturan')}
              className="font-semibold text-[#0F2744] underline whitespace-nowrap shrink-0"
            >
              Konfigurasi sekarang
            </button>
          )}
        </div>
      )}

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

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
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
        <div>
          <label className="block text-xs font-semibold text-slate-600">Kelas</label>
          <select
            value={activeKelas?.id_kelas || ''}
            onChange={(e) => setKelasId(e.target.value)}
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
        <div>
          <label className="block text-xs font-semibold text-slate-600">Mata Pelajaran</label>
          <select
            value={activeMapel?.id_mapel || ''}
            onChange={(e) => setMapelId(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-[#0F2744]"
          >
            {visibleSubjects.length === 0 ? (
              <option value="">Belum ada mapel</option>
            ) : (
              visibleSubjects.map((m) => (
                <option key={m.id_mapel} value={m.id_mapel}>
                  {m.nama_mapel}
                </option>
              ))
            )}
          </select>
        </div>
        {isBulkEntry ? (
          <div>
            <label className="block text-xs font-semibold text-slate-600">Guru Pengampu</label>
            <select
              value={activeGuru?.id_guru || ''}
              onChange={(e) => setGuruId(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {activeGurus.length === 0 ? (
                <option value="">Belum ada guru aktif</option>
              ) : (
                activeGurus.map((g) => (
                  <option key={g.id_guru} value={g.id_guru}>
                    {g.nama_lengkap}
                  </option>
                ))
              )}
            </select>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-semibold text-slate-600">Ketuntasan</label>
            <select
              value={filterTuntas}
              onChange={(e) => setFilterTuntas(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Semua Status</option>
              <option value="Tuntas">Tuntas</option>
              <option value="Belum Tuntas">Belum Tuntas</option>
              <option value="Belum Lengkap">Belum Lengkap</option>
            </select>
          </div>
        )}
      </div>

      {!activeKelas || !activeMapel ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Lengkapi daftar kelas dan mata pelajaran di menu Pengaturan terlebih dahulu untuk mulai
          input penilaian.
        </div>
      ) : isBulkEntry ? (
        <div className="rounded-xl border border-slate-200 bg-white">
          {/* Session selector & metadata */}
          <div className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
            {(tab === 'harian' || tab === 'tugas') && (
              <>
                <div className="lg:col-span-3">
                  <label className="block text-xs font-semibold text-slate-600">
                    Pilih Sesi Tersimpan
                  </label>
                  <select
                    value={selectedSessionKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedSessionKey(val);
                      if (val === '__new__') {
                        setJudulSesi('');
                        setTanggal(todayISO());
                      }
                    }}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="__new__">+ Buat {tab === 'harian' ? 'penilaian' : 'tugas'} baru</option>
                    {activeSessions.map((s) => (
                      <option key={s.key} value={s.key}>
                        {formatDateID(s.tanggal)} — {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="lg:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600">
                    {tab === 'harian' ? 'Materi / Kompetensi' : 'Nama Tugas'}{' '}
                    <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={judulSesi}
                    onChange={(e) => setJudulSesi(e.target.value)}
                    placeholder={
                      tab === 'harian'
                        ? 'Contoh: UH 1 — Trigonometri Dasar'
                        : 'Contoh: Tugas 1 — Resume Bab 2'
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </>
            )}

            <div className={tab === 'harian' || tab === 'tugas' ? 'lg:col-span-2' : 'lg:col-span-3'}>
              <label className="block text-xs font-semibold text-slate-600">
                Tanggal ({formatDateID(tanggal)})
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
              />
            </div>

            <div
              className={`flex flex-wrap items-center justify-end gap-2 ${
                tab === 'harian' || tab === 'tugas' ? 'lg:col-span-3' : 'lg:col-span-9'
              }`}
            >
              {(tab === 'harian' || tab === 'tugas') && selectedSessionKey !== '__new__' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSessionKey('__new__');
                      setJudulSesi('');
                      setTanggal(todayISO());
                    }}
                    title="Buat sesi baru"
                    className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Baru</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSession()}
                    title="Hapus sesi ini"
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={isMutating || roster.length === 0 || hasInvalidScores}
                onClick={() => void handleSaveScores()}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap"
              >
                {isMutating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>Simpan Nilai</span>
              </button>
            </div>
          </div>

          {/* Spreadsheet-style entry table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="w-12 px-4 py-2.5 text-right">No</th>
                  <th className="w-28 px-4 py-2.5">NIS</th>
                  <th className="px-4 py-2.5">Nama Siswa</th>
                  <th className="w-40 px-4 py-2.5 text-right">
                    Nilai ({gc.nilaiMin}–{gc.nilaiMax})
                  </th>
                  <th className="px-4 py-2.5">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roster.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-xs text-slate-500">
                      Belum ada siswa aktif di kelas {activeKelas.nama_kelas}.
                    </td>
                  </tr>
                ) : (
                  roster.map((s, idx) => {
                    const entry = scoreDraft[s.id_siswa] || { nilai: '', catatan: '' };
                    const err = validateScoreValue(entry.nilai);
                    return (
                      <tr key={s.id_siswa} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2 text-right font-mono text-xs tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2 font-mono text-xs tabular-nums text-slate-600">
                          {s.nis || '-'}
                        </td>
                        <td className="px-4 py-2 font-medium text-[#0F2744]">{s.nama_lengkap}</td>
                        <td className="px-4 py-1.5 text-right">
                          <input
                            id={`grade-input-${idx}`}
                            type="number"
                            step="0.5"
                            min={gc.nilaiMin}
                            max={gc.nilaiMax}
                            value={entry.nilai}
                            onKeyDown={(e) => handleKeyTraverse(e, idx)}
                            onChange={(e) =>
                              setScoreDraft((prev) => ({
                                ...prev,
                                [s.id_siswa]: { ...entry, nilai: e.target.value },
                              }))
                            }
                            placeholder="0"
                            className={`h-9 w-28 rounded-md border px-2.5 text-right font-mono text-sm tabular-nums focus:outline-none ${
                              err
                                ? 'border-red-400 bg-red-50 text-red-700'
                                : 'border-slate-300 bg-white text-slate-900 focus:border-[#2563EB]'
                            }`}
                          />
                          {err && <p className="mt-0.5 text-[10px] text-red-600">{err}</p>}
                        </td>
                        <td className="px-4 py-1.5">
                          <input
                            type="text"
                            value={entry.catatan}
                            onChange={(e) =>
                              setScoreDraft((prev) => ({
                                ...prev,
                                [s.id_siswa]: { ...entry, catatan: e.target.value },
                              }))
                            }
                            placeholder="Opsional..."
                            className="h-9 w-full rounded-md border border-slate-200 px-2.5 text-xs focus:border-[#2563EB] focus:outline-none"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
            Tips: Tekan <span className="font-mono font-medium">Enter</span> atau tombol panah
            atas/bawah untuk berpindah baris nilai dengan cepat.
          </div>
        </div>
      ) : (
        /* Nilai & Komponen / Rekap Nilai View */
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F2744]">
                {tab === 'nilai'
                  ? `Komponen Penilaian — ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`
                  : `Rekap Nilai Akhir — ${activeMapel.nama_mapel} (${activeKelas.nama_kelas})`}
              </h2>
              <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
                {harianSessions.length} sesi harian · {tugasSessions.length} sesi tugas ·{' '}
                {gc.istilahKetuntasan} {effectiveKkm}
              </p>
            </div>
            <button
              type="button"
              disabled={isMutating || computedRecap.length === 0 || hasInvalidExtraScores}
              onClick={() => void handleSaveRecapToSheet()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isMutating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>Simpan Rekap Nilai</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="w-12 px-4 py-3 text-right">No</th>
                  <th className="px-4 py-3">NIS</th>
                  <th className="px-4 py-3">Nama Siswa</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    {gc.labelHarian} ({gc.bobotHarian}%)
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    {gc.labelTugas} ({gc.bobotTugas}%)
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    {gc.labelPsat} ({gc.bobotPsat}%)
                  </th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    {gc.labelAsas} ({gc.bobotAsas}%)
                  </th>
                  {gc.aktifkanLainnya && (
                    <th className="px-3 py-3 text-right whitespace-nowrap">
                      {gc.labelLainnya} ({gc.bobotLainnya}%)
                    </th>
                  )}
                  <th className="px-4 py-3 text-right whitespace-nowrap">Nilai Akhir</th>
                  <th className="px-3 py-3 text-center">Predikat</th>
                  <th className="px-4 py-3">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecap.length === 0 ? (
                  <tr>
                    <td
                      colSpan={gc.aktifkanLainnya ? 11 : 10}
                      className="px-6 py-10 text-center text-xs text-slate-500"
                    >
                      Belum ada data rekap nilai untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredRecap.map((r, i) => {
                    const statusCls =
                      r.keterangan === 'Tuntas'
                        ? 'text-emerald-700'
                        : r.keterangan === 'Belum Tuntas'
                        ? 'text-red-600'
                        : 'text-slate-500';
                    return (
                      <tr key={r.siswa.id_siswa} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-slate-500">
                          {i + 1}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-slate-600">
                          {r.siswa.nis || '-'}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-[#0F2744]">
                          {r.siswa.nama_lengkap}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatScore(r.rataHarian)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatScore(r.rataTugas)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatScore(r.nilaiPsat)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatScore(r.nilaiAsas)}
                        </td>
                        {gc.aktifkanLainnya && (
                          <td className="px-3 py-1.5 text-right">
                            {tab === 'nilai' ? (() => {
                              const extraErr = validateScoreValue(extraDraft[r.siswa.id_siswa] ?? '');
                              return (
                                <div>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min={gc.nilaiMin}
                                    max={gc.nilaiMax}
                                    value={extraDraft[r.siswa.id_siswa] ?? ''}
                                    onChange={(e) =>
                                      setExtraDraft((prev) => ({
                                        ...prev,
                                        [r.siswa.id_siswa]: e.target.value,
                                      }))
                                    }
                                    className={`h-8 w-20 rounded-md border px-2 text-right font-mono text-xs tabular-nums focus:outline-none ${
                                      extraErr
                                        ? 'border-red-400 bg-red-50 text-red-700'
                                        : 'border-slate-300 bg-white text-slate-900 focus:border-[#2563EB]'
                                    }`}
                                  />
                                  {extraErr && <p className="mt-0.5 text-[10px] text-red-600">{extraErr}</p>}
                                </div>
                              );
                            })() : (
                              <span className="font-mono tabular-nums">
                                {formatScore(r.nilaiLain)}
                              </span>
                            )}
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-[#0F2744]">
                          {formatScore(r.nilaiAkhir)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono font-semibold text-slate-800">
                          {r.predikat}
                        </td>
                        <td className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap ${statusCls}`}>
                          {r.keterangan}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <GradeImportExportModal
        open={ioModal.open}
        initialMode={ioModal.mode}
        onClose={() => setIoModal((prev) => ({ ...prev, open: false }))}
        activeTab={tab}
        tahun={tahun}
        semester={semester}
        activeKelas={activeKelas}
        activeMapel={activeMapel}
        activeGuru={activeGuru}
        roster={roster}
        visibleSubjects={visibleSubjects}
        effectiveKkm={effectiveKkm}
        selectedSessionTitle={judulSesi}
        selectedSessionDate={tanggal}
        scoreDraft={scoreDraft}
        computedRecap={computedRecap}
        onImported={(info) => {
          if (info.target === 'komponen') {
            setTab('nilai');
          } else {
            setTab(info.target);
            if (info.sessionKey) setSelectedSessionKey(info.sessionKey);
            if (info.title) setJudulSesi(info.title);
            if (info.tanggal) setTanggal(info.tanggal);
          }
          setIoModal((prev) => ({ ...prev, open: false }));
        }}
      />
    </div>
  );
};
