import type { LocalBackupSummary, SchoolDatabase, SheetName } from '../types';
import { saveBlobFile, type SaveFileResult } from './fileDownload';
import { createEmptyDatabase, SHEET_NAMES, SHEET_SCHEMAS } from './schema';
import { generateUniqueId, nowTimestampID } from './utils';

const DB_NAME = 'sistem_administrasi_guru_db';
const DB_VERSION = 2;
const STORE_KV = 'kv';
const STORE_LOGOS = 'logos';
const STORE_BACKUPS = 'backups';
const STORE_DOCUMENTS = 'documents';
const DB_KEY = 'school_db';
const LOGO_KEY = 'school_logo';

const LS_DB_KEY = 'sag_local_db_v1';
const LS_LOGO_KEY = 'sag_local_logo_v1';
const LS_BACKUPS_KEY = 'sag_local_backups_v1';
const LS_DOCUMENTS_KEY = 'sag_local_documents_v1';

export interface StoredDocumentFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  updatedAt: string;
}

interface StoredLogoRecord {
  id: string;
  dataUrl: string;
  fileName: string;
  mimeType: string;
  updatedAt: string;
}

interface StoredBackupRecord {
  id: string;
  name: string;
  createdAt: string;
  sizeBytes: number;
  data: SchoolDatabase;
  logoDataUrl: string | null;
}

export interface BackupPayload {
  format: 'sistem-administrasi-guru-backup';
  version: 1;
  exportedAt: string;
  schoolName: string;
  data: SchoolDatabase;
  logoDataUrl: string | null;
}

export type StorageEngine = 'indexeddb' | 'localstorage';

let dbPromise: Promise<IDBDatabase | null> | null = null;
let activeEngine: StorageEngine = 'indexeddb';
let writeQueue: Promise<unknown> = Promise.resolve();

export function enqueueLocalWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function getActiveStorageEngine(): StorageEngine {
  return activeEngine;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
    activeEngine = 'localstorage';
    dbPromise = Promise.resolve(null);
    return dbPromise;
  }

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
        if (!db.objectStoreNames.contains(STORE_LOGOS)) {
          db.createObjectStore(STORE_LOGOS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
          db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_DOCUMENTS)) {
          db.createObjectStore(STORE_DOCUMENTS, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        activeEngine = 'indexeddb';
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        activeEngine = 'localstorage';
        resolve(null);
      };
      request.onblocked = () => {
        dbPromise = null;
        activeEngine = 'localstorage';
        resolve(null);
      };
    } catch {
      dbPromise = null;
      activeEngine = 'localstorage';
      resolve(null);
    }
  });

  return dbPromise;
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Gagal mengakses penyimpanan perangkat.'));
  });
}

function idbTransactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Transaksi penyimpanan perangkat gagal.'));
    tx.onabort = () => reject(tx.error || new Error('Transaksi penyimpanan perangkat dibatalkan.'));
  });
}

function byteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

export function normalizeDatabase(raw: unknown): SchoolDatabase {
  const base = createEmptyDatabase();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as Record<string, unknown>;

  for (const sheetName of SHEET_NAMES) {
    const incoming = record[sheetName];
    if (!Array.isArray(incoming)) continue;
    const columns = SHEET_SCHEMAS[sheetName];
    const normalizedRows = incoming
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => {
        const row: Record<string, string> = {};
        for (const col of columns) {
          const val = item[col];
          row[col] = val === null || val === undefined ? '' : String(val);
        }
        return row;
      });
    (base as unknown as Record<SheetName, Record<string, string>[]>)[sheetName] = normalizedRows;
  }

  return base;
}

function safeReadLocalStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteLocalStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new Error('Kapasitas penyimpanan browser penuh. Hapus beberapa cadangan lama lalu coba lagi.');
  }
}

export async function loadLocalDatabase(): Promise<SchoolDatabase> {
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_KV)) {
    try {
      const tx = db.transaction(STORE_KV, 'readonly');
      const stored = await idbRequest<unknown>(tx.objectStore(STORE_KV).get(DB_KEY));
      if (stored) {
        return normalizeDatabase(stored);
      }
      return createEmptyDatabase();
    } catch {
      activeEngine = 'localstorage';
    }
  }
  const fallback = safeReadLocalStorage<unknown>(LS_DB_KEY, null);
  return normalizeDatabase(fallback);
}

