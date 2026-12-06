import { verifyMetaWebhookSignature } from '../lib/meta-webhook-security.js';
import { prisma } from '../lib/prisma.js';
import { decryptSecret } from '../lib/crypto-vault.js';

export function requireMetaWebhookSignature(secretEnvVars) {
  const envVarNames = Array.isArray(secretEnvVars) ? secretEnvVars : [secretEnvVars];

  return async (req, res, next) => {
    const signature = req.headers['x-hub-signature-256'];

    if (!signature) {
      console.warn('[webhook-security] Rejected request: missing X-Hub-Signature-256 header');
      return res.status(401).json({ error: 'Missing X-Hub-Signature-256 header' });
    }

    if (!req.rawBody) {
      console.error('[webhook-security] req.rawBody is missing. Ensure express.json({ verify: ... }) is configured before routes.');
      return res.status(500).json({ error: 'Internal server error: raw body capture missing' });
    }

    // 1. Check environment secrets
    const candidateEnvSecrets = envVarNames.map((name) => process.env[name]).filter(Boolean);
    for (const secret of candidateEnvSecrets) {
      if (verifyMetaWebhookSignature(req.rawBody, signature, secret)) {
        return next();
      }
    }

    // 2. Dynamic tenant resolution directly on Organization
    try {
      const body = req.body;
      let tenantSecret = null;

      const phoneNumberId = body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
      if (phoneNumberId) {
        const org = await prisma.organization.findUnique({
          where: { waPhoneNumberId: phoneNumberId },
          select: { metaAppSecret: true },
        });
        if (org?.metaAppSecret) {
          tenantSecret = decryptSecret(org.metaAppSecret);
        }
      }

      if (tenantSecret && verifyMetaWebhookSignature(req.rawBody, signature, tenantSecret)) {
        return next();
      }
    } catch (err) {
      console.warn('[webhook-security] Dynamic tenant signature check error:', err.message);
    }

    console.warn('[webhook-security] Rejected request with invalid/unmatched signature');
    return res.status(403).json({ error: 'Invalid webhook signature' });
  };
}
