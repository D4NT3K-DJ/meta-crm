import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { logAuditAction } from '../lib/audit-logger.js';

const router = Router();

function hashApiToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function cleanPhone(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  return digits.length >= 7 ? digits : null;
}

/**
 * Middleware de autenticación por API Token para integraciones externas (n8n / Make / Zapier).
 * Lee el token desde Authorization: Bearer <token> o X-API-Key, calcula su SHA-256
 * y resuelve automáticamente la organizationId aislada sin requerir JWT de sesión.
 */
async function n8nApiTokenAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const apiKeyHeader = req.headers['x-api-key'];

    let rawToken = null;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      rawToken = authHeader.slice(7).trim();
    } else if (typeof apiKeyHeader === 'string' && apiKeyHeader.trim()) {
      rawToken = apiKeyHeader.trim();
    }

    if (!rawToken) {
      return res.status(401).json({
        error: 'Token de API requerido. Envía Authorization: Bearer <token> o el header X-API-Key.',
      });
    }

    const tokenHash = hashApiToken(rawToken);
    const integration = await prisma.webhookIntegration.findUnique({
      where: { n8nApiTokenHash: tokenHash },
      select: { organizationId: true },
    });

    if (!integration) {
      return res.status(401).json({ error: 'Token de API inválido o revocado.' });
    }

    req.n8nOrganizationId = integration.organizationId;
    next();
  } catch (err) {
    next(err);
  }
}

const n8nIngestSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  phone: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  tag: z.union([z.string(), z.array(z.string())]).optional().nullable(),
  stageName: z.string().optional().nullable(),
  customFields: z.record(z.unknown()).optional().nullable(),
  notes: z.string().optional().nullable(),
});

/**
 * POST /api/webhooks/n8n
 * Recibe payloads externos desde n8n y realiza upsert multi-inquilino de Contact + Tag + PipelineEntry.
 */
router.post('/', n8nApiTokenAuth, async (req, res, next) => {
  try {
    const orgId = req.n8nOrganizationId;
    const data = n8nIngestSchema.parse(req.body || {});

    const normalizedPhone = cleanPhone(data.phone);
    const normalizedEmail = data.email ? data.email.trim().toLowerCase() : null;

    if (!normalizedPhone && !normalizedEmail && !data.name) {
      return res.status(400).json({
        error: 'Se requiere al menos phone, email o name para registrar el contacto.',
      });
    }

    const nameParts = (data.name || 'Lead n8n').trim().split(/\s+/);
    const firstName = nameParts[0] || 'Lead';
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : null;

    // 1. Buscar contacto existente estrictamente dentro de la organización del token
    let existingContact = null;
    if (normalizedPhone) {
      existingContact = await prisma.contact.findFirst({
        where: {
          organizationId: orgId,
          OR: [{ phone: normalizedPhone }, { whatsappId: normalizedPhone }],
        },
      });
    }

    if (!existingContact && normalizedEmail) {
      existingContact = await prisma.contact.findFirst({
        where: {
          organizationId: orgId,
          email: normalizedEmail,
        },
      });
    }

    let contact;
    let isNew = false;

    if (!existingContact) {
      isNew = true;
      contact = await prisma.contact.create({
        data: {
          organizationId: orgId,
          firstName,
          lastName,
          phone: normalizedPhone,
          whatsappId: normalizedPhone,
          email: normalizedEmail,
          source: 'IMPORT',
          status: 'LEAD',
          notes: data.notes || null,
          customFields: data.customFields ? JSON.stringify(data.customFields) : null,
        },
      });
    } else {
      let mergedCustomFields = existingContact.customFields;
      if (data.customFields) {
        let prev = {};
        try {
          prev = existingContact.customFields ? JSON.parse(existingContact.customFields) : {};
        } catch {
          prev = {};
        }
        mergedCustomFields = JSON.stringify({ ...prev, ...data.customFields });
      }

      const mergedNotes = data.notes
        ? existingContact.notes
          ? `${existingContact.notes}\n[n8n] ${data.notes}`
          : data.notes
        : existingContact.notes;

      contact = await prisma.contact.update({
        where: { id: existingContact.id },
        data: {
          firstName: data.name ? firstName : existingContact.firstName,
          lastName: data.name && lastName ? lastName : existingContact.lastName,
          phone: existingContact.phone || normalizedPhone,
          whatsappId: existingContact.whatsappId || normalizedPhone,
          email: existingContact.email || normalizedEmail,
          notes: mergedNotes,
          customFields: mergedCustomFields,
        },
      });
    }

    // 2. Asignar etiqueta(s) si se especificaron
    const tagsToApply = Array.isArray(data.tag)
      ? data.tag.map((t) => String(t).trim()).filter(Boolean)
      : data.tag
      ? [String(data.tag).trim()].filter(Boolean)
      : [];

    if (tagsToApply.length > 0) {
      const connectIds = [];
      for (const tagName of tagsToApply) {
        let tag = await prisma.tag.findUnique({ where: { name: tagName } });
        if (!tag) {
          tag = await prisma.tag.create({
            data: { name: tagName, color: '#6366F1' },
          });
        }
        connectIds.push({ id: tag.id });
      }
      contact = await prisma.contact.update({
        where: { id: contact.id },
        data: { tags: { connect: connectIds } },
        include: { tags: true },
      });
    }

    // 3. Upsert en el Pipeline de la organización (por stageName o primera etapa)
    let pipelineEntry = null;
    const pipeline = await prisma.pipeline.findFirst({
      where: { organizationId: orgId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: {
        stages: { orderBy: { order: 'asc' } },
      },
    });

    if (pipeline && pipeline.stages.length > 0) {
      let targetStage = pipeline.stages[0];
      if (data.stageName && data.stageName.trim()) {
        const wanted = data.stageName.trim().toLowerCase();
        const matched = pipeline.stages.find((s) => s.name.trim().toLowerCase() === wanted);
        if (matched) targetStage = matched;
      }

      const existingEntry = await prisma.pipelineEntry.findUnique({
        where: {
          pipelineId_contactId: {
            pipelineId: pipeline.id,
            contactId: contact.id,
          },
        },
      });

      if (existingEntry) {
        pipelineEntry = await prisma.pipelineEntry.update({
          where: { id: existingEntry.id },
          data: {
            stageId: targetStage.id,
            movedAt: new Date(),
            notes: data.notes || existingEntry.notes,
          },
          include: { stage: true },
        });
      } else {
        pipelineEntry = await prisma.pipelineEntry.create({
          data: {
            pipelineId: pipeline.id,
            stageId: targetStage.id,
            contactId: contact.id,
            movedAt: new Date(),
            notes: data.notes || 'Ingresado vía integración n8n',
          },
          include: { stage: true },
        });
      }
    }

    // 4. Registrar origen en AuditLog
    logAuditAction({
      organizationId: orgId,
      contactId: contact.id,
      action: 'N8N_WEBHOOK_INGEST',
      metadata: {
        operation: isNew ? 'created' : 'updated',
        stageName: pipelineEntry?.stage?.name || null,
        tags: tagsToApply,
      },
    });

    return res.status(isNew ? 201 : 200).json({
      success: true,
      action: isNew ? 'created' : 'updated',
      contact,
      pipelineEntry,
    });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Payload n8n inválido', details: err.errors });
    }
    next(err);
  }
});

export default router;
