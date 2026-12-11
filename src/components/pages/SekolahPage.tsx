import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Printer, Save, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { JenjangSekolah, Sekolah, SemesterType, StatusSekolah } from '../../types';
import {
  formatDateLongID,
  formatSchoolAddress,
  nowTimestampID,
  todayISO,
} from '../../lib/utils';
import { SchoolLogo } from '../ui/SchoolLogo';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export const SekolahPage: React.FC = () => {
  const {
    sekolah,
    settings,
    logoBlobUrl,
    isAdmin,
    isMutating,
    commitSheets,
    saveSchoolLogo,
    removeSchoolLogo,
    pushToast,
  } = useApp();

  const [form, setForm] = useState<Sekolah>(sekolah);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(sekolah);
  }, [sekolah]);

  const setField = <K extends keyof Sekolah>(key: K, value: Sekolah[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast('error', 'Pilih berkas gambar (PNG, JPG, WEBP, atau SVG).');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      pushToast('error', 'Ukuran logo maksimal 2 MB.');
      return;
    }
    await saveSchoolLogo(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!form.nama_sekolah.trim()) {
      pushToast('error', 'Nama sekolah wajib diisi.');
      return;
    }
    const updated: Sekolah = {
      ...form,
      id_sekolah: form.id_sekolah || 'SEK-001',
      nama_sekolah: form.nama_sekolah.trim(),
      logo_file_id: sekolah.logo_file_id,
      logo_url: sekolah.logo_url,
      diperbarui_pada: nowTimestampID(),
    };
    const ok = await commitSheets(
      { SEKOLAH: [updated] },
      {
        aktivitas: 'Memperbarui identitas sekolah',
        modul: 'Identitas Sekolah',
        jenis: 'Ubah',
        detail: `${updated.nama_sekolah} (${updated.tahun_pelajaran_aktif} ${updated.semester_aktif})`,
      },
      {
        title: 'Simpan Identitas Sekolah',
        message: 'Perubahan profil sekolah akan disimpan di penyimpanan perangkat.',
        confirmLabel: 'Simpan Perubahan',
        cancelLabel: 'Batal',
      }
    );
    if (ok) {
      pushToast('success', 'Identitas sekolah berhasil disimpan.');
    }
  };

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 disabled:bg-slate-50 disabled:text-slate-600';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between no-print">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F2744]">Identitas Sekolah</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Data resmi satuan pendidikan yang tampil pada header aplikasi dan kop surat laporan A4.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Printer className="h-4 w-4" />
          <span>Cetak Identitas</span>
        </button>
      </div>

      {/* Screen Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6 no-print">
        {/* Logo Section */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <SchoolLogo
                src={logoBlobUrl}
                alt={form.nama_sekolah}
                sizeClass="h-20 w-20"
                className="p-1.5"
              />
              <div>
                <h2 className="text-sm font-semibold text-[#0F2744]">Logo Sekolah</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Disimpan langsung di penyimpanan perangkat ini. Format PNG, JPG, WEBP, atau SVG
                  maksimal 2 MB.
                </p>
              </div>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={(e) => void handleLogoChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-4 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap"
                >
                  <Upload className="h-4 w-4" />
                  <span>{sekolah.logo_file_id ? 'Ganti Logo' : 'Unggah Logo'}</span>
                </button>
                {sekolah.logo_file_id && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => void removeSchoolLogo()}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-200 bg-white px-4 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Hapus Logo</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Form Fields */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div>
            <h2 className="text-sm font-semibold text-[#0F2744]">Profil Utama</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Nama Sekolah <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  disabled={!isAdmin}
                  value={form.nama_sekolah}
                  onChange={(e) => setField('nama_sekolah', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">NPSN</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.npsn}
                  onChange={(e) => setField('npsn', e.target.value)}
                  placeholder="8 digit NPSN"
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Jenjang</label>
                  <select
                    disabled={!isAdmin}
                    value={form.jenjang}
                    onChange={(e) => setField('jenjang', e.target.value as JenjangSekolah)}
                    className={inputCls}
                  >
                    <option value="SMA">SMA</option>
                    <option value="SMK">SMK</option>
                    <option value="MA">MA</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Status</label>
                  <select
                    disabled={!isAdmin}
                    value={form.status_sekolah}
                    onChange={(e) => setField('status_sekolah', e.target.value as StatusSekolah)}
                    className={inputCls}
                  >
                    <option value="Negeri">Negeri</option>
                    <option value="Swasta">Swasta</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <h2 className="text-sm font-semibold text-[#0F2744]">Alamat & Kontak</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700">Alamat Jalan</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.alamat}
                  onChange={(e) => setField('alamat', e.target.value)}
                  placeholder="Jl. Pendidikan No. 1"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Desa / Kelurahan</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.desa_kelurahan}
                  onChange={(e) => setField('desa_kelurahan', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kecamatan</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.kecamatan}
                  onChange={(e) => setField('kecamatan', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kabupaten / Kota</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.kabupaten_kota}
                  onChange={(e) => setField('kabupaten_kota', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Provinsi</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.provinsi}
                  onChange={(e) => setField('provinsi', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Kode Pos</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.kode_pos}
                  onChange={(e) => setField('kode_pos', e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Nomor Telepon</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.telepon}
                  onChange={(e) => setField('telepon', e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Email Sekolah</label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  value={form.email}
                  onChange={(e) => setField('email', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Website Sekolah</label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.website}
                  onChange={(e) => setField('website', e.target.value)}
                  placeholder="https://sman1contoh.sch.id"
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-6">
            <h2 className="text-sm font-semibold text-[#0F2744]">
              Kepala Sekolah & Periode Akademik Aktif
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Nama Kepala Sekolah
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.nama_kepala_sekolah}
                  onChange={(e) => setField('nama_kepala_sekolah', e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  NIP Kepala Sekolah
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.nip_kepala_sekolah}
                  onChange={(e) => setField('nip_kepala_sekolah', e.target.value)}
                  className={`${inputCls} font-mono tabular-nums`}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tahun Pelajaran</label>
                  <select
                    disabled={!isAdmin}
                    value={form.tahun_pelajaran_aktif}
                    onChange={(e) => setField('tahun_pelajaran_aktif', e.target.value)}
                    className={`${inputCls} font-mono tabular-nums`}
                  >
                    {Array.from(
                      new Set([...settings.tahunPelajaranList, form.tahun_pelajaran_aktif])
                    )
                      .filter(Boolean)
                      .map((tp) => (
                        <option key={tp} value={tp}>
                          {tp}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Semester</label>
                  <select
                    disabled={!isAdmin}
                    value={form.semester_aktif}
                    onChange={(e) => setField('semester_aktif', e.target.value as SemesterType)}
                    className={inputCls}
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
              <p className="text-xs font-mono tabular-nums text-slate-500">
                Terakhir diperbarui: {sekolah.diperbarui_pada || '-'}
              </p>
              <button
                type="submit"
                disabled={isMutating}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F2744] px-5 text-sm font-semibold text-white hover:bg-[#16355B] disabled:opacity-50 whitespace-nowrap"
              >
                {isMutating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>Simpan Identitas Sekolah</span>
              </button>
            </div>
          )}
        </section>
      </form>

      {/* Print-Only A4 School Identity Sheet */}
      <div className="hidden print-only print-surface">
        <div className="flex items-center gap-4 border-b-2 border-[#0F2744] pb-4">
          <SchoolLogo src={logoBlobUrl} alt={form.nama_sekolah} sizeClass="h-16 w-16" />
          <div className="flex-1 text-center">
            <h1 className="text-lg font-bold uppercase text-[#0F2744]">{form.nama_sekolah}</h1>
            <p className="text-xs text-slate-700">
              Jenjang {form.jenjang} {form.status_sekolah}
              {form.npsn ? ` · NPSN ${form.npsn}` : ''}
            </p>
            <p className="text-xs text-slate-700">{formatSchoolAddress(form)}</p>
            <p className="text-xs text-slate-600">
              {[form.telepon ? `Telp. ${form.telepon}` : '', form.email, form.website]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>

        <h2 className="my-6 text-center text-base font-bold uppercase text-[#0F2744]">
          Profil Identitas Satuan Pendidikan
        </h2>

        <table className="w-full text-sm">
          <tbody>
            {[
              ['Nama Sekolah', form.nama_sekolah],
              ['NPSN', form.npsn || '-'],
              ['Jenjang / Status', `${form.jenjang} / ${form.status_sekolah}`],
              ['Alamat', form.alamat || '-'],
              ['Desa / Kelurahan', form.desa_kelurahan || '-'],
              ['Kecamatan', form.kecamatan || '-'],
              ['Kabupaten / Kota', form.kabupaten_kota || '-'],
              ['Provinsi', form.provinsi || '-'],
              ['Kode Pos', form.kode_pos || '-'],
              ['Nomor Telepon', form.telepon || '-'],
              ['Email Sekolah', form.email || '-'],
              ['Website', form.website || '-'],
              ['Nama Kepala Sekolah', form.nama_kepala_sekolah || '-'],
              ['NIP Kepala Sekolah', form.nip_kepala_sekolah || '-'],
              ['Tahun Pelajaran Aktif', form.tahun_pelajaran_aktif],
              ['Semester Aktif', form.semester_aktif],
            ].map(([label, val]) => (
              <tr key={label}>
                <td className="w-1/3 font-semibold text-slate-800">{label}</td>
                <td className="text-slate-900">{val}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-12 flex justify-end">
          <div className="w-64 text-sm">
            <p>
              {form.kabupaten_kota || settings.report.kotaCetak || 'Tempat'},{' '}
              {formatDateLongID(todayISO())}
            </p>
            <p>Kepala Sekolah</p>
            <div className="h-16" />
            <p className="font-bold underline">
              {form.nama_kepala_sekolah || '........................................'}
            </p>
            <p>NIP. {form.nip_kepala_sekolah || '-'}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
