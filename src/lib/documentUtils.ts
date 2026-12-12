import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type {
  Guru,
  JenisPerangkat,
  Kelas,
  MataPelajaran,
  PerangkatPembelajaran,
  ReportConfig,
  Sekolah,
  SemesterType,
  StatusPerangkat,
} from '../types';
import {
  exportReportToPDF,
  exportRowsToCSV,
  exportRowsToExcel,
  exportWorkbookSheetsToExcel,
} from './exportUtils';
import { saveBlobFile, sanitizeFilename, type SaveFileResult } from './fileDownload';
import { dataUrlToBlob, fileToDataUrl, loadLocalDocumentFile } from './localDb';
import {
  DEFAULT_CREST_IMAGE,
  formatDateID,
  formatDateLongID,
  formatSchoolAddress,
  todayISO,
} from './utils';

export const JENIS_PERANGKAT_LIST: JenisPerangkat[] = [
  'Modul Ajar / RPP',
  'ATP / Silabus',
  'Capaian Pembelajaran (CP)',
  'Program Tahunan (Prota)',
  'Program Semester (Promes)',
  'KKTP / KKM',
  'LKPD / Bahan Ajar',
  'Instrumen Asesmen',
  'Lainnya',
];

export const STATUS_PERANGKAT_LIST: StatusPerangkat[] = [
  'Draf',
  'Siap Digunakan',
  'Disahkan',
  'Arsip',
];

export const FASE_LIST = ['Fase E', 'Fase F', 'Umum'];
export const TINGKAT_PERANGKAT_LIST = ['X', 'XI', 'XII', 'Semua'];

export const MAX_DOCUMENT_BYTES = 12 * 1024 * 1024; // 12 MB per document attachment

export interface PerangkatExportContext {
  sekolah: Sekolah;
  logoSrc?: string | null;
  reportConfig: ReportConfig;
  mapelMap: Map<string, MataPelajaran>;
  kelasMap: Map<string, Kelas>;
  guruMap: Map<string, Guru>;
  printedBy?: string;
}

export interface ExtractedDocumentDraft {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  extractedText: string;
  extractionNote: string;
  judul: string;
  jenis_perangkat: JenisPerangkat;
  id_mapel: string;
  tingkat: string;
  fase: string;
  alokasi_waktu: string;
  tujuan_pembelajaran: string;
  materi_pokok: string;
  kegiatan_pembelajaran: string;
  asesmen: string;
  media_sumber: string;
  catatan: string;
}

function getXlsx() {
  const mod = XLSX as unknown as { default?: typeof XLSX } & typeof XLSX;
  return mod.default?.utils ? mod.default : mod;
}

function getJSZip(): typeof JSZip {
  const mod = JSZip as unknown as { default?: typeof JSZip } & typeof JSZip;
  return typeof mod.default === 'function' ? mod.default : mod;
}

function getFileExt(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function cleanFileTitle(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '');
  return withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Perangkat Pembelajaran';
}

function normalizeTextLines(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripRtfText(raw: string): string {
  return normalizeTextLines(
    raw
      .replace(/\{\\([a-z0-9*]+)[^}]*\}/gi, '')
      .replace(/\\par[d]?/gi, '\n')
      .replace(/\\line/gi, '\n')
      .replace(/\\tab/gi, '  ')
      .replace(/\\'([0-9a-f]{2})/gi, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16))
      )
      .replace(/\\[a-z]+-?\d* ?/gi, '')
      .replace(/[{}]/g, '')
  );
}

function extractTextFromHtmlString(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return normalizeTextLines(html.replace(/<[^>]+>/g, ' '));
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
  const text = doc.body?.innerText || doc.body?.textContent || '';
  return normalizeTextLines(text);
}

async function extractTextFromDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const ZipLib = getJSZip();
  const zip = await ZipLib.loadAsync(buffer);
  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('Struktur berkas .docx tidak memuat word/document.xml.');
  }
  const xmlText = await docEntry.async('string');
  if (typeof DOMParser === 'undefined') {
    return normalizeTextLines(xmlText.replace(/<[^>]+>/g, ' '));
  }
  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlText, 'application/xml');
  if (xml.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Isi dokumen XML pada berkas .docx rusak atau tidak dapat dibaca.');
  }
  const paragraphs = Array.from(xml.getElementsByTagName('*')).filter(
    (el) => el.localName === 'p'
  );
  const lines: string[] = [];
  for (const p of paragraphs) {
    const texts = Array.from(p.getElementsByTagName('*'))
      .filter((el) => el.localName === 't' || el.localName === 'tab' || el.localName === 'br')
      .map((el) => {
        if (el.localName === 'tab') return '  ';
        if (el.localName === 'br') return '\n';
        return el.textContent || '';
      });
    const joined = texts.join('').trim();
    if (joined) lines.push(joined);
  }
  return normalizeTextLines(lines.join('\n'));
}

async function extractTextFromOdtBuffer(buffer: ArrayBuffer): Promise<string> {
  const ZipLib = getJSZip();
  const zip = await ZipLib.loadAsync(buffer);
  const contentEntry = zip.file('content.xml');
  if (!contentEntry) return '';
  const xmlText = await contentEntry.async('string');
  if (typeof DOMParser === 'undefined') {
    return normalizeTextLines(xmlText.replace(/<[^>]+>/g, ' '));
  }
  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlText, 'application/xml');
  if (xml.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Isi dokumen XML pada berkas .odt rusak atau tidak dapat dibaca.');
  }
  const paragraphs = Array.from(xml.getElementsByTagName('*')).filter(
    (el) => el.localName === 'p' || el.localName === 'h'
  );
  return normalizeTextLines(
    paragraphs
      .map((p) => (p.textContent || '').trim())
      .filter(Boolean)
      .join('\n')
  );
}

