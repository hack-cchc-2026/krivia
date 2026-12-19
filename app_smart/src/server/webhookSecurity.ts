import crypto from 'node:crypto';

/**
 * Computes the official Twilio `X-Twilio-Signature` HMAC-SHA1 header:
 * URL + sorted key/value pairs concatenated with no delimiters, signed with authToken.
 */
export function computeTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>
): string {
  const sortedKeys = Object.keys(params).sort();
  let data = url;
  for (const key of sortedKeys) {
    data += key + (params[key] ?? '');
  }
  return crypto.createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64');
}

/**
 * Verifies a Twilio webhook signature using constant-time buffer comparison.
 */
export function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signatureHeader: string | undefined
): boolean {
  if (!authToken || !signatureHeader) return false;
  const expected = computeTwilioSignature(authToken, url, params);
  const expectedBuf = Buffer.from(expected, 'utf-8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf-8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Computes and verifies HMAC-SHA256 signatures for the General Orchestration Webhook.
 */
export function computeWebhookHmacSha256(secret: string, rawPayload: string): string {
  return crypto.createHmac('sha256', secret).update(rawPayload, 'utf-8').digest('hex');
}

export function verifyWebhookHmacSha256(
  secret: string,
  rawPayload: string,
  signatureHeader: string | undefined
): boolean {
  if (!secret || !signatureHeader) return false;
  const cleanHeader = signatureHeader.trim().replace(/^sha256=/i, '');
  const expected = computeWebhookHmacSha256(secret, rawPayload);
  const expectedBuf = Buffer.from(expected, 'utf-8');
  const providedBuf = Buffer.from(cleanHeader, 'utf-8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function verifyConstantTimeSecret(expected: string, provided: string | undefined): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, 'utf-8');
  const b = Buffer.from(provided.trim(), 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
