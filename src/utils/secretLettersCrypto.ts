/**
 * Secret-letter crypto used by the hidden BrandLogo entry and by
 * `scripts/encrypt-letters.mjs`.
 *
 * Each letter is sealed with its own code:
 *   PBKDF2-SHA-256 (100,000 iterations) → 256-bit key
 *   AES-256-GCM (12-byte IV, 16-byte tag appended to the ciphertext)
 *
 * Plaintext never belongs in the app bundle — only salt, IV and ciphertext.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { bytesToUtf8, randomBytes, utf8ToBytes } from '@noble/ciphers/utils.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

export const SECRET_LETTER_CRYPTO = {
  v: 1 as const,
  kdf: 'PBKDF2-SHA256',
  cipher: 'AES-256-GCM',
  iterations: 100_000,
  saltBytes: 16,
  ivBytes: 12,
  keyBytes: 32,
} as const;

export type PlainLetter = {
  title: string;
  body: string;
};

export type EncryptedLetter = {
  v: 1;
  salt: string;
  iv: string;
  data: string;
};

/** Trim, Unicode NFC, collapse inner whitespace. Codes are otherwise matched exactly. */
export function normalizeCode(code: string): string {
  return code.normalize('NFC').trim().replace(/\s+/g, ' ');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToB64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64[(triple >> 18) & 63];
    out += B64[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64[triple & 63] : '=';
  }
  return out;
}

export function b64ToBytes(b64: string): Uint8Array {
  let clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  while (clean.length % 4) clean += '=';
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4) - pad);
  let o = 0;
  const val = (ch: string) => {
    if (ch === '=') return 0;
    const i = B64.indexOf(ch);
    if (i < 0) throw new Error('invalid base64');
    return i;
  };
  for (let i = 0; i < clean.length; i += 4) {
    const triple = (val(clean[i] ?? 'A') << 18) | (val(clean[i + 1] ?? 'A') << 12) | (val(clean[i + 2] ?? 'A') << 6) | val(clean[i + 3] ?? 'A');
    if (o < out.length) out[o++] = (triple >> 16) & 0xff;
    if (o < out.length) out[o++] = (triple >> 8) & 0xff;
    if (o < out.length) out[o++] = triple & 0xff;
  }
  return out;
}

async function deriveKey(code: string, salt: Uint8Array): Promise<Uint8Array> {
  return pbkdf2Async(sha256, utf8ToBytes(code), salt, {
    c: SECRET_LETTER_CRYPTO.iterations,
    dkLen: SECRET_LETTER_CRYPTO.keyBytes,
  });
}

export async function encryptLetter(code: string, letter: PlainLetter): Promise<EncryptedLetter> {
  const normalized = normalizeCode(code);
  if (!normalized) throw new Error('code must not be empty');
  const title = letter.title.normalize('NFC').trim();
  const body = letter.body.normalize('NFC');
  if (!title && !body.trim()) throw new Error('letter is empty');

  const salt = randomBytes(SECRET_LETTER_CRYPTO.saltBytes);
  const iv = randomBytes(SECRET_LETTER_CRYPTO.ivBytes);
  const key = await deriveKey(normalized, salt);
  const payload = utf8ToBytes(JSON.stringify({ title, body } satisfies PlainLetter));
  const data = gcm(key, iv).encrypt(payload);
  return {
    v: 1,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    data: bytesToB64(data),
  };
}

export async function decryptLetter(code: string, row: EncryptedLetter): Promise<PlainLetter> {
  const normalized = normalizeCode(code);
  const salt = b64ToBytes(row.salt);
  const iv = b64ToBytes(row.iv);
  const data = b64ToBytes(row.data);
  const key = await deriveKey(normalized, salt);
  const plain = gcm(key, iv).decrypt(data);
  const parsed = JSON.parse(bytesToUtf8(plain)) as Partial<PlainLetter>;
  if (typeof parsed?.title !== 'string' || typeof parsed?.body !== 'string') {
    throw new Error('invalid letter payload');
  }
  return { title: parsed.title, body: parsed.body };
}

/** Try each sealed letter with this code. Returns null if none unlock (wrong or empty). */
export async function unlockLetter(
  code: string,
  table: readonly EncryptedLetter[],
): Promise<PlainLetter | null> {
  const normalized = normalizeCode(code);
  if (!normalized || table.length === 0) return null;
  for (const row of table) {
    try {
      return await decryptLetter(normalized, row);
    } catch {
      // Authentication failed — wrong code for this row. Try the next.
    }
  }
  return null;
}