function extractTextFromExcelBuffer(buffer: ArrayBuffer): string {
  const xlsx = getXlsx();
  const wb = xlsx.read(buffer, { type: 'array' });
  const sheetNames = Array.isArray(wb?.SheetNames) ? wb.SheetNames : [];
  const parts: string[] = [];
  for (const name of sheetNames.slice(0, 4)) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const rows = xlsx.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    const lines = rows
      .map((r) => (Array.isArray(r) ? r : []).map((c) => String(c ?? '').trim()).filter(Boolean).join(' | '))
      .filter(Boolean);
    if (lines.length > 0) {
      parts.push(`[${name}]\n${lines.slice(0, 60).join('\n')}`);
    }
  }
  return normalizeTextLines(parts.join('\n\n'));
}

export function detectJenisPerangkat(text: string): JenisPerangkat {
  const q = text.toLowerCase();
  if (q.includes('modul ajar') || /\brpp\b/.test(q) || q.includes('rencana pelaksanaan')) {
    return 'Modul Ajar / RPP';
  }
  if (/\batp\b/.test(q) || q.includes('alur tujuan') || q.includes('silabus')) {
    return 'ATP / Silabus';
  }
  if (q.includes('capaian pembelajaran') || /\bcp\b/.test(q)) {
    return 'Capaian Pembelajaran (CP)';
  }
  if (q.includes('prota') || q.includes('program tahunan')) {
    return 'Program Tahunan (Prota)';
  }
  if (q.includes('promes') || q.includes('prosem') || q.includes('program semester')) {
    return 'Program Semester (Promes)';
  }
  if (q.includes('kktp') || /\bkkm\b/.test(q) || q.includes('kriteria ketercapaian')) {
    return 'KKTP / KKM';
  }
  if (q.includes('lkpd') || q.includes('lembar kerja') || q.includes('bahan ajar') || q.includes('handout')) {
    return 'LKPD / Bahan Ajar';
  }
  if (q.includes('asesmen') || q.includes('kisi-kisi') || q.includes('kisi kisi') || q.includes('bank soal') || q.includes('soal')) {
    return 'Instrumen Asesmen';
  }
  return 'Modul Ajar / RPP';
}

function detectTingkatAndFase(source: string): { tingkat: string; fase: string } {
  const normalized = ` ${source.toUpperCase()} `;
  if (/(?:KELAS|TINGKAT|KLS)\s*XII\b|\b12\b|\bXII\b/.test(normalized)) {
    return { tingkat: 'XII', fase: 'Fase F' };
  }
  if (/(?:KELAS|TINGKAT|KLS)\s*XI\b|\b11\b|\bXI\b/.test(normalized)) {
    return { tingkat: 'XI', fase: 'Fase F' };
  }
  if (/(?:KELAS|TINGKAT|KLS)\s*X\b|\b10\b|\bX\b/.test(normalized)) {
    return { tingkat: 'X', fase: 'Fase E' };
  }
  if (normalized.includes('FASE F')) return { tingkat: 'XI', fase: 'Fase F' };
  if (normalized.includes('FASE E')) return { tingkat: 'X', fase: 'Fase E' };
  return { tingkat: 'X', fase: 'Fase E' };
}

function detectAlokasiWaktu(text: string): string {
  const match = text.match(/(\d+\s*[x×]\s*\d+\s*menit|\d+\s*JP|\d+\s*Jam Pelajaran)/i);
  return match ? match[1].trim() : '';
}

