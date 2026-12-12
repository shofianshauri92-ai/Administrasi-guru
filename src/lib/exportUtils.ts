import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Kelas, ReportConfig, Sekolah, Siswa } from '../types';
import { saveBlobFile, type SaveFileResult } from './fileDownload';
import {
  DEFAULT_CREST_IMAGE,
  formatDateID,
  formatDateLongID,
  formatSchoolAddress,
  todayISO,
} from './utils';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function getXlsx() {
  const mod = XLSX as unknown as { default?: typeof XLSX } & typeof XLSX;
  return mod.default?.utils ? mod.default : mod;
}

function writeWorkbookBlob(wb: XLSX.WorkBook): Blob {
  const xlsx = getXlsx();
  const data = xlsx.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer | ArrayLike<number>;
  const buffer = data instanceof ArrayBuffer ? data : Uint8Array.from(data).buffer;
  return new Blob([buffer], { type: XLSX_MIME });
}

export function exportRowsToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<SaveFileResult> {
  const xlsx = getXlsx();
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Data';
  const wb = xlsx.utils.book_new();
  const ws = xlsx.utils.aoa_to_sheet([headers, ...rows]);
  const colWidths = headers.map((h, i) => {
    const maxLen = Math.max(
      h.length,
      ...rows.map((r) => String(r[i] ?? '').length)
    );
    return { wch: Math.min(Math.max(maxLen + 3, 10), 42) };
  });
  ws['!cols'] = colWidths;
  xlsx.utils.book_append_sheet(wb, ws, safeSheet);
  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  return saveBlobFile(writeWorkbookBlob(wb), finalName);
}