export async function saveLocalDatabase(data: SchoolDatabase): Promise<void> {
  const normalized = normalizeDatabase(data);
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_KV)) {
    try {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(normalized, DB_KEY);
      await idbTransactionDone(tx);
      return;
    } catch {
      activeEngine = 'localstorage';
    }
  }
  safeWriteLocalStorage(LS_DB_KEY, normalized);
}

export async function saveLocalLogo(
  dataUrl: string,
  fileName: string,
  mimeType: string
): Promise<string> {
  const id = `LOGO-${Date.now()}`;
  const record: StoredLogoRecord = {
    id: LOGO_KEY,
    dataUrl,
    fileName,
    mimeType,
    updatedAt: nowTimestampID(),
  };
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_LOGOS)) {
    try {
      const tx = db.transaction(STORE_LOGOS, 'readwrite');
      tx.objectStore(STORE_LOGOS).put(record);
      await idbTransactionDone(tx);
      return id;
    } catch {
      activeEngine = 'localstorage';
    }
  }
  safeWriteLocalStorage(LS_LOGO_KEY, record);
  return id;
}

export async function loadLocalLogo(): Promise<string | null> {
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_LOGOS)) {
    try {
      const tx = db.transaction(STORE_LOGOS, 'readonly');
      const stored = await idbRequest<StoredLogoRecord | undefined>(
        tx.objectStore(STORE_LOGOS).get(LOGO_KEY)
      );
      return stored?.dataUrl || null;
    } catch {
      activeEngine = 'localstorage';
    }
  }
  const fallback = safeReadLocalStorage<StoredLogoRecord | null>(LS_LOGO_KEY, null);
  return fallback?.dataUrl || null;
}

export async function deleteLocalLogo(): Promise<void> {
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_LOGOS)) {
    try {
      const tx = db.transaction(STORE_LOGOS, 'readwrite');
      tx.objectStore(STORE_LOGOS).delete(LOGO_KEY);
      await idbTransactionDone(tx);
      return;
    } catch {
      activeEngine = 'localstorage';
    }
  }
  try {
    window.localStorage.removeItem(LS_LOGO_KEY);
  } catch {
    // ignore storage removal failure
  }
}

function buildBackupFilename(schoolName: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const cleanName = (schoolName || 'Sekolah')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return `Backup_${cleanName || 'Sekolah'}_${d}-${m}-${y}_${hh}${mm}.json`;
}

export function buildBackupPayload(
  data: SchoolDatabase,
  schoolName: string,
  logoDataUrl: string | null
): { filename: string; payload: BackupPayload; json: string; sizeBytes: number } {
  const normalized = normalizeDatabase(data);
  const payload: BackupPayload = {
    format: 'sistem-administrasi-guru-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    schoolName: schoolName || 'Sekolah',
    data: normalized,
    logoDataUrl: logoDataUrl || null,
  };
  const json = JSON.stringify(payload, null, 2);
  return {
    filename: buildBackupFilename(schoolName),
    payload,
    json,
    sizeBytes: byteLength(json),
  };
}

export function parseBackupJson(rawText: string): {
  data: SchoolDatabase;
  logoDataUrl: string | null;
  schoolName: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File cadangan bukan format JSON yang valid.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Isi file cadangan tidak dikenali.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawData = obj.data && typeof obj.data === 'object' ? obj.data : obj;
  const rawRecord = rawData as Record<string, unknown>;
  const hasKnownTable = SHEET_NAMES.some((name) => Array.isArray(rawRecord[name]));

  if (!hasKnownTable) {
    throw new Error('File JSON tidak memuat tabel data Sistem Administrasi Guru.');
  }

  const logoDataUrl =
    typeof obj.logoDataUrl === 'string' && obj.logoDataUrl.startsWith('data:image/')
      ? obj.logoDataUrl
      : null;

  const data = normalizeDatabase(rawData);
  const schoolName =
    typeof obj.schoolName === 'string' && obj.schoolName.trim()
      ? obj.schoolName.trim()
      : data.SEKOLAH[0]?.nama_sekolah || 'Sekolah';

  return { data, logoDataUrl, schoolName };
}