function splitExtractedSections(text: string): {
  tujuan: string;
  materi: string;
  kegiatan: string;
  asesmen: string;
  media: string;
  catatan: string;
} {
  const result = {
    tujuan: '',
    materi: '',
    kegiatan: '',
    asesmen: '',
    media: '',
    catatan: '',
  };
  if (!text.trim()) return result;

  type SectionKey = keyof typeof result;
  const buckets: Record<SectionKey, string[]> = {
    tujuan: [],
    materi: [],
    kegiatan: [],
    asesmen: [],
    media: [],
    catatan: [],
  };

  let activeSection: SectionKey = 'materi';
  let foundExplicitHeading = false;

  const lines = text.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const cleanHeading = line
      .replace(/^(?:#+\s*|\*+\s*)+/, '')
      .replace(/^(?:[a-z0-9]{1,3}[\.\)]\s*)+/i, '')
      .replace(/\*+$/g, '')
      .trim()
      .toLowerCase();

    if (
      line.length <= 75 &&
      (cleanHeading.startsWith('tujuan pembelajaran') ||
        cleanHeading.startsWith('tujuan / capaian') ||
        cleanHeading.startsWith('tujuan & capaian') ||
        cleanHeading.startsWith('capaian pembelajaran') ||
        cleanHeading.startsWith('kompetensi dasar') ||
        cleanHeading.startsWith('indikator'))
    ) {
      activeSection = 'tujuan';
      foundExplicitHeading = true;
      continue;
    }
    if (
      line.length <= 75 &&
      (cleanHeading.startsWith('materi') ||
        cleanHeading.startsWith('pemahaman bermakna') ||
        cleanHeading.startsWith('ringkasan materi') ||
        cleanHeading.startsWith('pokok bahasan'))
    ) {
      activeSection = 'materi';
      foundExplicitHeading = true;
      continue;
    }
    if (
      line.length <= 75 &&
      (cleanHeading.startsWith('kegiatan pembelajaran') ||
        cleanHeading.startsWith('langkah pembelajaran') ||
        cleanHeading.startsWith('langkah / kegiatan') ||
        cleanHeading.startsWith('skenario pembelajaran') ||
        cleanHeading.startsWith('aktivitas pembelajaran'))
    ) {
      activeSection = 'kegiatan';
      foundExplicitHeading = true;
      continue;
    }
    if (
      line.length <= 75 &&
      (cleanHeading.startsWith('asesmen') ||
        cleanHeading.startsWith('rencana asesmen') ||
        cleanHeading.startsWith('penilaian') ||
        cleanHeading.startsWith('evaluasi') ||
        cleanHeading.startsWith('rubrik'))
    ) {
      activeSection = 'asesmen';
      foundExplicitHeading = true;
      continue;
    }
    if (
      line.length <= 75 &&
      (cleanHeading.startsWith('media') ||
        cleanHeading.startsWith('sarana') ||
        cleanHeading.startsWith('sumber belajar') ||
        cleanHeading.startsWith('alat dan bahan'))
    ) {
      activeSection = 'media';
      foundExplicitHeading = true;
      continue;
    }
    if (
      line.length <= 75 &&
      (cleanHeading.startsWith('catatan') ||
        cleanHeading.startsWith('refleksi') ||
        cleanHeading.startsWith('lampiran'))
    ) {
      activeSection = 'catatan';
      foundExplicitHeading = true;
      continue;
    }

    buckets[activeSection].push(line);
  }

  if (!foundExplicitHeading) {
    result.materi = text.slice(0, 4000);
    return result;
  }

  result.tujuan = buckets.tujuan.join('\n').slice(0, 3000);
  result.materi = buckets.materi.join('\n').slice(0, 4000);
  result.kegiatan = buckets.kegiatan.join('\n').slice(0, 4000);
  result.asesmen = buckets.asesmen.join('\n').slice(0, 3000);
  result.media = buckets.media.join('\n').slice(0, 2000);
  result.catatan = buckets.catatan.join('\n').slice(0, 2000);
  return result;
}

export async function extractDocumentFromFile(
  file: File,
  mapelList: MataPelajaran[]
): Promise<ExtractedDocumentDraft> {
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error(`Ukuran file "${file.name}" melebihi batas maksimal 12 MB.`);
  }

  const ext = getFileExt(file.name);
  const dataUrl = await fileToDataUrl(file);
  let extractedText = '';
  let extractionNote = '';

  try {
    if (ext === 'docx') {
      const buf = await file.arrayBuffer();
      extractedText = await extractTextFromDocxBuffer(buf);
      extractionNote = extractedText
        ? 'Isi dokumen Word (.docx) berhasil diekstrak otomatis.'
        : 'Dokumen .docx dilampirkan (tidak ditemukan paragraf teks).';
    } else if (ext === 'odt') {
      const buf = await file.arrayBuffer();
      extractedText = await extractTextFromOdtBuffer(buf);
      extractionNote = extractedText
        ? 'Isi dokumen OpenDocument (.odt) berhasil diekstrak.'
        : 'Dokumen .odt siap dilampirkan offline.';
    } else if (ext === 'txt' || ext === 'md' || ext === 'csv') {
      extractedText = normalizeTextLines(await file.text());
      extractionNote = `Teks ${ext.toUpperCase()} berhasil dibaca otomatis.`;
    } else if (ext === 'html' || ext === 'htm') {
      extractedText = extractTextFromHtmlString(await file.text());
      extractionNote = 'Konten dokumen HTML berhasil diekstrak.';
    } else if (ext === 'rtf') {
      extractedText = stripRtfText(await file.text());
      extractionNote = 'Teks dokumen RTF berhasil diekstrak.';
    } else if (ext === 'doc') {
      const raw = await file.text();
      if (raw.toLowerCase().includes('<html') || raw.toLowerCase().includes('<w:worddocument')) {
        extractedText = extractTextFromHtmlString(raw);
        extractionNote = 'Isi dokumen .doc berhasil diekstrak.';
      } else {
        extractionNote =
          'Berkas Word klasik (.doc) disimpan utuh sebagai lampiran offline. Lengkapi ringkasan bila perlu.';
      }
    } else if (ext === 'xlsx' || ext === 'xls') {
      const buf = await file.arrayBuffer();
      extractedText = extractTextFromExcelBuffer(buf);
      extractionNote = 'Data lembar kerja Excel berhasil diringkas dan berkas asli dilampirkan.';
    } else if (ext === 'pdf') {
      extractionNote =
        'Berkas PDF disimpan utuh di perangkat dan siap diunduh atau dilampirkan kapan saja.';
    } else {
      extractionNote = `Berkas ${ext ? `.${ext}` : 'dokumen'} disimpan utuh di penyimpanan lokal perangkat.`;
    }
  } catch (err) {
    extractionNote =
      err instanceof Error
        ? `File asli dilampirkan (catatan ekstrak: ${err.message})`
        : 'File asli dilampirkan di penyimpanan perangkat.';
  }

  const baseJudul = cleanFileTitle(file.name);
  const probeText = `${file.name}\n${extractedText.slice(0, 1200)}`;
  const jenis = detectJenisPerangkat(probeText);
  const { tingkat, fase } = detectTingkatAndFase(`${file.name} ${extractedText.slice(0, 600)}`);
  const alokasi = detectAlokasiWaktu(extractedText);

  const probeLower = probeText.toLowerCase();
  const matchedMapel =
    mapelList.find(
      (m) =>
        m.status === 'Aktif' &&
        (probeLower.includes(m.nama_mapel.toLowerCase()) ||
          (m.kode_mapel && probeLower.includes(m.kode_mapel.toLowerCase())))
    ) ||
    mapelList.find((m) => m.status === 'Aktif') ||
    null;

  const sections = splitExtractedSections(extractedText);

  return {
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    dataUrl,
    extractedText,
    extractionNote,
    judul: baseJudul,
    jenis_perangkat: jenis,
    id_mapel: matchedMapel?.id_mapel || '',
    tingkat,
    fase,
    alokasi_waktu: alokasi,
    tujuan_pembelajaran: sections.tujuan,
    materi_pokok: sections.materi,
    kegiatan_pembelajaran: sections.kegiatan,
    asesmen: sections.asesmen,
    media_sumber: sections.media,
    catatan: sections.catatan,
  };
}