export function exportRowsToCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<SaveFileResult> {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\r\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  return triggerBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export interface ExcelSheetInput {
  name: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

export function exportWorkbookSheetsToExcel(
  filename: string,
  sheets: ExcelSheetInput[]
): Promise<SaveFileResult> {
  const xlsx = getXlsx();
  const wb = xlsx.utils.book_new();
  const usedNames = new Set<string>();

  sheets.forEach((sheet, idx) => {
    const baseName =
      sheet.name.replace(/[\\/?*[\]:]/g, '').trim().slice(0, 31) || `Sheet${idx + 1}`;
    let safeName = baseName;
    let suffix = 2;
    while (usedNames.has(safeName)) {
      const tail = `_${suffix++}`;
      safeName = `${baseName.slice(0, 31 - tail.length)}${tail}`;
    }
    usedNames.add(safeName);

    const ws = xlsx.utils.aoa_to_sheet([sheet.headers, ...sheet.rows]);
    ws['!cols'] = sheet.headers.map((h, i) => {
      const maxLen = Math.max(
        h.length,
        ...sheet.rows.map((r) => String(r[i] ?? '').length)
      );
      return { wch: Math.min(Math.max(maxLen + 3, 10), 42) };
    });
    xlsx.utils.book_append_sheet(wb, ws, safeName);
  });

  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  return saveBlobFile(writeWorkbookBlob(wb), finalName);
}

export function triggerBlobDownload(blob: Blob, filename: string): Promise<SaveFileResult> {
  return saveBlobFile(blob, filename);
}

export interface GradeTemplateOptions {
  filename: string;
  headers: string[];
  rows: Array<Array<string | number>>;
  guideRows: Array<[string, string]>;
}

export function downloadGradeTemplateExcel(opts: GradeTemplateOptions): Promise<SaveFileResult> {
  return exportWorkbookSheetsToExcel(opts.filename, [
    { name: 'TEMPLATE_NILAI', headers: opts.headers, rows: opts.rows },
    { name: 'PETUNJUK', headers: ['Aturan', 'Penjelasan'], rows: opts.guideRows },
  ]);
}

export function downloadGradeTemplateCSV(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<SaveFileResult> {
  return exportRowsToCSV(filename, headers, rows);
}

export const STUDENT_IMPORT_HEADERS = [
  'NIS',
  'NISN',
  'Nama Lengkap',
  'Jenis Kelamin (L/P)',
  'Tempat Lahir',
  'Tanggal Lahir (DD/MM/YYYY)',
  'Agama',
  'Alamat',
  'No HP Siswa',
  'Nama Ayah',
  'Nama Ibu',
  'No HP Orang Tua/Wali',
  'Asal Sekolah',
  'Tahun Masuk',
  'Nama Kelas',
  'Status (Aktif/Lulus/Pindah/Nonaktif)',
] as const;

function buildStudentSampleRow(sampleClassName: string): string[] {
  return [
    '2026001',
    '0091234567',
    'Contoh Nama Siswa',
    'L',
    'Bandung',
    '15/05/2010',
    'Islam',
    'Jl. Merdeka No. 10',
    '081234567890',
    'Nama Ayah',
    'Nama Ibu',
    '081298765432',
    'SMP Negeri 1',
    '2026',
    sampleClassName,
    'Aktif',
  ];
}

export function downloadStudentTemplateExcel(sampleClassName = 'X-1'): Promise<SaveFileResult> {
  const xlsx = getXlsx();
  const guideRows: Array<Array<string>> = [
    ['Kolom Wajib', 'Nama Lengkap dan Jenis Kelamin (L/P). Kolom NIS dan NISN bersifat opsional (boleh dikosongkan).'],
    ['Identitas Unik', 'Jika diisi, NIS dan NISN tidak boleh ganda dengan data yang sudah ada maupun antar baris impor.'],
    ['Format Tanggal Lahir', 'Gunakan format DD/MM/YYYY, misalnya 17/08/2010'],
    ['Nama Kelas', 'Sesuaikan persis dengan nama rombongan belajar pada menu Pengaturan / Kelas (opsional saat impor awal).'],
    ['Status Siswa', 'Pilih salah satu: Aktif, Lulus, Pindah, atau Nonaktif (default: Aktif).'],
  ];

  const wb = xlsx.utils.book_new();
  const wsData = xlsx.utils.aoa_to_sheet([
    [...STUDENT_IMPORT_HEADERS],
    buildStudentSampleRow(sampleClassName),
  ]);
  wsData['!cols'] = STUDENT_IMPORT_HEADERS.map((h) => ({ wch: Math.max(h.length + 3, 16) }));
  const wsGuide = xlsx.utils.aoa_to_sheet([['Aturan', 'Penjelasan'], ...guideRows]);
  wsGuide['!cols'] = [{ wch: 24 }, { wch: 80 }];

  xlsx.utils.book_append_sheet(wb, wsData, 'TEMPLATE_SISWA');
  xlsx.utils.book_append_sheet(wb, wsGuide, 'PETUNJUK');
  return saveBlobFile(writeWorkbookBlob(wb), 'Template_Impor_Siswa_SAG.xlsx');
}

export function downloadStudentTemplateCSV(sampleClassName = 'X-1'): Promise<SaveFileResult> {
  return exportRowsToCSV(
    'Template_Impor_Siswa_SAG.csv',
    [...STUDENT_IMPORT_HEADERS],
    [buildStudentSampleRow(sampleClassName)]
  );
}

export async function parseSpreadsheetFile(file: File): Promise<string[][]> {
  const xlsx = getXlsx();
  const buffer = await file.arrayBuffer();
  const wb = xlsx.read(buffer, { type: 'array', cellDates: true });
  const sheetNames = Array.isArray(wb?.SheetNames) ? wb.SheetNames : [];
  const firstSheet = sheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  if (!ws) return [];
  const raw = xlsx.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  return raw.map((row) =>
    (Array.isArray(row) ? row : []).map((cell) => {
      if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
        const d = String(cell.getDate()).padStart(2, '0');
        const m = String(cell.getMonth() + 1).padStart(2, '0');
        const y = cell.getFullYear();
        return `${d}/${m}/${y}`;
      }
      return String(cell ?? '').trim();
    })
  );
}

export function mapStudentsForExport(
  students: Siswa[],
  kelasMap: Map<string, Kelas>
): { headers: string[]; rows: string[][] } {
  const headers = [
    'ID Siswa',
    'NIS',
    'NISN',
    'Nama Lengkap',
    'JK',
    'Tempat Lahir',
    'Tanggal Lahir',
    'Agama',
    'Alamat',
    'No HP Siswa',
    'Nama Ayah',
    'Nama Ibu',
    'No HP Ortu/Wali',
    'Asal Sekolah',
    'Tahun Masuk',
    'Kelas',
    'Status',
  ];
  const rows = students.map((s) => [
    s.id_siswa,
    s.nis,
    s.nisn,
    s.nama_lengkap,
    s.jenis_kelamin,
    s.tempat_lahir,
    formatDateID(s.tanggal_lahir),
    s.agama,
    s.alamat,
    s.no_hp_siswa,
    s.nama_ayah,
    s.nama_ibu,
    s.no_hp_ortu,
    s.asal_sekolah,
    s.tahun_masuk,
    kelasMap.get(s.id_kelas)?.nama_kelas || '-',
    s.status,
  ]);
  return { headers, rows };
}

async function imageUrlToDataUrl(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        if (!img.width || !img.height) return resolve(null);
        const canvas = document.createElement('canvas');
        const size = 160;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        const ratio = Math.min(size / img.width, size / img.height);
        const w = img.width * ratio;
        const h = img.height * ratio;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export interface PdfReportOptions {
  filename: string;
  title: string;
  subtitle?: string;
  period?: string;
  orientation?: 'portrait' | 'landscape';
  sekolah: Sekolah;
  logoSrc?: string | null;
  reportConfig: ReportConfig;
  headers: string[];
  rows: Array<Array<string | number>>;
  numericColumns?: number[];
  summaryLines?: string[];
  rightSignerTitle?: string;
  rightSignerName?: string;
  rightSignerNip?: string;
  printedBy?: string;
}

export async function exportReportToPDF(opts: PdfReportOptions): Promise<SaveFileResult> {
  const orientation = opts.orientation || opts.reportConfig.orientasiDefault || 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  // Header Logo
  const logoData =
    (opts.logoSrc ? await imageUrlToDataUrl(opts.logoSrc) : null) ||
    (await imageUrlToDataUrl(DEFAULT_CREST_IMAGE));
  if (logoData) {
    doc.addImage(logoData, 'PNG', margin, 10, 18, 18);
  }

  // Kop Surat
  const textCenterX = pageWidth / 2 + (logoData ? 6 : 0);
  doc.setTextColor(15, 39, 68);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text((opts.sekolah.nama_sekolah || 'SISTEM ADMINISTRASI GURU').toUpperCase(), textCenterX, 15, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const subInfo = [
    opts.sekolah.jenjang ? `Jenjang ${opts.sekolah.jenjang} ${opts.sekolah.status_sekolah || ''}`.trim() : '',
    opts.sekolah.npsn ? `NPSN: ${opts.sekolah.npsn}` : '',
    opts.sekolah.telepon ? `Telp. ${opts.sekolah.telepon}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (subInfo) {
    doc.text(subInfo, textCenterX, 20, { align: 'center' });
  }
  const address = formatSchoolAddress(opts.sekolah);
  if (address) {
    doc.text(address, textCenterX, 24.5, { align: 'center', maxWidth: pageWidth - margin * 2 - 22 });
  }
  const webEmail = [opts.sekolah.email, opts.sekolah.website].filter(Boolean).join('  |  ');
  if (webEmail) {
    doc.setFontSize(8);
    doc.text(webEmail, textCenterX, 28.5, { align: 'center' });
  }

  doc.setDrawColor(15, 39, 68);
  doc.setLineWidth(0.7);
  doc.line(margin, 31.5, pageWidth - margin, 31.5);
  doc.setLineWidth(0.2);
  doc.line(margin, 32.4, pageWidth - margin, 32.4);

  // Report title
  doc.setTextColor(15, 39, 68);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(opts.title.toUpperCase(), pageWidth / 2, 39, { align: 'center' });

  let cursorY = 43.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (opts.subtitle) {
    doc.text(opts.subtitle, pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 4.2;
  }
  if (opts.period) {
    doc.text(`Periode: ${opts.period}`, pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 4.5;
  }

  const columnStyles: Record<number, { halign: 'right' }> = {};
  (opts.numericColumns || []).forEach((colIdx) => {
    columnStyles[colIdx] = { halign: 'right' };
  });

  autoTable(doc, {
    startY: cursorY + 1,
    head: [opts.headers],
    body:
      opts.rows.length > 0
        ? opts.rows
        : [
            [
              {
                content: 'Tidak ada data untuk filter yang dipilih.',
                colSpan: Math.max(1, opts.headers.length),
                styles: { halign: 'center' },
              },
            ],
          ],
    margin: { left: margin, right: margin, bottom: 18 },
    theme: 'grid',
    styles: {
      fontSize: opts.headers.length > 10 ? 6.8 : 8,
      cellPadding: opts.headers.length > 10 ? 1.5 : 2.1,
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 39, 68],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    didDrawPage: (hookData) => {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      const footerLeft = opts.reportConfig.tampilkanPetugas && opts.printedBy
        ? `Dicetak oleh: ${opts.printedBy}  |  Tanggal: ${formatDateID(todayISO())}`
        : `Tanggal cetak: ${formatDateID(todayISO())}`;
      doc.text(footerLeft, margin, pageHeight - 7);
      doc.text(`Halaman ${hookData.pageNumber}`, pageWidth - margin, pageHeight - 7, {
        align: 'right',
      });
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY + 20;
  let sigY = finalY + 7;

  if (opts.summaryLines && opts.summaryLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    for (const line of opts.summaryLines) {
      if (sigY > pageHeight - 25) {
        doc.addPage();
        sigY = 20;
      }
      doc.text(line, margin, sigY);
      sigY += 4.3;
    }
    sigY += 4;
  }

  if (opts.reportConfig.tampilkanTtdKepsek || opts.reportConfig.tampilkanTtdWali) {
    if (sigY > pageHeight - 40) {
      doc.addPage();
      sigY = 22;
    }
    const city = opts.reportConfig.kotaCetak || opts.sekolah.kabupaten_kota || 'Tempat';
    const dateText = `${city}, ${formatDateLongID(todayISO())}`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);

    if (opts.reportConfig.tampilkanTtdKepsek) {
      const leftX = margin + 8;
      doc.text('Mengetahui,', leftX, sigY + 4.5);
      doc.text('Kepala Sekolah', leftX, sigY + 9);
      doc.setFont('helvetica', 'bold');
      doc.text(opts.sekolah.nama_kepala_sekolah || '........................................', leftX, sigY + 26);
      doc.setFont('helvetica', 'normal');
      doc.text(`NIP. ${opts.sekolah.nip_kepala_sekolah || '-'}`, leftX, sigY + 30.2);
    }

    if (opts.reportConfig.tampilkanTtdWali) {
      const rightX = pageWidth - margin - 62;
      doc.text(dateText, rightX, sigY);
      doc.text(opts.rightSignerTitle || 'Guru / Wali Kelas', rightX, sigY + 4.5);
      doc.setFont('helvetica', 'bold');
      doc.text(opts.rightSignerName || '........................................', rightX, sigY + 26);
      doc.setFont('helvetica', 'normal');
      doc.text(`NIP. ${opts.rightSignerNip || '-'}`, rightX, sigY + 30.2);
    }
  }

  const finalName = opts.filename.endsWith('.pdf') ? opts.filename : `${opts.filename}.pdf`;
  const pdfBlob = doc.output('blob');
  return saveBlobFile(pdfBlob, finalName);
}
