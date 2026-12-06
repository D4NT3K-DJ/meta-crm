import crypto from 'node:crypto';

/**
 * Constant-time comparison between two strings to prevent timing attacks.
 * Uses SHA-256 hashing to guarantee:
 * 1. Both inputs produce fixed 32-byte Buffers regardless of input lengths.
 * 2. Eliminates both length-based and byte-comparison timing side-channels.
 * 3. Never throws empty-buffer or length mismatch exceptions.
 *
 * @param {string|undefined|null} a
 * @param {string|undefined|null} b
 * @returns {boolean}
 */
export function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) {
    return false;
  }

  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();

  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Verifies a Meta webhook payload against the `X-Hub-Signature-256` header,
 * per https://developers.facebook.com/docs/graph-api/webhooks/getting-started#validate-payloads
 *
 * @param {Buffer} rawBody - the exact raw request body bytes (must be
 *   captured BEFORE JSON parsing/mutation — see server.js `verify` hook).
 * @param {string|undefined} signatureHeader - the `x-hub-signature-256` header value.
 * @param {string|undefined} appSecret - the Meta app secret used to sign the payload.
 * @returns {boolean}
 */
export function verifyMetaWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) {
    console.error('[webhook-security] Missing Meta app secret. Webhook signature verification rejected.');
    return false;
  }

  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return false;
  }

  if (!Buffer.isBuffer(rawBody)) {
    console.error('[webhook-security] Raw body is not a Buffer. Ensure express.json({ verify }) is configured in server.js.');
    return false;
  }

  const [algo, receivedSignature] = signatureHeader.split('=');
  if (algo !== 'sha256' || !receivedSignature) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest('hex');

  // Both are 64-character hex strings; normalize to lowercase and compare in constant time
  return safeCompare(receivedSignature.trim().toLowerCase(), expectedSignature.toLowerCase());
}