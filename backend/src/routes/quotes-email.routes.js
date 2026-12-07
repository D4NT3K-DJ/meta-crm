import { Router } from 'express';
import nodemailer from 'nodemailer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';
import { encryptSecret, decryptSecret } from '../lib/crypto-vault.js';
import { logAuditAction } from '../lib/audit-logger.js';
import { generateQuotePdf } from '../lib/quote-pdf.js';
import { dispatchOutgoingWebhook } from '../lib/outgoing-webhook.service.js';

// ============================================================
// Helpers compartidos
// ============================================================

/** Todas las operaciones de este módulo exigen una organización asignada al usuario. */
function requireOrgId(req, res) {
  const orgId = req.user?.organizationId;
  if (!orgId) {
    res.status(403).json({ error: 'Tu usuario no tiene una organización asignada.' });
    return null;
  }
  return orgId;
}

/** Contacto accesible por el usuario dentro de SU organización (aislamiento multi-inquilino). */
async function getAccessibleContact(user, orgId, contactId) {
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, organizationId: orgId },
  });
  if (!contact) return null;
  if (user.role === 'AGENT' && contact.ownerId !== user.id && contact.assigneeId !== user.id) {
    return null;
  }
  return contact;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHex(color, fallback = '#2563EB') {
  return typeof color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : fallback;
}

/** Evita que un administrador apunte el SMTP a hosts internos (mitigación básica de SSRF). */
function isDisallowedSmtpHost(host) {
  const h = String(host || '').trim().toLowerCase();
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(0\.|10\.|127\.|169\.254\.|192\.168\.)/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  if (h.includes(':')) {
    if (h === '::1' || h === '::' || /^(fc|fd|fe80)/.test(h)) return true;
  }
  return false;
}

const money = (n) =>
  new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

async function getOrgBranding(orgId) {
  return prisma.organization.findUnique({
    where: { id: orgId },
    select: { id: true, name: true, brandName: true, logoUrl: true, primaryColor: true },
  });
}

