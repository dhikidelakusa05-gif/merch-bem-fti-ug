import crypto from 'crypto';
import { NextRequest } from 'next/server';

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

const rateLimitStore = new Map<string, RateLimitEntry>();

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown-ip';
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();

  // Bersihkan entri kedaluwarsa agar memori tetap ringan
  if (rateLimitStore.size > 2000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (v.resetAt <= now) rateLimitStore.delete(k);
    }
  }

  const current = rateLimitStore.get(key);
  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (current.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Menghapus karakter kontrol & tag HTML berbahaya untuk mencegah Stored XSS
 */
export function sanitizePlainText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>`"'\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function validateCheckoutBuyer(input: {
  customerName: string;
  npm: string;
  kelas: string;
  whatsapp: string;
  region: string;
}): string | null {
  const allowedRegions = ['Depok', 'Karawaci', 'Kalimalang', 'Cengkareng'];
  if (!allowedRegions.includes(input.region)) {
    return 'Region kampus tidak valid.';
  }

  if (!/^[A-Za-zÀ-ÿ\s'.-]{2,60}$/.test(input.customerName)) {
    return 'Nama hanya boleh berisi huruf dan tanda baca standar (2-60 karakter).';
  }

  if (!/^\d{8,12}$/.test(input.npm)) {
    return 'NPM harus berupa 8-12 digit angka yang valid.';
  }

  if (!/^[A-Za-z0-9]{4,8}$/.test(input.kelas)) {
    return 'Format kelas tidak valid (contoh: 1IA01).';
  }

  const cleanWa = input.whatsapp.replace(/[\s-]/g, '');
  if (!/^(\+62|62|0)8[1-9][0-9]{7,11}$/.test(cleanWa)) {
    return 'Nomor WhatsApp Indonesia tidak valid.';
  }

  return null;
}

export function verifyMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string,
  incomingSignature: string
): boolean {
  if (!incomingSignature || incomingSignature.length !== 128) {
    return false;
  }

  const expected = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(incomingSignature.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;

  return crypto.timingSafeEqual(a, b);
}