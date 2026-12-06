import crypto from 'node:crypto';

const ALGO = 'aes-256-gcm';

// 32-byte key derived from ENCRYPTION_MASTER_KEY, ENCRYPTION_KEY, or JWT_SECRET as fallback
function getVaultKey() {
  const secret =
    process.env.ENCRYPTION_MASTER_KEY ||
    process.env.ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'meta-crm-vault-secure-key-32-chars-!';
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts sensitive credentials using AES-256-GCM.
 * Format returned: ivHex:authTagHex:encryptedHex
 */
export function encryptSecret(plainText) {
  if (!plainText || typeof plainText !== 'string') return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, getVaultKey(), iv);
  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');
  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypts AES-256-GCM payload safely.
 */
export function decryptSecret(encryptedPayload) {
  if (!encryptedPayload || typeof encryptedPayload !== 'string') return null;
  try {
    const parts = encryptedPayload.split(':');
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(ALGO, getVaultKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    let decrypted = decipher.update(dataHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (err) {
    console.error('[crypto-vault] Error decrypting secret:', err.message);
    return null;
  }
}
