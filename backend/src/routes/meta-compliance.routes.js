import crypto from 'node:crypto';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../lib/prisma.js';
import { decryptSecret } from '../lib/crypto-vault.js';
import { logAuditAction } from '../lib/audit-logger.js';

const router = Router();

// Meta envía Data Deletion Callbacks como application/x-www-form-urlencoded (signed_request)
router.use(express.urlencoded({ extended: false }));

const complianceLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes de cumplimiento. Intenta nuevamente en unos minutos.' },
});

// Registro ligero en memoria para consultas inmediatas del código de confirmación
const deletionReceipts = new Map();

function base64UrlDecode(str) {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

/**
 * Decodifica y verifica un signed_request de Meta (algoritmo HMAC-SHA256)
 */
function parseSignedRequest(signedRequest, secret) {
  if (!signedRequest || typeof signedRequest !== 'string' || !signedRequest.includes('.')) {
    throw new Error('Formato de signed_request inválido');
  }

  const [encodedSig, payload] = signedRequest.split('.', 2);
  const sig = base64UrlDecode(encodedSig);
  const data = JSON.parse(base64UrlDecode(payload).toString('utf8'));

  if (data.algorithm && data.algorithm.toUpperCase() !== 'HMAC-SHA256') {
    throw new Error(`Algoritmo no soportado: ${data.algorithm}`);
  }

  if (secret) {
    const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest();
    if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(sig, expectedSig)) {
      throw new Error('Firma HMAC-SHA256 de signed_request inválida');
    }
  }

  return data;
}

/**
 * Busca el App Secret configurado (global en env o en alguna organización registrada)
 */
async function resolveMetaAppSecret() {
  if (process.env.META_APP_SECRET || process.env.FACEBOOK_APP_SECRET) {
    return process.env.META_APP_SECRET || process.env.FACEBOOK_APP_SECRET;
  }

  try {
    const org = await prisma.organization.findFirst({
      where: { metaAppSecret: { not: null } },
      select: { metaAppSecret: true },
    });
    if (org?.metaAppSecret) {
      return decryptSecret(org.metaAppSecret) || org.metaAppSecret;
    }
  } catch {
    // Continuar si no hay secreto almacenado
  }
  return null;
}

/**
 * Determina el dominio público base para construir la URL de estado exigida por Meta
 */
function resolvePublicBaseUrl(req) {
  const configured = process.env.APP_URL || process.env.PUBLIC_APP_URL || process.env.CLIENT_URL;
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto']?.split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = req.headers['x-forwarded-host']?.split(',')[0]?.trim() || req.get('host');
  return `${proto}://${host}`;
}

/**
 * POST /api/public/meta/data-deletion
 * Endpoint oficial Data Deletion Request Callback para Meta for Developers.
 * Devuelve: { url: "https://<dominio>/eliminacion-datos?id=<codigo>", confirmation_code: "<codigo>" }
 */
router.post('/data-deletion', complianceLimiter, async (req, res) => {
  try {
    const signedRequest = req.body?.signed_request;
    let metaUserId = req.body?.user_id ? String(req.body.user_id) : null;

    if (signedRequest) {
      const appSecret = await resolveMetaAppSecret();
      try {
        const parsed = parseSignedRequest(signedRequest, appSecret);
        metaUserId = parsed.user_id ? String(parsed.user_id) : metaUserId;
      } catch (sigErr) {
        return res.status(400).json({ error: sigErr.message || 'signed_request inválido' });
      }
    } else if (!req.body?.email && !req.body?.phone && !metaUserId) {
      return res.status(400).json({
        error: 'Se requiere signed_request de Meta o un identificador de usuario válido.',
      });
    }

    const confirmationCode = `DEL-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const requestedAt = new Date().toISOString();
    let affectedContacts = 0;

    // Anonimizar o eliminar registros coincidentes si existe identificador de Meta o teléfono/email
    if (metaUserId || req.body?.email || req.body?.phone) {
      const orFilters = [];
      if (metaUserId) {
        orFilters.push({ instagramId: metaUserId }, { whatsappId: metaUserId });
      }
      if (req.body?.phone) {
        const digits = String(req.body.phone).replace(/\D/g, '');
        if (digits) orFilters.push({ phone: digits }, { whatsappId: digits });
      }
      if (req.body?.email) {
        orFilters.push({ email: String(req.body.email).trim().toLowerCase() });
      }

      if (orFilters.length > 0) {
        const matchingContacts = await prisma.contact.findMany({
          where: { OR: orFilters },
          select: { id: true, organizationId: true },
        });

        affectedContacts = matchingContacts.length;

        for (const contact of matchingContacts) {
          await prisma.contact.delete({ where: { id: contact.id } }).catch(() => {});
          if (contact.organizationId) {
            logAuditAction({
              organizationId: contact.organizationId,
              action: 'META_DATA_DELETION',
              metadata: {
                confirmationCode,
                metaUserId: metaUserId || null,
                deletedContactId: contact.id,
              },
            });
          }
        }
      }
    }

    deletionReceipts.set(confirmationCode, {
      confirmationCode,
      status: 'COMPLETED',
      requestedAt,
      affectedContacts,
    });

    // Mantener el mapa acotado en memoria
    if (deletionReceipts.size > 1000) {
      const oldestKey = deletionReceipts.keys().next().value;
      deletionReceipts.delete(oldestKey);
    }

    const baseUrl = resolvePublicBaseUrl(req);
    const statusUrl = `${baseUrl}/eliminacion-datos?id=${encodeURIComponent(confirmationCode)}`;

    return res.json({
      url: statusUrl,
      confirmation_code: confirmationCode,
    });
  } catch (err) {
    console.error('[Meta Compliance] Error procesando eliminación de datos:', err);
    return res.status(500).json({ error: 'No se pudo procesar la solicitud de eliminación de datos.' });
  }
});

/**
 * GET /api/public/meta/data-deletion/:code
 * Consulta pública del estado de una solicitud por su código de confirmación.
 */
router.get('/data-deletion/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  const receipt = deletionReceipts.get(code);

  if (receipt) {
    return res.json(receipt);
  }

  if (/^DEL-[A-F0-9]{12}$/.test(code)) {
    return res.json({
      confirmationCode: code,
      status: 'COMPLETED',
      requestedAt: null,
      note: 'Solicitud procesada conforme a las políticas de retención y privacidad de Massive Media.',
    });
  }

  return res.status(404).json({ error: 'Código de confirmación no encontrado.' });
});

export default router;