function buildSectionParagraphs(heading: string, content: string): Paragraph[] {
  const safeContent = content.trim() || '-';
  const lines = safeContent.split('\n');
  return [
    new Paragraph({
      spacing: { before: 220, after: 80 },
      children: [
        new TextRun({
          text: heading,
          bold: true,
          size: 22,
          color: '0F2744',
          font: 'Calibri',
        }),
      ],
    }),
    ...lines.map(
      (line) =>
        new Paragraph({
          spacing: { after: 60, line: 276 },
          children: [
            new TextRun({
              text: line,
              size: 21,
              color: '1E293B',
              font: 'Calibri',
            }),
          ],
        })
    ),
  ];
}

function createInfoCell(text: string, bold = false, shaded = false): TableCell {
  return new TableCell({
    shading: shaded ? { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' } : undefined,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    children: [
      new Paragraph({
        children: [
          new TextRun({
            text: text || '-',
            bold,
            size: 20,
            color: bold ? '0F2744' : '1E293B',
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

export async function createPerangkatDocxBlob(
  item: PerangkatPembelajaran,
  ctx: PerangkatExportContext
): Promise<Blob> {
  const mapelName = ctx.mapelMap.get(item.id_mapel)?.nama_mapel || '-';
  const kelasName = item.id_kelas
    ? ctx.kelasMap.get(item.id_kelas)?.nama_kelas || '-'
    : `Semua Rombel Tingkat ${item.tingkat || '-'}`;
  const guru = ctx.guruMap.get(item.id_guru);
  const guruName = guru?.nama_lengkap || '-';
  const guruNip = guru?.nip || '-';

  const schoolTitle = (ctx.sekolah.nama_sekolah || 'SISTEM ADMINISTRASI GURU').toUpperCase();
  const schoolSub = [
    ctx.sekolah.jenjang ? `Jenjang ${ctx.sekolah.jenjang} ${ctx.sekolah.status_sekolah || ''}`.trim() : '',
    ctx.sekolah.npsn ? `NPSN: ${ctx.sekolah.npsn}` : '',
    ctx.sekolah.telepon ? `Telp. ${ctx.sekolah.telepon}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  const address = formatSchoolAddress(ctx.sekolah);
  const city = ctx.reportConfig.kotaCetak || ctx.sekolah.kabupaten_kota || 'Tempat';

  const metadataRows = [
    ['Jenis Perangkat', item.jenis_perangkat],
    ['Mata Pelajaran', mapelName],
    ['Tingkat / Fase / Kelas', `${item.tingkat || '-'} / ${item.fase || '-'} / ${kelasName}`],
    ['Tahun Pelajaran / Semester', `${item.tahun_pelajaran} · Semester ${item.semester}`],
    ['Alokasi Waktu / Pertemuan', `${item.alokasi_waktu || '-'} ${item.pertemuan_ke ? `(${item.pertemuan_ke})` : ''}`.trim()],
    ['Guru Pengampu', guruName],
    ['Status Dokumen', item.status],
  ];

  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
    },
    rows: metadataRows.map(
      ([label, val]) =>
        new TableRow({
          children: [createInfoCell(label, true, true), createInfoCell(val, false, false)],
        })
    ),
  });

  const signTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({ children: [new TextRun({ text: 'Mengetahui,', size: 20, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: 'Kepala Sekolah', size: 20, font: 'Calibri' })] }),
              new Paragraph({ spacing: { before: 700 }, children: [new TextRun({ text: ctx.sekolah.nama_kepala_sekolah || '........................................', bold: true, size: 20, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: `NIP. ${ctx.sekolah.nip_kepala_sekolah || '-'}`, size: 19, font: 'Calibri' })] }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({ children: [new TextRun({ text: `${city}, ${formatDateLongID(todayISO())}`, size: 20, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: 'Guru Mata Pelajaran', size: 20, font: 'Calibri' })] }),
              new Paragraph({ spacing: { before: 700 }, children: [new TextRun({ text: guruName !== '-' ? guruName : '........................................', bold: true, size: 20, font: 'Calibri' })] }),
              new Paragraph({ children: [new TextRun({ text: `NIP. ${guruNip}`, size: 19, font: 'Calibri' })] }),
            ],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 900, right: 1000, bottom: 900, left: 1000 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: schoolTitle, bold: true, size: 28, color: '0F2744', font: 'Calibri' }),
            ],
          }),
          ...(schoolSub
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: schoolSub, size: 18, color: '475569', font: 'Calibri' })],
                }),
              ]
            : []),
          ...(address
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 140 },
                  border: {
                    bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0F2744', space: 6 },
                  },
                  children: [new TextRun({ text: address, size: 18, color: '475569', font: 'Calibri' })],
                }),
              ]
            : []),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 200, after: 40 },
            children: [
              new TextRun({
                text: item.jenis_perangkat.toUpperCase(),
                bold: true,
                size: 24,
                color: '0F2744',
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 220 },
            children: [
              new TextRun({
                text: item.judul,
                bold: true,
                size: 26,
                color: '1E293B',
                font: 'Calibri',
              }),
            ],
          }),
          metaTable,
          ...buildSectionParagraphs('A. Tujuan / Capaian Pembelajaran', item.tujuan_pembelajaran),
          ...buildSectionParagraphs('B. Materi Pokok & Pemahaman Bermakna', item.materi_pokok),
          ...buildSectionParagraphs('C. Langkah / Kegiatan Pembelajaran', item.kegiatan_pembelajaran),
          ...buildSectionParagraphs('D. Rencana Asesmen / Penilaian', item.asesmen),
          ...buildSectionParagraphs('E. Media, Alat, & Sumber Belajar', item.media_sumber),
          ...(item.catatan.trim()
            ? buildSectionParagraphs('F. Catatan & Refleksi', item.catatan)
            : []),
          ...(item.lampiran_nama
            ? [
                new Paragraph({
                  spacing: { before: 180, after: 120 },
                  children: [
                    new TextRun({ text: 'Lampiran Berkas: ', bold: true, size: 20, font: 'Calibri' }),
                    new TextRun({ text: item.lampiran_nama, size: 20, color: '2563EB', font: 'Calibri' }),
                  ],
                }),
              ]
            : []),
          new Paragraph({ spacing: { before: 320 }, children: [] }),
          signTable,
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function exportPerangkatToWordDocx(
  item: PerangkatPembelajaran,
  ctx: PerangkatExportContext
): Promise<SaveFileResult> {
  const blob = await createPerangkatDocxBlob(item, ctx);
  const name = `${sanitizeFilename(item.jenis_perangkat, 'Perangkat')}_${sanitizeFilename(item.judul, item.id_perangkat)}.docx`;
  return saveBlobFile(blob, name);
}

export async function exportPerangkatBundleZip(
  items: PerangkatPembelajaran[],
  ctx: PerangkatExportContext,
  bundleName = 'Bundel_Perangkat_Pembelajaran'
): Promise<SaveFileResult> {
  const ZipLib = getJSZip();
  const zip = new ZipLib();
  const usedNames = new Set<string>();

  for (const item of items) {
    const docBlob = await createPerangkatDocxBlob(item, ctx);
    const mapelName = ctx.mapelMap.get(item.id_mapel)?.nama_mapel || 'Mapel';
    const base = sanitizeFilename(`${item.jenis_perangkat}_${mapelName}_${item.judul}`, item.id_perangkat);
    let fileName = `${base}.docx`;
    let idx = 2;
    while (usedNames.has(fileName)) {
      fileName = `${base}_${idx++}.docx`;
    }
    usedNames.add(fileName);
    zip.file(fileName, docBlob);

    if (item.lampiran_id) {
      const stored = await loadLocalDocumentFile(item.lampiran_id);
      if (stored) {
        const attachBlob = dataUrlToBlob(stored.dataUrl, stored.mimeType);
        zip.file(`Lampiran/${item.id_perangkat}_${sanitizeFilename(stored.name, 'lampiran')}`, attachBlob);
      }
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const stamp = formatDateID(todayISO()).replace(/\//g, '-');
  return saveBlobFile(zipBlob, `${sanitizeFilename(bundleName)}_${stamp}.zip`);
}

export async function exportPerangkatAttachmentsZip(
  items: PerangkatPembelajaran[],
  bundleName = 'Arsip_Lampiran_Perangkat'
): Promise<SaveFileResult & { count: number }> {
  const ZipLib = getJSZip();
  const zip = new ZipLib();
  const usedNames = new Set<string>();
  let count = 0;

  for (const item of items) {
    if (!item.lampiran_id) continue;
    const stored = await loadLocalDocumentFile(item.lampiran_id);
    if (!stored) continue;
    const attachBlob = dataUrlToBlob(stored.dataUrl, stored.mimeType);
    let fileName = sanitizeFilename(stored.name, `${item.id_perangkat}.bin`);
    if (usedNames.has(fileName)) {
      fileName = `${item.id_perangkat}_${fileName}`;
    }
    usedNames.add(fileName);
    zip.file(fileName, attachBlob);
    count++;
  }

  if (count === 0) {
    return {
      ok: false,
      error: 'Tidak ada perangkat terpilih yang memiliki berkas lampiran asli.',
      count: 0,
    };
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const stamp = formatDateID(todayISO()).replace(/\//g, '-');
  const res = await saveBlobFile(zipBlob, `${sanitizeFilename(bundleName)}_${stamp}.zip`);
  return { ...res, count };
}

export function buildPerangkatMarkdown(
  item: PerangkatPembelajaran,
  ctx: PerangkatExportContext
): string {
  const mapelName = ctx.mapelMap.get(item.id_mapel)?.nama_mapel || '-';
  const kelasName = item.id_kelas
    ? ctx.kelasMap.get(item.id_kelas)?.nama_kelas || '-'
    : `Semua Rombel Tingkat ${item.tingkat || '-'}`;
  const guruName = ctx.guruMap.get(item.id_guru)?.nama_lengkap || '-';

  return [
    `# ${item.judul}`,
    `**${item.jenis_perangkat}** · ${ctx.sekolah.nama_sekolah || 'Sekolah'}`,
    '',
    `- **Mata Pelajaran:** ${mapelName}`,
    `- **Tingkat / Fase / Kelas:** ${item.tingkat || '-'} / ${item.fase || '-'} / ${kelasName}`,
    `- **Tahun Pelajaran / Semester:** ${item.tahun_pelajaran} (${item.semester})`,
    `- **Alokasi Waktu:** ${item.alokasi_waktu || '-'} ${item.pertemuan_ke ? `(${item.pertemuan_ke})` : ''}`,
    `- **Guru Pengampu:** ${guruName}`,
    `- **Status:** ${item.status}`,
    ...(item.lampiran_nama ? [`- **Lampiran Dokumen:** ${item.lampiran_nama}`] : []),
    '',
    '## A. Tujuan / Capaian Pembelajaran',
    item.tujuan_pembelajaran.trim() || '-',
    '',
    '## B. Materi Pokok',
    item.materi_pokok.trim() || '-',
    '',
    '## C. Langkah / Kegiatan Pembelajaran',
    item.kegiatan_pembelajaran.trim() || '-',
    '',
    '## D. Rencana Asesmen',
    item.asesmen.trim() || '-',
    '',
    '## E. Media & Sumber Belajar',
    item.media_sumber.trim() || '-',
    ...(item.catatan.trim() ? ['', '## F. Catatan & Refleksi', item.catatan.trim()] : []),
  ].join('\n');
}

export async function exportPerangkatToMarkdown(
  items: PerangkatPembelajaran[],
  ctx: PerangkatExportContext,
  filenameBase = 'Perangkat_Pembelajaran'
): Promise<SaveFileResult> {
  const content = items.map((item) => buildPerangkatMarkdown(item, ctx)).join('\n\n---\n\n');
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const name =
    items.length === 1
      ? `${sanitizeFilename(items[0].judul, items[0].id_perangkat)}.md`
      : `${sanitizeFilename(filenameBase)}_${formatDateID(todayISO()).replace(/\//g, '-')}.md`;
  return saveBlobFile(blob, name);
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

export async function exportPerangkatToPDF(
  item: PerangkatPembelajaran,
  ctx: PerangkatExportContext
): Promise<SaveFileResult> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const logoData =
    (ctx.logoSrc ? await imageUrlToDataUrl(ctx.logoSrc) : null) ||
    (await imageUrlToDataUrl(DEFAULT_CREST_IMAGE));
  if (logoData) {
    doc.addImage(logoData, 'PNG', margin, 10, 18, 18);
  }

  const textCenterX = pageWidth / 2 + (logoData ? 6 : 0);
  doc.setTextColor(15, 39, 68);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text((ctx.sekolah.nama_sekolah || 'SISTEM ADMINISTRASI GURU').toUpperCase(), textCenterX, 15, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const subInfo = [
    ctx.sekolah.jenjang ? `Jenjang ${ctx.sekolah.jenjang} ${ctx.sekolah.status_sekolah || ''}`.trim() : '',
    ctx.sekolah.npsn ? `NPSN: ${ctx.sekolah.npsn}` : '',
    ctx.sekolah.telepon ? `Telp. ${ctx.sekolah.telepon}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (subInfo) doc.text(subInfo, textCenterX, 20, { align: 'center' });
  const address = formatSchoolAddress(ctx.sekolah);
  if (address) {
    doc.text(address, textCenterX, 24.5, { align: 'center', maxWidth: pageWidth - margin * 2 - 22 });
  }

  doc.setDrawColor(15, 39, 68);
  doc.setLineWidth(0.7);
  doc.line(margin, 31.5, pageWidth - margin, 31.5);
  doc.setLineWidth(0.2);
  doc.line(margin, 32.4, pageWidth - margin, 32.4);

  doc.setTextColor(15, 39, 68);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(item.jenis_perangkat.toUpperCase(), pageWidth / 2, 39, { align: 'center' });
  doc.setFontSize(12);
  const judulLines = doc.splitTextToSize(item.judul, pageWidth - margin * 2) as string[];
  doc.text(judulLines, pageWidth / 2, 44.5, { align: 'center' });
  const identityStartY = 44.5 + Math.max(1, judulLines.length) * 5.2 + 2;

  const mapelName = ctx.mapelMap.get(item.id_mapel)?.nama_mapel || '-';
  const kelasName = item.id_kelas
    ? ctx.kelasMap.get(item.id_kelas)?.nama_kelas || '-'
    : `Semua Rombel Tingkat ${item.tingkat || '-'}`;
  const guru = ctx.guruMap.get(item.id_guru);

  autoTable(doc, {
    startY: identityStartY,
    head: [['Komponen Identitas', 'Keterangan']],
    body: [
      ['Mata Pelajaran', mapelName],
      ['Tingkat / Fase / Kelas', `${item.tingkat || '-'} / ${item.fase || '-'} / ${kelasName}`],
      ['Tahun Pelajaran / Semester', `${item.tahun_pelajaran} · Semester ${item.semester}`],
      ['Alokasi Waktu / Pertemuan', `${item.alokasi_waktu || '-'} ${item.pertemuan_ke ? `(${item.pertemuan_ke})` : ''}`.trim()],
      ['Guru Pengampu', guru?.nama_lengkap || '-'],
      ['Status Dokumen', item.status],
    ],
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2, textColor: [15, 23, 42], lineColor: [203, 213, 225] },
    headStyles: { fillColor: [15, 39, 68], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold', fillColor: [248, 250, 252] } },
  });

  const sections: Array<[string, string]> = [
    ['A. Tujuan / Capaian Pembelajaran', item.tujuan_pembelajaran.trim() || '-'],
    ['B. Materi Pokok', item.materi_pokok.trim() || '-'],
    ['C. Langkah / Kegiatan Pembelajaran', item.kegiatan_pembelajaran.trim() || '-'],
    ['D. Rencana Asesmen', item.asesmen.trim() || '-'],
    ['E. Media, Alat, & Sumber Belajar', item.media_sumber.trim() || '-'],
  ];
  if (item.catatan.trim()) {
    sections.push(['F. Catatan & Refleksi', item.catatan.trim()]);
  }

  const startContentY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 95) + 5;

  autoTable(doc, {
    startY: startContentY,
    head: [['Bagian Perangkat Pembelajaran', 'Uraian']],
    body: sections,
    margin: { left: margin, right: margin, bottom: 18 },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42], lineColor: [203, 213, 225], overflow: 'linebreak' },
    headStyles: { fillColor: [15, 39, 68], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold', fillColor: [248, 250, 252] } },
    didDrawPage: (hookData) => {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Tanggal cetak: ${formatDateID(todayISO())}`, margin, pageHeight - 7);
      doc.text(`Halaman ${hookData.pageNumber}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
    },
  });

  let sigY =
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 140) + 8;
  if (sigY > pageHeight - 40) {
    doc.addPage();
    sigY = 22;
  }
  const city = ctx.reportConfig.kotaCetak || ctx.sekolah.kabupaten_kota || 'Tempat';
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  if (ctx.reportConfig.tampilkanTtdKepsek) {
    const leftX = margin + 6;
    doc.setFont('helvetica', 'normal');
    doc.text('Mengetahui,', leftX, sigY + 4.5);
    doc.text('Kepala Sekolah', leftX, sigY + 9);
    doc.setFont('helvetica', 'bold');
    doc.text(ctx.sekolah.nama_kepala_sekolah || '........................................', leftX, sigY + 26);
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP. ${ctx.sekolah.nip_kepala_sekolah || '-'}`, leftX, sigY + 30.2);
  }

  if (ctx.reportConfig.tampilkanTtdWali) {
    const rightX = pageWidth - margin - 62;
    doc.setFont('helvetica', 'normal');
    doc.text(`${city}, ${formatDateLongID(todayISO())}`, rightX, sigY);
    doc.text('Guru Mata Pelajaran', rightX, sigY + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.text(guru?.nama_lengkap || '........................................', rightX, sigY + 26);
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP. ${guru?.nip || '-'}`, rightX, sigY + 30.2);
  }

  const filename = `${sanitizeFilename(item.jenis_perangkat, 'Perangkat')}_${sanitizeFilename(item.judul, item.id_perangkat)}.pdf`;
  return saveBlobFile(doc.output('blob'), filename);
}

export async function exportPerangkatListToPDF(
  items: PerangkatPembelajaran[],
  ctx: PerangkatExportContext,
  subtitle: string
): Promise<SaveFileResult> {
  const headers = [
    'No',
    'Jenis Perangkat',
    'Judul',
    'Mata Pelajaran',
    'Tingkat / Kelas',
    'Alokasi',
    'Guru Pengampu',
    'Lampiran',
    'Status',
  ];
  const rows = items.map((item, idx) => [
    idx + 1,
    item.jenis_perangkat,
    item.judul,
    ctx.mapelMap.get(item.id_mapel)?.nama_mapel || '-',
    item.id_kelas
      ? `${item.tingkat} · ${ctx.kelasMap.get(item.id_kelas)?.nama_kelas || '-'}`
      : `${item.tingkat || '-'} · Semua Rombel`,
    item.alokasi_waktu || '-',
    ctx.guruMap.get(item.id_guru)?.nama_lengkap || '-',
    item.lampiran_nama || '-',
    item.status,
  ]);
  return exportReportToPDF({
    filename: `Daftar_Perangkat_Pembelajaran_${formatDateID(todayISO()).replace(/\//g, '-')}`,
    title: 'DAFTAR PERANGKAT PEMBELAJARAN',
    subtitle,
    orientation: 'landscape',
    sekolah: ctx.sekolah,
    logoSrc: ctx.logoSrc,
    reportConfig: ctx.reportConfig,
    headers,
    rows,
    printedBy: ctx.printedBy,
  });
}

export const PERANGKAT_IMPORT_HEADERS = [
  'Jenis Perangkat',
  'Judul Perangkat',
  'Mata Pelajaran',
  'Tingkat (X/XI/XII/Semua)',
  'Kelas (opsional)',
  'Fase',
  'Tahun Pelajaran',
  'Semester (Ganjil/Genap)',
  'Alokasi Waktu',
  'Pertemuan Ke',
  'Guru Pengampu',
  'Tujuan Pembelajaran',
  'Materi Pokok',
  'Kegiatan Pembelajaran',
  'Asesmen',
  'Media & Sumber Belajar',
  'Catatan',
  'Status (Draf/Siap Digunakan/Disahkan/Arsip)',
] as const;

export function downloadPerangkatTemplateExcel(opts: {
  sampleMapel?: string;
  sampleGuru?: string;
  tahun: string;
  semester: SemesterType;
}): Promise<SaveFileResult> {
  const sampleRow = [
    'Modul Ajar / RPP',
    'Persamaan Linear Dua Variabel',
    opts.sampleMapel || 'Matematika',
    'X',
    '',
    'Fase E',
    opts.tahun,
    opts.semester,
    '4 x 45 Menit',
    'Pertemuan 1-2',
    opts.sampleGuru || '',
    'Peserta didik mampu memodelkan dan menyelesaikan sistem persamaan linear dua variabel.',
    'Konsep SPLDV, metode substitusi, eliminasi, dan grafik.',
    'Pendahuluan (15 menit), Eksplorasi masalah kontekstual (60 menit), Refleksi (15 menit).',
    'Asesmen formatif melalui LKPD dan kuis singkat.',
    'Buku Paket Kurikulum Merdeka, papan tulis, LKPD.',
    'Disiapkan untuk pertemuan minggu ke-2.',
    'Siap Digunakan',
  ];

  const guideRows: Array<Array<string>> = [
    ['Kolom Wajib', 'Jenis Perangkat dan Judul Perangkat wajib diisi.'],
    ['Jenis Perangkat', JENIS_PERANGKAT_LIST.join(', ')],
    ['Mata Pelajaran & Guru', 'Isi sesuai nama/kode mata pelajaran dan nama guru di database sekolah.'],
    ['Tingkat & Fase', 'Isi X, XI, XII, atau Semua. Fase: Fase E, Fase F, atau Umum.'],
    ['Status Dokumen', STATUS_PERANGKAT_LIST.join(', ')],
  ];

  return exportWorkbookSheetsToExcel('Template_Impor_Perangkat_Pembelajaran_SAG.xlsx', [
    { name: 'TEMPLATE_PERANGKAT', headers: [...PERANGKAT_IMPORT_HEADERS], rows: [sampleRow] },
    { name: 'PETUNJUK', headers: ['Aturan', 'Penjelasan'], rows: guideRows },
  ]);
}

export function downloadPerangkatTemplateCSV(opts: {
  sampleMapel?: string;
  sampleGuru?: string;
  tahun: string;
  semester: SemesterType;
}): Promise<SaveFileResult> {
  const sampleRow = [
    'Modul Ajar / RPP',
    'Persamaan Linear Dua Variabel',
    opts.sampleMapel || 'Matematika',
    'X',
    '',
    'Fase E',
    opts.tahun,
    opts.semester,
    '4 x 45 Menit',
    'Pertemuan 1-2',
    opts.sampleGuru || '',
    'Peserta didik mampu memodelkan SPLDV.',
    'Konsep SPLDV, metode substitusi dan eliminasi.',
    'Pendahuluan, diskusi kelompok, presentasi, penutup.',
    'Kuis formatif dan observasi diskusi.',
    'Buku Paket dan LKPD.',
    '',
    'Siap Digunakan',
  ];
  return exportRowsToCSV(
    'Template_Impor_Perangkat_Pembelajaran_SAG.csv',
    [...PERANGKAT_IMPORT_HEADERS],
    [sampleRow]
  );
}

export function exportPerangkatListToExcel(
  items: PerangkatPembelajaran[],
  ctx: PerangkatExportContext,
  filenameBase = 'Daftar_Perangkat_Pembelajaran'
): Promise<SaveFileResult> {
  const headers = [
    'ID Perangkat',
    ...PERANGKAT_IMPORT_HEADERS,
    'Nama Lampiran File',
    'Diperbarui Pada',
  ];
  const rows = items.map((p) => [
    p.id_perangkat,
    p.jenis_perangkat,
    p.judul,
    ctx.mapelMap.get(p.id_mapel)?.nama_mapel || '-',
    p.tingkat || '-',
    p.id_kelas ? ctx.kelasMap.get(p.id_kelas)?.nama_kelas || '-' : '',
    p.fase || '-',
    p.tahun_pelajaran,
    p.semester,
    p.alokasi_waktu,
    p.pertemuan_ke,
    ctx.guruMap.get(p.id_guru)?.nama_lengkap || '-',
    p.tujuan_pembelajaran,
    p.materi_pokok,
    p.kegiatan_pembelajaran,
    p.asesmen,
    p.media_sumber,
    p.catatan,
    p.status,
    p.lampiran_nama || '-',
    p.diperbarui_pada,
  ]);
  const stamp = formatDateID(todayISO()).replace(/\//g, '-');
  return exportRowsToExcel(`${sanitizeFilename(filenameBase)}_${stamp}`, 'PERANGKAT', headers, rows);
}

export function exportPerangkatListToCSV(
  items: PerangkatPembelajaran[],
  ctx: PerangkatExportContext,
  filenameBase = 'Daftar_Perangkat_Pembelajaran'
): Promise<SaveFileResult> {
  const headers = [
    'ID Perangkat',
    ...PERANGKAT_IMPORT_HEADERS,
    'Nama Lampiran File',
    'Diperbarui Pada',
  ];
  const rows = items.map((p) => [
    p.id_perangkat,
    p.jenis_perangkat,
    p.judul,
    ctx.mapelMap.get(p.id_mapel)?.nama_mapel || '-',
    p.tingkat || '-',
    p.id_kelas ? ctx.kelasMap.get(p.id_kelas)?.nama_kelas || '-' : '',
    p.fase || '-',
    p.tahun_pelajaran,
    p.semester,
    p.alokasi_waktu,
    p.pertemuan_ke,
    ctx.guruMap.get(itemMapelIdOrFallback(p.id_guru))?.nama_lengkap || '-',
    p.tujuan_pembelajaran,
    p.materi_pokok,
    p.kegiatan_pembelajaran,
    p.asesmen,
    p.media_sumber,
    p.catatan,
    p.status,
    p.lampiran_nama || '-',
    p.diperbarui_pada,
  ]);
  const stamp = formatDateID(todayISO()).replace(/\//g, '-');
  return exportRowsToCSV(`${sanitizeFilename(filenameBase)}_${stamp}`, headers, rows);
}

function itemMapelIdOrFallback(val: string): string {
  return val;
}
