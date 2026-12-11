import type { Guru, Pengguna } from '../types';

const SESSION_STORAGE_KEY = 'sag_session_user_id';
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const DERIVED_BIT_LENGTH = 256;

export function normalizeEmail(value: string | undefined | null): string {
  return (value || '').trim().toLowerCase();
}

export function normalizeNip(value: string | undefined | null): string {
  return (value || '').trim().replace(/[\s.-]+/g, '').toLowerCase();
}

export function normalizePhone(value: string | undefined | null): string {
  const digits = (value || '').trim().replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function formatUserPrimaryId(
  user: Pick<Pengguna, 'email' | 'nip' | 'no_hp'> | null | undefined
): string {
  if (!user) return '-';
  if (user.email?.trim()) return user.email.trim();
  if (user.nip?.trim()) return `NIP ${user.nip.trim()}`;
  if (user.no_hp?.trim()) return user.no_hp.trim();
  return '-';
}

export function formatUserIdentifiers(
  user: Pick<Pengguna, 'email' | 'nip' | 'no_hp'>
): string {
  const parts: string[] = [];
  if (user.email?.trim()) parts.push(user.email.trim());
  if (user.nip?.trim()) parts.push(`NIP ${user.nip.trim()}`);
  if (user.no_hp?.trim()) parts.push(user.no_hp.trim());
  return parts.join(' · ') || '-';
}

export function findUserByIdentifier(
  rawIdentifier: string,
  users: Pengguna[],
  teachers: Guru[]
): Pengguna | null {
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return null;

  const teacherById = new Map(teachers.map((g) => [g.id_guru, g]));
  const emailQuery = normalizeEmail(trimmed);
  const nipQuery = normalizeNip(trimmed);
  const phoneQuery = normalizePhone(trimmed);

  // 1. Email match
  if (trimmed.includes('@')) {
    const match = users.find((u) => {
      if (u.email && normalizeEmail(u.email) === emailQuery) return true;
      if (!u.email && u.id_guru) {
        const guru = teacherById.get(u.id_guru);
        return Boolean(guru?.email && normalizeEmail(guru.email) === emailQuery);
      }
      return false;
    });
    return match || null;
  }

  // 2. NIP match (direct on account, or linked teacher record)
  if (nipQuery.length >= 3) {
    const nipMatch = users.find((u) => {
      if (u.nip && normalizeNip(u.nip) === nipQuery) return true;
      if (u.id_guru) {
        const guru = teacherById.get(u.id_guru);
        return Boolean(guru?.nip && normalizeNip(guru.nip) === nipQuery);
      }
      return false;
    });
    if (nipMatch) return nipMatch;
  }

  // 3. Phone number match (direct on account, or linked teacher record)
  if (phoneQuery.length >= 6) {
    const phoneMatch = users.find((u) => {
      if (u.no_hp && normalizePhone(u.no_hp) === phoneQuery) return true;
      if (u.id_guru) {
        const guru = teacherById.get(u.id_guru);
        return Boolean(guru?.no_hp && normalizePhone(guru.no_hp) === phoneQuery);
      }
      return false;
    });
    if (phoneMatch) return phoneMatch;
  }

  return null;
}

export function findIdentifierConflict(
  candidate: { email: string; nip: string; no_hp: string },
  users: Pengguna[],
  excludeUserId?: string
): string | null {
  const email = normalizeEmail(candidate.email);
  const nip = normalizeNip(candidate.nip);
  const phone = normalizePhone(candidate.no_hp);

  for (const user of users) {
    if (excludeUserId && user.id_pengguna === excludeUserId) continue;
    if (email && user.email && normalizeEmail(user.email) === email) {
      return `Email ${email} sudah digunakan oleh akun lain.`;
    }
    if (nip && user.nip && normalizeNip(user.nip) === nip) {
      return `NIP ${candidate.nip.trim()} sudah digunakan oleh akun lain.`;
    }
    if (phone && user.no_hp && normalizePhone(user.no_hp) === phone) {
      return `Nomor HP ${candidate.no_hp.trim()} sudah digunakan oleh akun lain.`;
    }
  }

  return null;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (!clean || clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  const bytesA = hexToBytes(a);
  const bytesB = hexToBytes(b);
  if (bytesA.length === 0 || bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export async function hashSecret(
  plain: string,
  existingSaltHex?: string
): Promise<{ hash: string; salt: string }> {
  const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
  if (!subtle) {
    throw new Error('Browser tidak mendukung enkripsi kata sandi lokal (Web Crypto API).');
  }

  const salt = existingSaltHex
    ? hexToBytes(existingSaltHex)
    : crypto.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(plain),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derived = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    DERIVED_BIT_LENGTH
  );

  return {
    hash: bytesToHex(new Uint8Array(derived)),
    salt: bytesToHex(salt),
  };
}

export async function verifySecret(
  plain: string,
  expectedHash: string,
  saltHex: string
): Promise<boolean> {
  if (!plain || !expectedHash || !saltHex) return false;
  try {
    const derived = await hashSecret(plain, saltHex);
    return constantTimeEqualHex(derived.hash, expectedHash);
  } catch {
    return false;
  }
}

export function saveLocalSession(userId: string, remember: boolean): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    if (remember) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, userId);
    } else {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, userId);
    }
  } catch {
    // ignore storage quota errors on session key
  }
}

export function loadLocalSession(): string | null {
  try {
    return (
      window.sessionStorage.getItem(SESSION_STORAGE_KEY) ||
      window.localStorage.getItem(SESSION_STORAGE_KEY) ||
      null
    );
  } catch {
    return null;
  }
}

export function clearLocalSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}
