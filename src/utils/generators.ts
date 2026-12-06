const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const NANOID_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz-';

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Unbiased random integer in [0, max) using rejection sampling.
 */
function randomInt(max: number): number {
  if (max <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - ((maxUint32 + 1) % max);
  const buf = new Uint32Array(1);
  while (true) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] <= limit) {
      return buf[0] % max;
    }
  }
}

export function generateUuidV4(): string {
  if (typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = getRandomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Generates a lexicographically sortable ULID (48-bit timestamp + 80-bit randomness).
 */
export function generateUlid(timestampMs: number = Date.now()): string {
  let time = Math.max(0, Math.floor(timestampMs));
  let timeChars = '';
  for (let i = 0; i < 10; i++) {
    timeChars = CROCKFORD_BASE32[time % 32] + timeChars;
    time = Math.floor(time / 32);
  }
  let randChars = '';
  for (let i = 0; i < 16; i++) {
    randChars += CROCKFORD_BASE32[randomInt(32)];
  }
  return timeChars + randChars;
}

export function generateNanoId(size = 21, alphabet: string = NANOID_ALPHABET): string {
  const clamped = Math.max(4, Math.min(128, Math.floor(size)));
  const chars = alphabet.length >= 2 ? alphabet : NANOID_ALPHABET;
  let result = '';
  for (let i = 0; i < clamped; i++) {
    result += chars[randomInt(chars.length)];
  }
  return result;
}

export interface SecretOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
}

export function generateSecret(options: SecretOptions): { value: string; entropyBits: number } {
  const length = Math.max(6, Math.min(128, Math.floor(options.length)));
  let pool = '';
  const requiredSets: string[] = [];

  if (options.uppercase) {
    const s = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    pool += s;
    requiredSets.push(s);
  }
  if (options.lowercase) {
    const s = 'abcdefghijklmnopqrstuvwxyz';
    pool += s;
    requiredSets.push(s);
  }
  if (options.digits) {
    const s = '0123456789';
    pool += s;
    requiredSets.push(s);
  }
  if (options.symbols) {
    const s = '!@#$%^&*()-_=+[]{}:;,.?';
    pool += s;
    requiredSets.push(s);
  }

  if (!pool) {
    pool = 'abcdefghijklmnopqrstuvwxyz0123456789';
    requiredSets.push(pool);
  }

  const chars: string[] = [];
  // Guarantee at least one char from each selected set
  for (const set of requiredSets) {
    if (chars.length < length) {
      chars.push(set[randomInt(set.length)]);
    }
  }
  while (chars.length < length) {
    chars.push(pool[randomInt(pool.length)]);
  }

  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  const entropyBits = Math.round(length * Math.log2(pool.length));
  return { value: chars.join(''), entropyBits };
}

export function generateHexToken(byteLength = 32): string {
  const clamped = Math.max(4, Math.min(128, Math.floor(byteLength)));
  const bytes = getRandomBytes(clamped);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
