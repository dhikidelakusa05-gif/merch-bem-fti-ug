import crypto from 'crypto';

const SECRET =
  process.env.SESSION_SECRET || 'dev-fallback-secret-ubah-di-env-2026';

export function signSession(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const signature = crypto
    .createHmac('sha256', SECRET)
    .update(encoded)
    .digest('base64url');

  return `${encoded}.${signature}`;
}

export function verifySession<T = Record<string, unknown>>(
  token: string | undefined | null
): T | null {
  if (!token || !token.includes('.')) return null;

  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) return null;

  const expectedSignature = crypto
    .createHmac('sha256', SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');

  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const json = Buffer.from(encoded, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}