export async function createLocalBackup(
  data: SchoolDatabase,
  schoolName: string,
  logoDataUrl: string | null
): Promise<LocalBackupSummary> {
  const { filename, payload, sizeBytes } = buildBackupPayload(data, schoolName, logoDataUrl);
  const record: StoredBackupRecord = {
    id: generateUniqueId('BKP'),
    name: filename,
    createdAt: new Date().toISOString(),
    sizeBytes,
    data: payload.data,
    logoDataUrl: payload.logoDataUrl,
  };

  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_BACKUPS)) {
    try {
      const tx = db.transaction(STORE_BACKUPS, 'readwrite');
      tx.objectStore(STORE_BACKUPS).put(record);
      await idbTransactionDone(tx);
      return {
        id: record.id,
        name: record.name,
        createdAt: record.createdAt,
        sizeBytes: record.sizeBytes,
      };
    } catch {
      activeEngine = 'localstorage';
    }
  }

  const existing = safeReadLocalStorage<StoredBackupRecord[]>(LS_BACKUPS_KEY, []);
  existing.unshift(record);
  safeWriteLocalStorage(LS_BACKUPS_KEY, existing.slice(0, 10));
  return {
    id: record.id,
    name: record.name,
    createdAt: record.createdAt,
    sizeBytes: record.sizeBytes,
  };
}

export async function listLocalBackups(): Promise<LocalBackupSummary[]> {
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_BACKUPS)) {
    try {
      const tx = db.transaction(STORE_BACKUPS, 'readonly');
      const all = await idbRequest<StoredBackupRecord[]>(tx.objectStore(STORE_BACKUPS).getAll());
      return all
        .map((item) => ({
          id: item.id,
          name: item.name,
          createdAt: item.createdAt,
          sizeBytes: item.sizeBytes,
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      activeEngine = 'localstorage';
    }
  }

  const existing = safeReadLocalStorage<StoredBackupRecord[]>(LS_BACKUPS_KEY, []);
  return existing
    .map((item) => ({
      id: item.id,
      name: item.name,
      createdAt: item.createdAt,
      sizeBytes: item.sizeBytes,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getLocalBackup(
  id: string
): Promise<{ name: string; data: SchoolDatabase; logoDataUrl: string | null }> {
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_BACKUPS)) {
    try {
      const tx = db.transaction(STORE_BACKUPS, 'readonly');
      const found = await idbRequest<StoredBackupRecord | undefined>(
        tx.objectStore(STORE_BACKUPS).get(id)
      );
      if (!found) throw new Error('Arsip cadangan tidak ditemukan di perangkat.');
      return {
        name: found.name,
        data: normalizeDatabase(found.data),
        logoDataUrl: found.logoDataUrl || null,
      };
    } catch (err) {
      if (err instanceof Error && err.message.includes('tidak ditemukan')) throw err;
      activeEngine = 'localstorage';
    }
  }

  const existing = safeReadLocalStorage<StoredBackupRecord[]>(LS_BACKUPS_KEY, []);
  const found = existing.find((item) => item.id === id);
  if (!found) throw new Error('Arsip cadangan tidak ditemukan di perangkat.');
  return {
    name: found.name,
    data: normalizeDatabase(found.data),
    logoDataUrl: found.logoDataUrl || null,
  };
}

export async function deleteLocalBackup(id: string): Promise<void> {
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_BACKUPS)) {
    try {
      const tx = db.transaction(STORE_BACKUPS, 'readwrite');
      tx.objectStore(STORE_BACKUPS).delete(id);
      await idbTransactionDone(tx);
      return;
    } catch {
      activeEngine = 'localstorage';
    }
  }
  const existing = safeReadLocalStorage<StoredBackupRecord[]>(LS_BACKUPS_KEY, []);
  safeWriteLocalStorage(
    LS_BACKUPS_KEY,
    existing.filter((item) => item.id !== id)
  );
}

export async function clearAllLocalData(): Promise<void> {
  const db = await openDatabase();
  if (db) {
    try {
      const stores = [STORE_KV, STORE_LOGOS, STORE_BACKUPS, STORE_DOCUMENTS].filter((s) =>
        db.objectStoreNames.contains(s)
      );
      if (stores.length > 0) {
        const tx = db.transaction(stores, 'readwrite');
        stores.forEach((s) => tx.objectStore(s).clear());
        await idbTransactionDone(tx);
      }
    } catch {
      // also clear localStorage fallback below
    }
  }
  try {
    window.localStorage.removeItem(LS_DB_KEY);
    window.localStorage.removeItem(LS_LOGO_KEY);
    window.localStorage.removeItem(LS_BACKUPS_KEY);
    window.localStorage.removeItem(LS_DOCUMENTS_KEY);
  } catch {
    // ignore storage removal failure
  }
}

export async function saveLocalDocumentFile(input: {
  id?: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}): Promise<StoredDocumentFile> {
  const record: StoredDocumentFile = {
    id: input.id || generateUniqueId('DOC'),
    name: input.name,
    mimeType: input.mimeType || 'application/octet-stream',
    sizeBytes: input.sizeBytes,
    dataUrl: input.dataUrl,
    updatedAt: nowTimestampID(),
  };

  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_DOCUMENTS)) {
    try {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      tx.objectStore(STORE_DOCUMENTS).put(record);
      await idbTransactionDone(tx);
      return record;
    } catch {
      activeEngine = 'localstorage';
    }
  }

  const existing = safeReadLocalStorage<Record<string, StoredDocumentFile>>(LS_DOCUMENTS_KEY, {});
  existing[record.id] = record;
  safeWriteLocalStorage(LS_DOCUMENTS_KEY, existing);
  return record;
}