/** Plantilla HTML corporativa. El contenido del usuario siempre se escapa. */
function buildCorporateEmailHtml({ org, message, signatureName, quote }) {
  const brand = escapeHtml(org?.brandName || org?.name || 'Meta CRM');
  const color = safeHex(org?.primaryColor);
  const bodyHtml = escapeHtml(message).replace(/\r?\n/g, '<br />');

  const quoteBlock = quote
    ? `<table role="presentation" width="100%" style="margin-top:20px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc">
         <tr><td style="padding:14px 16px;font-size:13px;color:#334155">
           <strong style="color:${color}">${escapeHtml(quote.quoteNumber)}</strong> — ${escapeHtml(quote.title)}<br />
           Total: <strong>$${money(quote.totalUsd)} USD</strong>${
             quote.totalVes != null ? ` &nbsp;(Bs. ${money(quote.totalVes)})` : ''
           }<br /><span style="color:#64748b;font-size:12px">Encontrarás el detalle en el PDF adjunto.</span>
         </td></tr></table>`
    : '';

  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Segoe UI,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0">
        <tr><td style="background:${color};padding:20px 28px;color:#ffffff;font-size:18px;font-weight:700">${brand}</td></tr>
        <tr><td style="padding:28px;font-size:14px;line-height:1.65;color:#1e293b">
          ${bodyHtml}
          ${quoteBlock}
          <p style="margin:26px 0 0;color:#475569;font-size:13px">Saludos cordiales,<br /><strong>${escapeHtml(
            signatureName || brand
          )}</strong><br />${brand}</p>
        </td></tr>
        <tr><td style="padding:14px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center">
          Mensaje enviado desde ${brand}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

/** Crea el transporte SMTP de la organización con la contraseña descifrada. */
async function getOrgTransport(orgId) {
  const config = await prisma.emailConfig.findUnique({ where: { organizationId: orgId } });
  if (!config || !config.isActive) {
    const err = new Error('El correo corporativo (SMTP) no está configurado o está desactivado.');
    err.status = 400;
    throw err;
  }

  const pass = decryptSecret(config.smtpPassCipher);
  if (!pass) {
    const err = new Error('No se pudo descifrar la contraseña SMTP. Vuelve a guardar la configuración.');
    err.status = 400;
    throw err;
  }

  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpSecure,
    auth: { user: config.smtpUser, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return { transporter, config };
}

const fromHeader = (config) =>
  config.fromName ? { name: config.fromName.replace(/[\r\n"]/g, ' '), address: config.fromEmail } : config.fromEmail;

const cleanSubject = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);

// ============================================================
// 1. CONFIGURACIÓN SMTP — /api/settings/email (ADMIN)
// ============================================================
export const emailSettingsRouter = Router();
emailSettingsRouter.use(authMiddleware);
emailSettingsRouter.use(requireRole('ADMIN', 'SUPER_ADMIN'));

const smtpSchema = z.object({
  smtpHost: z
    .string()
    .trim()
    .min(3)
    .max(255)
    .regex(/^[a-zA-Z0-9]([a-zA-Z0-9.\-:]*[a-zA-Z0-9])?$/, 'Host SMTP inválido')
    .refine((h) => !isDisallowedSmtpHost(h), 'El host SMTP no puede ser una dirección interna o local'),
  smtpPort: z.coerce.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  smtpUser: z.string().trim().min(1).max(255),
  smtpPass: z.string().max(500).optional().nullable(),
  fromName: z.string().trim().max(120).optional().nullable(),
  fromEmail: z.string().trim().email(),
  isActive: z.boolean().optional(),
});

emailSettingsRouter.get('/', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const config = await prisma.emailConfig.findUnique({ where: { organizationId: orgId } });
    res.json({
      configured: Boolean(config),
      smtpHost: config?.smtpHost || '',
      smtpPort: config?.smtpPort ?? 587,
      smtpSecure: config?.smtpSecure ?? false,
      smtpUser: config?.smtpUser || '',
      hasPassword: Boolean(config?.smtpPassCipher),
      fromName: config?.fromName || '',
      fromEmail: config?.fromEmail || '',
      isActive: config?.isActive ?? true,
    });
  } catch (err) {
    next(err);
  }
});

emailSettingsRouter.put('/', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const data = smtpSchema.parse(req.body);
    const existing = await prisma.emailConfig.findUnique({ where: { organizationId: orgId } });

    if (!data.smtpPass && !existing?.smtpPassCipher) {
      return res.status(400).json({ error: 'La contraseña SMTP es obligatoria la primera vez.' });
    }

    const payload = {
      smtpHost: data.smtpHost,
      smtpPort: data.smtpPort,
      smtpSecure: data.smtpSecure,
      smtpUser: data.smtpUser,
      fromName: data.fromName || null,
      fromEmail: data.fromEmail,
      isActive: data.isActive ?? true,
      ...(data.smtpPass ? { smtpPassCipher: encryptSecret(data.smtpPass) } : {}),
    };

    const saved = await prisma.emailConfig.upsert({
      where: { organizationId: orgId },
      create: { organizationId: orgId, ...payload },
      update: payload,
    });

    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      action: 'EMAIL_CONFIG_UPDATED',
      metadata: { smtpHost: saved.smtpHost, smtpPort: saved.smtpPort, passwordChanged: Boolean(data.smtpPass) },
    });

    res.json({
      success: true,
      configured: true,
      smtpHost: saved.smtpHost,
      smtpPort: saved.smtpPort,
      smtpSecure: saved.smtpSecure,
      smtpUser: saved.smtpUser,
      hasPassword: Boolean(saved.smtpPassCipher),
      fromName: saved.fromName || '',
      fromEmail: saved.fromEmail,
      isActive: saved.isActive,
    });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Configuración SMTP inválida' });
    }
    next(err);
  }
});

/** Envía un correo de prueba real al correo del administrador autenticado. */
emailSettingsRouter.post('/test', async (req, res) => {
  const orgId = requireOrgId(req, res);
  if (!orgId) return;

  try {
    const { transporter, config } = await getOrgTransport(orgId);
    const org = await getOrgBranding(orgId);

    await transporter.sendMail({
      from: fromHeader(config),
      to: req.user.email,
      subject: 'Prueba de correo corporativo (SMTP)',
      html: buildCorporateEmailHtml({
        org,
        message: '¡Conexión exitosa! Tu configuración SMTP funciona correctamente y ya puedes enviar correos y cotizaciones desde el CRM.',
        signatureName: req.user.name,
      }),
    });

    res.json({ success: true, message: `Correo de prueba enviado a ${req.user.email}` });
  } catch (err) {
    const status = err.status || 502;
    res.status(status).json({
      success: false,
      error: `No se pudo enviar el correo de prueba: ${String(err.message || 'error desconocido').slice(0, 300)}`,
    });
  }
});

// ============================================================
// 2. ENVÍO DE CORREOS — /api/emails
// ============================================================
export const emailsRouter = Router();
emailsRouter.use(authMiddleware);

const emailSendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `email-user:${req.user?.id || 'anon'}`,
  message: { error: 'Has alcanzado el límite de envíos de correo. Intenta de nuevo en unos minutos.' },
});

const sendEmailSchema = z.object({
  contactId: z.string().min(1),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(20000),
  quoteId: z.string().optional().nullable(),
});

emailsRouter.post('/send', emailSendLimiter, async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const data = sendEmailSchema.parse(req.body);

    const contact = await getAccessibleContact(req.user, orgId, data.contactId);
    if (!contact) return res.status(404).json({ error: 'Contacto no encontrado' });
    if (!contact.email) {
      return res.status(400).json({ error: 'El contacto no tiene un correo electrónico registrado.' });
    }

    let quote = null;
    if (data.quoteId) {
      quote = await prisma.quote.findFirst({
        where: { id: data.quoteId, organizationId: orgId, contactId: contact.id },
      });
      if (!quote) return res.status(404).json({ error: 'Cotización no encontrada para este contacto' });
    }

    const org = await getOrgBranding(orgId);
    const subject = cleanSubject(data.subject);
    const html = buildCorporateEmailHtml({ org, message: data.message, signatureName: req.user.name, quote });

    let attachments;
    if (quote) {
      const pdf = await generateQuotePdf({ quote, organization: org, contact });
      attachments = [{ filename: `${quote.quoteNumber}.pdf`, content: pdf, contentType: 'application/pdf' }];
    }

    let transport;
    try {
      transport = await getOrgTransport(orgId);
    } catch (cfgErr) {
      return res.status(cfgErr.status || 400).json({ error: cfgErr.message });
    }

    const attachmentUrl = quote ? `/api/quotes/${quote.id}/pdf` : null;

    try {
      await transport.transporter.sendMail({
        from: fromHeader(transport.config),
        to: contact.email,
        subject,
        html,
        attachments,
      });
    } catch (sendErr) {
      const log = await prisma.emailLog.create({
        data: {
          organizationId: orgId,
          contactId: contact.id,
          userId: req.user.id,
          toEmail: contact.email,
          subject,
          bodyHtml: html,
          attachmentUrl,
          status: 'FAILED',
          errorMessage: String(sendErr.message || 'Error SMTP').slice(0, 500),
        },
      });
      return res.status(502).json({
        error: `No se pudo enviar el correo: ${String(sendErr.message || 'error SMTP').slice(0, 300)}`,
        logId: log.id,
      });
    }

    const log = await prisma.emailLog.create({
      data: {
        organizationId: orgId,
        contactId: contact.id,
        userId: req.user.id,
        toEmail: contact.email,
        subject,
        bodyHtml: html,
        attachmentUrl,
        status: 'SENT',
      },
    });

    if (quote && quote.status === 'DRAFT') {
      await prisma.quote.update({ where: { id: quote.id }, data: { status: 'SENT' } });
    }

    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      contactId: contact.id,
      action: 'EMAIL_SENT',
      metadata: { emailLogId: log.id, subject, toEmail: contact.email, quoteNumber: quote?.quoteNumber || null },
    });

    res.status(201).json({ success: true, id: log.id, toEmail: contact.email });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Datos de correo inválidos' });
    }
    next(err);
  }
});

// ============================================================
// 3. HISTORIAL DE CORREOS POR CONTACTO — /api/contacts/:contactId/emails
// ============================================================
export const contactEmailsRouter = Router({ mergeParams: true });
contactEmailsRouter.use(authMiddleware);

contactEmailsRouter.get('/', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const contact = await getAccessibleContact(req.user, orgId, req.params.contactId);
    if (!contact) return res.status(404).json({ error: 'Contacto no encontrado' });

    const emails = await prisma.emailLog.findMany({
      where: { organizationId: orgId, contactId: contact.id },
      orderBy: { sentAt: 'desc' },
      take: 50,
      select: {
        id: true,
        toEmail: true,
        subject: true,
        status: true,
        errorMessage: true,
        attachmentUrl: true,
        sentAt: true,
        user: { select: { id: true, name: true } },
      },
    });

    res.json(emails);
  } catch (err) {
    next(err);
  }
});

// ============================================================
// 4. COTIZACIONES — /api/quotes
// ============================================================
export const quotesRouter = Router();
quotesRouter.use(authMiddleware);

const optionalPositive = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? undefined : Number(v)),
  z.number().positive().max(1_000_000_000).optional()
);

