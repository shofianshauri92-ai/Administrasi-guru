import type { ConfirmOptions, Kelas, SchoolDatabase, SheetName, SiswaKelas } from '../types';
import { joinIds, nowTimestampID, splitIds, todayISO } from './utils';

export function buildDeleteClassesPayload(
  db: SchoolDatabase,
  targets: Kelas[]
): {
  updates: Partial<{ [K in SheetName]: SchoolDatabase[K] }>;
  affectedStudents: number;
  affectedWali: number;
  confirmOptions: ConfirmOptions;
} {
  const targetIds = new Set(targets.map((k) => k.id_kelas));
  const nameById = new Map(targets.map((k) => [k.id_kelas, k.nama_kelas]));
  const now = nowTimestampID();
  const today = todayISO();

  let affectedStudents = 0;
  const nextSiswa = db.SISWA.map((s) => {
    if (!targetIds.has(s.id_kelas)) return s;
    affectedStudents++;
    return { ...s, id_kelas: '', diperbarui_pada: now };
  });

  const nextSiswaKelas: SiswaKelas[] = db.SISWA_KELAS.map((sk) => {
    if (!targetIds.has(sk.id_kelas) || sk.status !== 'Aktif') return sk;
    const className = nameById.get(sk.id_kelas) || sk.id_kelas;
    return {
      ...sk,
      status: 'Keluar',
      tanggal_keluar: today,
      catatan: `Kelas ${className} dihapus`,
      diperbarui_pada: now,
    };
  });

  const nextWaliKelas = db.WALI_KELAS.filter((w) => !targetIds.has(w.id_kelas));
  const affectedWali = db.WALI_KELAS.length - nextWaliKelas.length;

  let usersChanged = false;
  const nextPengguna = db.PENGGUNA.map((u) => {
    const ids = splitIds(u.kelas_diampu_ids);
    const filtered = ids.filter((id) => !targetIds.has(id));
    if (filtered.length === ids.length) return u;
    usersChanged = true;
    return { ...u, kelas_diampu_ids: joinIds(filtered), diperbarui_pada: now };
  });

  let perangkatChanged = false;
  const nextPerangkat = db.PERANGKAT_PEMBELAJARAN.map((p) => {
    if (!targetIds.has(p.id_kelas)) return p;
    perangkatChanged = true;
    return { ...p, id_kelas: '', diperbarui_pada: now };
  });

  const nextKelas = db.KELAS.filter((k) => !targetIds.has(k.id_kelas));

  const updates: Partial<{ [K in SheetName]: SchoolDatabase[K] }> = {
    KELAS: nextKelas,
  };
  if (affectedStudents > 0) {
    updates.SISWA = nextSiswa;
    updates.SISWA_KELAS = nextSiswaKelas;
  }
  if (affectedWali > 0) {
    updates.WALI_KELAS = nextWaliKelas;
  }
  if (usersChanged) {
    updates.PENGGUNA = nextPengguna;
  }
  if (perangkatChanged) {
    updates.PERANGKAT_PEMBELAJARAN = nextPerangkat;
  }

  const isSingle = targets.length === 1;
  const details: string[] = [];
  if (affectedStudents > 0) {
    details.push(
      `${affectedStudents} siswa pada kelas ini akan diubah menjadi "Belum ada kelas". Data induk siswa, absensi, dan nilai tetap tersimpan aman.`
    );
  }
  if (affectedWali > 0) {
    details.push(`${affectedWali} penugasan wali kelas terkait akan ikut dilepaskan.`);
  }
  if (usersChanged) {
    details.push('Akses kelas diampu pada akun guru terkait akan disesuaikan otomatis.');
  }

  const confirmOptions: ConfirmOptions = {
    title: isSingle ? 'Hapus Kelas / Rombel' : `Hapus ${targets.length} Kelas / Rombel`,
    message: isSingle
      ? `Hapus rombongan belajar "${targets[0].nama_kelas}" (${targets[0].tahun_pelajaran || 'semua periode'}) dari database perangkat?`
      : `Hapus ${targets.length} rombongan belajar terpilih dari database perangkat?`,
    details: details.length > 0 ? details : undefined,
    confirmLabel: isSingle ? 'Hapus Kelas' : `Hapus ${targets.length} Kelas`,
    cancelLabel: 'Batal',
    variant: 'danger',
  };

  return { updates, affectedStudents, affectedWali, confirmOptions };
}
