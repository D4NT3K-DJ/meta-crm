import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { encryptSecret } from '../lib/crypto-vault.js';
import { logAuditAction } from '../lib/audit-logger.js';
import {
  SUPPORTED_WEBHOOK_EVENTS,
  sendTestOutgoingWebhook,
} from '../lib/outgoing-webhook.service.js';

const router = Router();
router.use(authMiddleware);
router.use(requireRole('ADMIN'));

async function resolveOrgId(user) {
  if (user.organizationId) return user.organizationId;
  const firstOrg = await prisma.organization.findFirst({ select: { id: true } });
  return firstOrg?.id || null;
}

const updateWebhookSchema = z.object({
  outgoingWebhookUrl: z
    .string()
    .trim()
    .url('La URL del Webhook saliente debe comenzar con http:// o https://')
    .or(z.literal(''))
    .nullable()
    .optional(),
  outgoingWebhookSecret: z.string().optional().nullable(),
  clearOutgoingWebhookSecret: z.boolean().optional(),
  webhookEvents: z.array(z.enum(['LEAD_CREATED', 'STAGE_CHANGED', 'DEAL_WON'])).optional(),
  isWebhookActive: z.boolean().optional(),
});

/**
 * GET /api/settings/webhooks
 * Devuelve la configuración actual de n8n/Webhooks sin exponer hashes ni secretos en claro.
 */
router.get('/', async (req, res, next) => {
  try {
    const orgId = await resolveOrgId(req.user);
    if (!orgId) return res.status(404).json({ error: 'Organización no encontrada' });

    const integration = await prisma.webhookIntegration.findUnique({
      where: { organizationId: orgId },
    });

    res.json({
      hasApiToken: Boolean(integration?.n8nApiTokenHash),
      n8nApiTokenPrefix: integration?.n8nApiTokenPrefix || null,
      outgoingWebhookUrl: integration?.outgoingWebhookUrl || '',
      hasOutgoingWebhookSecret: Boolean(integration?.outgoingWebhookSecretCipher),
      webhookEvents: Array.isArray(integration?.webhookEvents)
        ? integration.webhookEvents
        : SUPPORTED_WEBHOOK_EVENTS,
      isWebhookActive: Boolean(integration?.isWebhookActive),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/settings/webhooks/token
 * Genera o rota el API Token de entrada para n8n.
 * Almacena únicamente su hash SHA-256 y los primeros 8 caracteres; el token completo
 * se retorna UNA SOLA VEZ en esta respuesta.
 */
router.post('/token', async (req, res, next) => {
  try {
    const orgId = await resolveOrgId(req.user);
    if (!orgId) return res.status(404).json({ error: 'Organización no encontrada' });

    const rawToken = `mcrm_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const tokenPrefix = rawToken.slice(0, 8);

    await prisma.webhookIntegration.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        n8nApiTokenHash: tokenHash,
        n8nApiTokenPrefix: tokenPrefix,
        webhookEvents: SUPPORTED_WEBHOOK_EVENTS,
        isWebhookActive: false,
      },
      update: {
        n8nApiTokenHash: tokenHash,
        n8nApiTokenPrefix: tokenPrefix,
      },
    });

    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      action: 'N8N_TOKEN_ROTATED',
      metadata: { tokenPrefix },
    });

    res.json({
      success: true,
      token: rawToken,
      n8nApiTokenPrefix: tokenPrefix,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/settings/webhooks
 * Guarda la URL de n8n saliente, secreto HMAC cifrado con AES-256-GCM, eventos y estado activo.
 */
router.put('/', async (req, res, next) => {
  try {
    const orgId = await resolveOrgId(req.user);
    if (!orgId) return res.status(404).json({ error: 'Organización no encontrada' });

    const data = updateWebhookSchema.parse(req.body);

    const updatePayload = {};
    if (data.outgoingWebhookUrl !== undefined) {
      updatePayload.outgoingWebhookUrl = data.outgoingWebhookUrl || null;
    }
    if (data.webhookEvents !== undefined) {
      updatePayload.webhookEvents = data.webhookEvents;
    }
    if (data.isWebhookActive !== undefined) {
      updatePayload.isWebhookActive = data.isWebhookActive;
    }
    if (data.clearOutgoingWebhookSecret) {
      updatePayload.outgoingWebhookSecretCipher = null;
    } else if (data.outgoingWebhookSecret && data.outgoingWebhookSecret.trim()) {
      updatePayload.outgoingWebhookSecretCipher = encryptSecret(data.outgoingWebhookSecret.trim());
    }

    const saved = await prisma.webhookIntegration.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        outgoingWebhookUrl: updatePayload.outgoingWebhookUrl ?? null,
        outgoingWebhookSecretCipher: updatePayload.outgoingWebhookSecretCipher ?? null,
        webhookEvents: updatePayload.webhookEvents ?? SUPPORTED_WEBHOOK_EVENTS,
        isWebhookActive: updatePayload.isWebhookActive ?? false,
      },
      update: updatePayload,
    });

    res.json({
      success: true,
      hasApiToken: Boolean(saved.n8nApiTokenHash),
      n8nApiTokenPrefix: saved.n8nApiTokenPrefix || null,
      outgoingWebhookUrl: saved.outgoingWebhookUrl || '',
      hasOutgoingWebhookSecret: Boolean(saved.outgoingWebhookSecretCipher),
      webhookEvents: Array.isArray(saved.webhookEvents)
        ? saved.webhookEvents
        : SUPPORTED_WEBHOOK_EVENTS,
      isWebhookActive: Boolean(saved.isWebhookActive),
    });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({
        error: err.errors?.[0]?.message || 'Configuración de webhook inválida',
        details: err.errors,
      });
    }
    next(err);
  }
});

/**
 * POST /api/settings/webhooks/test
 * Envía un TEST_EVENT a la URL configurada de n8n y devuelve el código HTTP de respuesta.
 */
router.post('/test', async (req, res, next) => {
  try {
    const orgId = await resolveOrgId(req.user);
    if (!orgId) return res.status(404).json({ error: 'Organización no encontrada' });

    const { outgoingWebhookUrl, outgoingWebhookSecret } = req.body || {};
    const result = await sendTestOutgoingWebhook(orgId, {
      outgoingWebhookUrl,
      outgoingWebhookSecret,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
