import crypto from 'node:crypto';
import type { MealType } from '../../packages/shared-types/index.ts';

const ephemeralKey = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = process.env['QR_TOKEN_SECRET'];
  if (configured && configured.length >= 16) {
    return configured;
  }
  return ephemeralKey;
}

export interface QrTokenClaims {
  passId: string;
  messId: string;
  branchId: string;
  customerId: string;
  subscriptionId: string;
  mealType: MealType;
  nonce: string;
  exp: number; // Unix ms
}

export function signQrToken(claims: QrTokenClaims): {
  payload: string;
  signature: string;
} {
  const encodedClaims = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedClaims)
    .digest('base64url');
  return {
    payload: `${encodedClaims}.${signature}`,
    signature,
  };
}

export function verifyQrToken(rawPayload: string): {
  valid: boolean;
  claims?: QrTokenClaims;
  signature?: string;
  reason?: string;
} {
  const parts = rawPayload.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Malformed QR payload format' };
  }
  const [encodedClaims, providedSig] = parts;
  if (!encodedClaims || !providedSig) {
    return { valid: false, reason: 'Incomplete QR token' };
  }

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedClaims)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'Invalid QR cryptographic signature' };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedClaims, 'base64url').toString('utf8'),
    ) as QrTokenClaims;
    if (!parsed.exp || Date.now() > parsed.exp) {
      return { valid: false, reason: 'QR pass has expired. Please refresh the pass.' };
    }
    return { valid: true, claims: parsed, signature: providedSig };
  } catch {
    return { valid: false, reason: 'Unable to decode QR claims' };
  }
}