const quoteItemSchema = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z.coerce.number().positive().max(1_000_000),
  unitPrice: z.coerce.number().min(0).max(1_000_000_000),
});

const quoteSchema = z.object({
  contactId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  items: z.array(quoteItemSchema).min(1).max(100),
  taxRate: z.coerce.number().min(0).max(100).default(16),
  exchangeRateBcv: optionalPositive,
  notes: z.string().max(5000).optional().nullable(),
  validUntil: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), 'Fecha de validez inválida'),
});

const QUOTE_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED'];

/** El servidor recalcula SIEMPRE los totales; nunca se confía en los del cliente. */
function computeTotals(items, taxRate, exchangeRateBcv) {
  const normalized = items.map((it) => ({
    description: it.description,
    quantity: it.quantity,
    unitPrice: round2(it.unitPrice),
    total: round2(it.quantity * it.unitPrice),
  }));
  const subtotal = round2(normalized.reduce((acc, it) => acc + it.total, 0));
  const taxAmount = round2((subtotal * taxRate) / 100);
  const totalUsd = round2(subtotal + taxAmount);
  const totalVes = exchangeRateBcv ? round2(totalUsd * exchangeRateBcv) : null;
  return { items: normalized, subtotal, taxAmount, totalUsd, totalVes };
}

async function createQuoteWithNumber(orgId, baseData) {
  const year = new Date().getFullYear();
  const prefix = `COT-${year}-`;

  for (let attempt = 0; attempt < 6; attempt++) {
    const last = await prisma.quote.findFirst({
      where: { organizationId: orgId, quoteNumber: { startsWith: prefix } },
      orderBy: { quoteNumber: 'desc' },
      select: { quoteNumber: true },
    });
    const lastSeq = last ? parseInt(last.quoteNumber.slice(prefix.length), 10) || 0 : 0;
    const quoteNumber = `${prefix}${String(lastSeq + 1 + attempt).padStart(4, '0')}`;

    try {
      return await prisma.quote.create({ data: { ...baseData, organizationId: orgId, quoteNumber } });
    } catch (err) {
      if (err.code !== 'P2002') throw err; // reintentar solo ante colisión del correlativo
    }
  }
  throw new Error('No se pudo generar el correlativo de la cotización. Intenta nuevamente.');
}

function quoteAccessWhere(user, orgId) {
  const where = { organizationId: orgId };
  if (user.role === 'AGENT') {
    where.OR = [
      { createdById: user.id },
      { contact: { ownerId: user.id } },
      { contact: { assigneeId: user.id } },
    ];
  }
  return where;
}

quotesRouter.get('/', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const where = quoteAccessWhere(req.user, orgId);

    const [quotes, grouped] = await Promise.all([
      prisma.quote.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 300,
        include: {
          contact: {
            select: { id: true, firstName: true, lastName: true, email: true, phone: true, company: true },
          },
          createdBy: { select: { id: true, name: true } },
        },
      }),
      prisma.quote.groupBy({ by: ['status'], where, _count: { _all: true }, _sum: { totalUsd: true } }),
    ]);

    const byStatus = Object.fromEntries(
      grouped.map((g) => [g.status, { count: g._count._all, totalUsd: g._sum.totalUsd || 0 }])
    );
    const totalCount = grouped.reduce((a, g) => a + g._count._all, 0);
    const totalQuotedUsd = grouped.reduce((a, g) => a + (g._sum.totalUsd || 0), 0);
    const accepted = byStatus.ACCEPTED?.count || 0;
    const decided = accepted + (byStatus.REJECTED?.count || 0);

    res.json({
      data: quotes,
      summary: {
        totalCount,
        totalQuotedUsd: round2(totalQuotedUsd),
        acceptedCount: accepted,
        acceptedUsd: round2(byStatus.ACCEPTED?.totalUsd || 0),
        closeRate: decided > 0 ? Math.round((accepted / decided) * 100) : 0,
        byStatus,
      },
    });
  } catch (err) {
    next(err);
  }
});

