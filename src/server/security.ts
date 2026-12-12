import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";

/* ----------------------------- booking codes ----------------------------- */

export const CODE_PREFIX = "KUAKATA-";
// 32 unambiguous characters (no 0/O, 1/I): 32^6 ≈ 1.07 billion combinations per code, drawn with crypto.randomInt.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_BODY = 6;

export function generateCode(): string {
  let s = "";
  for (let i = 0; i < CODE_BODY; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return CODE_PREFIX + s;
}

const CODE_RE = new RegExp(`^${CODE_PREFIX}[${ALPHABET}]{${CODE_BODY}}$`);

/** Canonical form of whatever the passenger typed, or null if it can never be a valid code. */
export function normalizeCode(input: string): string | null {
  let c = input.replace(/\s+/g, "").toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(c)) c = CODE_PREFIX + c; // allow typing only the 6 characters
  return CODE_RE.test(c) ? c : null;
}

let warned = false;
/** HMAC-SHA256 keyed with CODE_HASH_SECRET (falls back to plain SHA-256 + a warning when the secret is not configured). */
export function hashCode(code: string): string {
  const secret = process.env.CODE_HASH_SECRET;
  if (secret) return createHmac("sha256", secret).update(code).digest("hex");
  if (!warned) {
    warned = true;
    console.warn("[security] CODE_HASH_SECRET is not set — booking codes are hashed with plain SHA-256. Set it in .env.");
  }
  return createHash("sha256").update(code).digest("hex");
}

export const codeHint = (code: string) => code.slice(-2);
export const maskCode = (hint: string) => `${CODE_PREFIX}••••${hint}`;

/* -------------------------------- passwords ------------------------------- */

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

function scryptAsync(password: string, salt: Buffer, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keylen, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  // Always do the expensive work so unknown usernames cost the same as wrong passwords.
  const parts = (stored ?? "").split("$");
  const valid = parts.length === 3 && parts[0] === "scrypt";
  const salt = valid ? Buffer.from(parts[1], "base64") : Buffer.alloc(16);
  const expected = valid ? Buffer.from(parts[2], "base64") : Buffer.alloc(64);
  const actual = await scryptAsync(password, salt, expected.length);
  return valid && actual.length === expected.length && timingSafeEqual(actual, expected);
}

/* -------------------------------- sessions -------------------------------- */

export const newSessionToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/* ------------------------------ rate limiting ------------------------------ */

interface Bucket {
  n: number;
  reset: number;
}
const g = globalThis as typeof globalThis & { __ktBuckets?: Map<string, Bucket> };
const buckets = (g.__ktBuckets ??= new Map<string, Bucket>());

/** True while `key` has not yet used up its `max` failures inside the window. */
export function rateAllowed(key: string, max: number): boolean {
  const b = buckets.get(key);
  if (!b) return true;
  if (b.reset < Date.now()) {
    buckets.delete(key);
    return true;
  }
  return b.n < max;
}

export function rateFail(key: string, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) buckets.set(key, { n: 1, reset: now + windowMs });
  else b.n++;
  if (buckets.size > 5000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
}

/** Seconds until `key` may try again (0 when it is not blocked). */
export function rateRetryAfter(key: string): number {
  const b = buckets.get(key);
  return b && b.reset > Date.now() ? Math.ceil((b.reset - Date.now()) / 1000) : 0;
}

export const rateClear = (key: string) => void buckets.delete(key);

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}
