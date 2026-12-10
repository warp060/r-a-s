import crypto from 'node:crypto';

const EPHEMERAL_FALLBACK = crypto.randomBytes(32).toString('hex');

function deriveRuntimeSecret(domain: string): string {
  const runtimeKeyMaterial =
    process.env['SQL_PASSWORD']?.trim() ||
    process.env['GEMINI_API_KEY']?.trim() ||
    EPHEMERAL_FALLBACK;
  return crypto
    .createHmac('sha256', runtimeKeyMaterial)
    .update(`smart-dine:${domain}:${process.env['SQL_DB_NAME'] ?? 'default'}`)
    .digest('hex');
}

export function getJwtSecret(): string {
  const configured = process.env['JWT_SECRET']?.trim();
  return configured && configured.length >= 16 ? configured : deriveRuntimeSecret('jwt');
}

export function getQrSigningSecret(): string {
  const configured = process.env['QR_SIGNING_SECRET']?.trim();
  return configured && configured.length >= 16 ? configured : deriveRuntimeSecret('qr');
}

export function getRazorpayConfig(): {
  keyId: string;
  keySecret: string;
  isLiveConfigured: boolean;
} {
  const keyId = process.env['RAZORPAY_KEY_ID']?.trim() ?? '';
  const keySecret = process.env['RAZORPAY_KEY_SECRET']?.trim() ?? '';
  if (keyId && keySecret) {
    return { keyId, keySecret, isLiveConfigured: true };
  }
  return {
    keyId: 'rzp_test_smartdine_sandbox',
    keySecret: deriveRuntimeSecret('razorpay_sandbox'),
    isLiveConfigured: false,
  };
}

export function computeHmacSha256(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyHmacSha256(
  payload: string,
  signature: string,
  secret: string,
): boolean {
  if (!signature || !/^[a-f0-9]+$/i.test(signature)) {
    return false;
  }
  const expected = computeHmacSha256(payload, secret);
  const expectedBuf = Buffer.from(expected, 'hex');
  const receivedBuf = Buffer.from(signature.toLowerCase(), 'hex');
  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Generates a tamper-resistant HMAC-signed token encoding restaurantId + tableId + version.
 * Format: sd_<base64url(r:t:nonce)>_<16-byte hex hmac>
 */
export function signTableToken(
  restaurantId: number,
  tableId: number,
  secret = getQrSigningSecret(),
): string {
  const nonce = crypto.randomBytes(6).toString('hex');
  const raw = `${restaurantId}:${tableId}:${nonce}`;
  const encoded = Buffer.from(raw, 'utf8').toString('base64url');
  const sig = computeHmacSha256(encoded, secret).slice(0, 32);
  return `sd_${encoded}_${sig}`;
}

export function verifyTableToken(
  token: string,
  secret = getQrSigningSecret(),
): { restaurantId: number; tableId: number } | null {
  if (!token || !token.startsWith('sd_')) {
    return null;
  }
  const parts = token.split('_');
  if (parts.length !== 3) {
    return null;
  }
  const [, encoded, sig] = parts;
  if (!encoded || !sig || sig.length !== 32 || !/^[a-f0-9]{32}$/i.test(sig)) {
    return null;
  }
  const expected = computeHmacSha256(encoded, secret).slice(0, 32);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(sig.toLowerCase(), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const decoded = Buffer.from(encoded, 'base64url').toString('utf8');
    const [rStr, tStr] = decoded.split(':');
    const restaurantId = Number.parseInt(rStr, 10);
    const tableId = Number.parseInt(tStr, 10);
    if (!Number.isInteger(restaurantId) || !Number.isInteger(tableId) || restaurantId <= 0 || tableId <= 0) {
      return null;
    }
    return { restaurantId, tableId };
  } catch {
    return null;
  }
}

export function generateOrderCode(): string {
  const num = crypto.randomInt(1000, 9999);
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SD-${num}-${suffix}`;
}

export function generateReceiptNumber(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RCP-${datePart}-${rand}`;
}
