import { AdminCredentialsRecord } from '../types';

export const PBKDF2_ITERATIONS = 120_000;
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*-_=+?';

function randomInt(max: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim().toLowerCase();
  const buffer = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function isValidAdminUsername(username: string): boolean {
  const clean = username.trim();
  return clean.length >= 3 && clean.length <= 40 && USERNAME_PATTERN.test(clean);
}

export function generateAdminUsername(prefix = 'kf_admin'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 14) || 'admin';
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[randomInt(alphabet.length)];
  }
  return `${safePrefix}_${suffix}`;
}

export function generateAdminPassword(length = 16, includeSymbols = true): string {
  const clamped = Math.max(12, Math.min(28, Math.floor(length)));
  const pools = includeSymbols ? [UPPER, LOWER, DIGITS, SYMBOLS] : [UPPER, LOWER, DIGITS];
  const allChars = pools.join('');

  const chars: string[] = pools.map((pool) => pool[randomInt(pool.length)]);
  while (chars.length < clamped) {
    chars.push(allChars[randomInt(allChars.length)]);
  }

  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function getPasswordStrength(password: string): {
  label: 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  score: number;
} {
  let score = 0;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;

  if (score >= 5) return { label: 'Very strong', score: 4 };
  if (score >= 4) return { label: 'Strong', score: 3 };
  if (score >= 2) return { label: 'Fair', score: 2 };
  return { label: 'Weak', score: 1 };
}

export async function hashAdminPassword(
  password: string,
  saltHex?: string,
  iterations = PBKDF2_ITERATIONS
): Promise<{ passwordHash: string; salt: string; iterations: number }> {
  if (!window.crypto?.subtle) {
    throw new Error('Secure cryptography is unavailable in this browser.');
  }

  const saltBytes: Uint8Array<ArrayBuffer> = saltHex
    ? hexToBytes(saltHex)
    : (() => {
        const buf = new ArrayBuffer(16);
        const bytes = new Uint8Array(buf);
        crypto.getRandomValues(bytes);
        return bytes;
      })();

  const encoder = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derived = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );

  return {
    passwordHash: bytesToHex(new Uint8Array(derived)),
    salt: bytesToHex(saltBytes),
    iterations,
  };
}

export async function verifyAdminCredentials(
  inputUsername: string,
  inputPassword: string,
  stored: AdminCredentialsRecord
): Promise<boolean> {
  const cleanUser = inputUsername.trim().toLowerCase();
  const storedUser = stored.username.trim().toLowerCase();
  if (!cleanUser || !inputPassword) return false;
  if (!constantTimeEqual(cleanUser, storedUser)) return false;

  const { passwordHash } = await hashAdminPassword(
    inputPassword,
    stored.salt,
    stored.iterations
  );
  if (constantTimeEqual(passwordHash, stored.passwordHash)) return true;

  // Handle accidental leading/trailing spaces or newlines from copy-paste
  const trimmedPassword = inputPassword.trim();
  if (trimmedPassword.length >= 12 && trimmedPassword !== inputPassword) {
    const trimmedResult = await hashAdminPassword(
      trimmedPassword,
      stored.salt,
      stored.iterations
    );
    return constantTimeEqual(trimmedResult.passwordHash, stored.passwordHash);
  }
  return false;
}

export function parseCopiedCredentials(raw: string): { username?: string; password?: string } | null {
  const userMatch = raw.match(/username\s*:\s*(\S+)/i);
  const passMatch = raw.match(/password\s*:\s*(\S+)/i);
  if (!userMatch && !passMatch) return null;
  return {
    username: userMatch?.[1]?.trim(),
    password: passMatch?.[1]?.trim(),
  };
}