export async function loadLocalDocumentFile(id: string): Promise<StoredDocumentFile | null> {
  if (!id) return null;
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_DOCUMENTS)) {
    try {
      const tx = db.transaction(STORE_DOCUMENTS, 'readonly');
      const found = await idbRequest<StoredDocumentFile | undefined>(
        tx.objectStore(STORE_DOCUMENTS).get(id)
      );
      return found || null;
    } catch {
      activeEngine = 'localstorage';
    }
  }
  const existing = safeReadLocalStorage<Record<string, StoredDocumentFile>>(LS_DOCUMENTS_KEY, {});
  return existing[id] || null;
}

export async function deleteLocalDocumentFile(id: string): Promise<void> {
  if (!id) return;
  const db = await openDatabase();
  if (db && db.objectStoreNames.contains(STORE_DOCUMENTS)) {
    try {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      tx.objectStore(STORE_DOCUMENTS).delete(id);
      await idbTransactionDone(tx);
      return;
    } catch {
      activeEngine = 'localstorage';
    }
  }
  const existing = safeReadLocalStorage<Record<string, StoredDocumentFile>>(LS_DOCUMENTS_KEY, {});
  if (existing[id]) {
    delete existing[id];
    safeWriteLocalStorage(LS_DOCUMENTS_KEY, existing);
  }
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    return new Blob([dataUrl], { type: fallbackMime });
  }
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const isBase64 = /;base64/i.test(header);
  const mimeMatch = /^data:([^;,]+)/i.exec(header);
  const mime = mimeMatch?.[1]?.trim() || fallbackMime;

  if (!isBase64) {
    try {
      return new Blob([decodeURIComponent(payload)], { type: mime });
    } catch {
      return new Blob([payload], { type: mime });
    }
  }

  try {
    const cleanBase64 = payload.replace(/\s+/g, '');
    const binary = atob(cleanBase64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return new Blob([payload], { type: mime });
  }
}

export async function estimateStorageUsage(
  data: SchoolDatabase,
  logoDataUrl: string | null
): Promise<{ usedBytes: number; quotaBytes: number | null; totalRecords: number }> {
  const totalRecords = SHEET_NAMES.reduce((sum, name) => sum + data[name].length, 0);
  const backups = await listLocalBackups();
  const backupsBytes = backups.reduce((sum, b) => sum + (b.sizeBytes || 0), 0);
  const dataBytes = byteLength(JSON.stringify(data)) + (logoDataUrl ? byteLength(logoDataUrl) : 0);
  let usedBytes = dataBytes + backupsBytes;
  let quotaBytes: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number' && est.quota > 0) {
        quotaBytes = est.quota;
      }
      if (typeof est.usage === 'number' && est.usage > usedBytes) {
        usedBytes = est.usage;
      }
    } catch {
      // ignore unsupported quota API
    }
  }

  return { usedBytes, quotaBytes, totalRecords };
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file gambar dari perangkat.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar dari perangkat.'));
    reader.readAsDataURL(file);
  });
}

export function downloadJsonFile(filename: string, jsonText: string): Promise<SaveFileResult> {
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  return saveBlobFile(blob, filename);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}