quotesRouter.post('/', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const data = quoteSchema.parse(req.body);

    const contact = await getAccessibleContact(req.user, orgId, data.contactId);
    if (!contact) return res.status(404).json({ error: 'Contacto no encontrado' });

    const totals = computeTotals(data.items, data.taxRate, data.exchangeRateBcv);

    const quote = await createQuoteWithNumber(orgId, {
      contactId: contact.id,
      createdById: req.user.id,
      title: data.title,
      items: totals.items,
      subtotal: totals.subtotal,
      taxRate: data.taxRate,
      taxAmount: totals.taxAmount,
      totalUsd: totals.totalUsd,
      exchangeRateBcv: data.exchangeRateBcv ?? null,
      totalVes: totals.totalVes,
      notes: data.notes?.trim() || null,
      validUntil: data.validUntil ? new Date(data.validUntil) : null,
      status: 'DRAFT',
    });

    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      contactId: contact.id,
      action: 'QUOTE_CREATED',
      metadata: { quoteId: quote.id, quoteNumber: quote.quoteNumber, totalUsd: quote.totalUsd },
    });

    res.status(201).json(quote);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Datos de cotización inválidos' });
    }
    next(err);
  }
});

/** Descarga la cotización como PDF generado en el servidor. */
quotesRouter.get('/:id/pdf', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const quote = await prisma.quote.findFirst({
      where: { id: req.params.id, ...quoteAccessWhere(req.user, orgId) },
      include: { contact: true },
    });
    if (!quote) return res.status(404).json({ error: 'Cotización no encontrada' });

    const org = await getOrgBranding(orgId);
    const pdf = await generateQuotePdf({ quote, organization: org, contact: quote.contact });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${quote.quoteNumber}.pdf"`);
    res.send(pdf);
  } catch (err) {
    next(err);
  }
});

/**
 * Al aceptar una cotización, mueve a la etapa "Ganada" los tratos existentes del cliente
 * en los pipelines de ESTA organización y actualiza su valor.
 */
async function applyAcceptedQuoteToPipeline(quote, orgId, userId) {
  const entries = await prisma.pipelineEntry.findMany({
    where: { contactId: quote.contactId, pipeline: { organizationId: orgId } },
    include: {
      stage: true,
      pipeline: { include: { stages: { orderBy: { order: 'asc' } } } },
      contact: true,
    },
  });

  const moved = [];
  for (const entry of entries) {
    const wonStage = entry.pipeline.stages.find((s) => s.isWon);
    if (!wonStage) continue;

    const changedStage = entry.stageId !== wonStage.id;
    await prisma.pipelineEntry.update({
      where: { id: entry.id },
      data: {
        value: quote.totalUsd,
        ...(changedStage ? { stageId: wonStage.id, movedAt: new Date() } : {}),
      },
    });

    if (changedStage) {
      await prisma.activity.create({
        data: {
          type: 'STAGE_CHANGE',
          subject: 'Cotización aceptada',
          description: `${quote.quoteNumber} aceptada: movido de "${entry.stage.name}" a "${wonStage.name}"`,
          contactId: quote.contactId,
          userId,
        },
      });

      const payload = {
        source: 'QUOTE_ACCEPTED',
        quoteNumber: quote.quoteNumber,
        pipelineId: entry.pipelineId,
        pipelineName: entry.pipeline.name,
        entryId: entry.id,
        fromStage: entry.stage.name,
        toStage: wonStage.name,
        stageId: wonStage.id,
        value: quote.totalUsd,
        contact: entry.contact,
      };
      dispatchOutgoingWebhook(orgId, 'STAGE_CHANGED', payload);
      dispatchOutgoingWebhook(orgId, 'DEAL_WON', payload);
    }
    moved.push({ entryId: entry.id, from: entry.stage.name, to: wonStage.name, changedStage });
  }
  return moved;
}

quotesRouter.patch('/:id/status', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const { status } = z.object({ status: z.enum(QUOTE_STATUSES) }).parse(req.body);

    const existing = await prisma.quote.findFirst({
      where: { id: req.params.id, ...quoteAccessWhere(req.user, orgId) },
    });
    if (!existing) return res.status(404).json({ error: 'Cotización no encontrada' });

    if (existing.status === status) {
      return res.json({ ...existing, pipeline: [] });
    }

    const updated = await prisma.quote.update({ where: { id: existing.id }, data: { status } });

    let pipeline = [];
    if (status === 'ACCEPTED') {
      pipeline = await applyAcceptedQuoteToPipeline(updated, orgId, req.user.id);
    }

    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      contactId: updated.contactId,
      action: 'QUOTE_STATUS_CHANGED',
      metadata: {
        quoteId: updated.id,
        quoteNumber: updated.quoteNumber,
        from: existing.status,
        to: status,
        pipelineMoves: pipeline.length,
      },
    });

    res.json({ ...updated, pipeline });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Estado de cotización inválido' });
    }
    next(err);
  }
});
