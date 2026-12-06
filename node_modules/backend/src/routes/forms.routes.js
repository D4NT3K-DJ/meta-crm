import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { logAuditAction } from '../lib/audit-logger.js';
import { dispatchOutgoingWebhook } from '../lib/outgoing-webhook.service.js';

const publicFormsRouter = Router();
const privateFormsRouter = Router();

// Rate limiting para envíos públicos (anti-spam)
const publicSubmitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes desde esta IP. Intenta en unos minutos.' },
});

// Helper para normalizar slug a formato URL amigable
function cleanSlug(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// Helper para normalizar número de teléfono (remueve caracteres no numéricos)
function cleanPhone(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  return digits.length >= 7 ? digits : null;
}

// Esquema de validación para crear/editar formulario
const formFieldSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['TEXT', 'PHONE', 'EMAIL', 'SELECT', 'TEXTAREA']),
  placeholder: z.string().optional().nullable(),
  required: z.boolean().default(false),
  options: z.array(z.string()).optional().nullable(),
});

const formPayloadSchema = z.object({
  title: z.string().min(1, 'El título es obligatorio'),
  slug: z.string().min(2, 'El slug debe tener al menos 2 caracteres'),
  description: z.string().optional().nullable(),
  bannerUrl: z.string().optional().nullable(),
  accentColor: z.string().default('#0284c7'),
  fields: z.array(formFieldSchema).min(1, 'Debe incluir al menos un campo en el formulario'),
  targetStageId: z.coerce.number().int().optional().nullable(),
  autoAssignTag: z.string().optional().nullable(),
  assignedAgentId: z.string().optional().nullable(),
  successMessage: z.string().default('¡Gracias por registrarte! Nos pondremos en contacto contigo pronto.'),
  whatsappRedirectUrl: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

// ==========================================
// A. RUTAS PÚBLICAS (SIN AUTENTICACIÓN)
// ==========================================

/**
 * GET /api/public/forms/:slug
 * Obtiene la configuración visual y campos del formulario, incrementando viewsCount.
 */
publicFormsRouter.get('/:slug', async (req, res, next) => {
  try {
    const slug = cleanSlug(req.params.slug);

    const form = await prisma.leadForm.findUnique({
      where: { slug },
      include: {
        organization: {
          select: {
            name: true,
            logoUrl: true,
            primaryColor: true,
          },
        },
      },
    });

    if (!form || !form.isActive) {
      return res.status(404).json({ error: 'Formulario no encontrado o actualmente inactivo' });
    }

    // Incrementar conteo de visitas en segundo plano
    setImmediate(async () => {
      try {
        await prisma.leadForm.update({
          where: { id: form.id },
          data: { viewsCount: { increment: 1 } },
        });
      } catch (e) {
        console.error('[Forms] Error incrementando viewsCount:', e.message);
      }
    });

    res.json({
      id: form.id,
      slug: form.slug,
      title: form.title,
      description: form.description,
      bannerUrl: form.bannerUrl,
      accentColor: form.accentColor,
      fields: form.fields,
      successMessage: form.successMessage,
      whatsappRedirectUrl: form.whatsappRedirectUrl,
      organization: form.organization,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/public/forms/:slug/submit
 * Procesa el envío público del lead:
 * 1. Extrae nombre, teléfono y correo
 * 2. Busca o crea Contact
 * 3. Asigna etiqueta autoAssignTag y customFields
 * 4. Mueve/crea el trato en el Pipeline
 * 5. Registra AuditLog y FormSubmission
 */
publicFormsRouter.post('/:slug/submit', publicSubmitLimiter, async (req, res, next) => {
  try {
    const slug = cleanSlug(req.params.slug);
    const answers = req.body?.answers || req.body || {};

    const form = await prisma.leadForm.findUnique({
      where: { slug },
      include: {
        organization: true,
        targetStage: {
          include: { pipeline: true },
        },
      },
    });

    if (!form || !form.isActive) {
      return res.status(404).json({ error: 'Formulario no encontrado o actualmente inactivo' });
    }

    // 1. Extraer nombre, teléfono y correo según tipos de campos configurados
    const fieldsList = Array.isArray(form.fields) ? form.fields : [];
    let extractedName = '';
    let extractedPhone = '';
    let extractedEmail = '';

    for (const field of fieldsList) {
      const val = answers[field.id] || answers[field.label];
      if (!val) continue;

      if (field.type === 'PHONE' && !extractedPhone) {
        extractedPhone = String(val);
      } else if (field.type === 'EMAIL' && !extractedEmail) {
        extractedEmail = String(val);
      } else if (field.type === 'TEXT' && !extractedName) {
        extractedName = String(val);
      }
    }

    // Fallbacks si las claves vienen nombradas directamente
    if (!extractedName && (answers.name || answers.nombre)) {
      extractedName = answers.name || answers.nombre;
    }
    if (!extractedPhone && (answers.phone || answers.telefono || answers.whatsapp)) {
      extractedPhone = answers.phone || answers.telefono || answers.whatsapp;
    }
    if (!extractedEmail && (answers.email || answers.correo)) {
      extractedEmail = answers.email || answers.correo;
    }

    const normalizedPhone = cleanPhone(extractedPhone);
    const normalizedEmail = extractedEmail ? extractedEmail.trim().toLowerCase() : null;

    // Desglosar nombre y apellido
    const nameParts = (extractedName || 'Nuevo Lead Web').trim().split(/\s+/);
    const firstName = nameParts[0] || 'Nuevo Lead';
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : null;

    // 2. Buscar o crear el Contact dentro de la organización
    let contact = null;
    if (normalizedPhone) {
      contact = await prisma.contact.findFirst({
        where: {
          organizationId: form.organizationId,
          OR: [{ phone: normalizedPhone }, { whatsappId: normalizedPhone }],
        },
      });
    }

    if (!contact && normalizedEmail) {
      contact = await prisma.contact.findFirst({
        where: {
          organizationId: form.organizationId,
          email: normalizedEmail,
        },
      });
    }

    let isNewContact = false;
    if (!contact) {
      isNewContact = true;
      contact = await prisma.contact.create({
        data: {
          organizationId: form.organizationId,
          firstName,
          lastName,
          phone: normalizedPhone,
          whatsappId: normalizedPhone,
          email: normalizedEmail,
          source: 'WEBSITE',
          ownerId: form.assignedAgentId || null,
          assigneeId: form.assignedAgentId || null,
          notes: `Lead capturado en landing web: "${form.title}"`,
          customFields: JSON.stringify(answers),
        },
      });
    } else {
      // Actualizar datos si estaban vacíos y fusionar customFields
      let existingCustom = {};
      try {
        existingCustom = contact.customFields ? JSON.parse(contact.customFields) : {};
      } catch {}

      const updatedCustom = {
        ...existingCustom,
        ...answers,
        _lastFormSubmission: {
          formSlug: form.slug,
          submittedAt: new Date().toISOString(),
        },
      };

      contact = await prisma.contact.update({
        where: { id: contact.id },
        data: {
          phone: contact.phone || normalizedPhone,
          whatsappId: contact.whatsappId || normalizedPhone,
          email: contact.email || normalizedEmail,
          customFields: JSON.stringify(updatedCustom),
          assigneeId: contact.assigneeId || form.assignedAgentId || null,
        },
      });
    }

    // 3. Asignar etiqueta autoAssignTag si está definida
    if (form.autoAssignTag && form.autoAssignTag.trim()) {
      const tagName = form.autoAssignTag.trim();
      let tag = await prisma.tag.findUnique({ where: { name: tagName } });
      if (!tag) {
        tag = await prisma.tag.create({
          data: {
            name: tagName,
            color: form.accentColor || '#0284c7',
          },
        });
      }

      await prisma.contact.update({
        where: { id: contact.id },
        data: {
          tags: {
            connect: { id: tag.id },
          },
        },
      });
    }

    // 4. Inyectar o mover en el Pipeline (Deal / PipelineEntry)
    let stageId = form.targetStageId;
    let pipelineId = form.targetStage?.pipelineId;
    let stageMeta = form.targetStage || null;

    if (!stageId || !pipelineId) {
      // Buscar el pipeline por defecto de la organización
      const defaultPipeline = await prisma.pipeline.findFirst({
        where: { organizationId: form.organizationId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
        include: {
          stages: { orderBy: { order: 'asc' }, take: 1 },
        },
      });

      if (defaultPipeline && defaultPipeline.stages.length > 0) {
        pipelineId = defaultPipeline.id;
        stageId = defaultPipeline.stages[0].id;
        stageMeta = defaultPipeline.stages[0];
      }
    }

    let movedEntry = null;
    if (stageId && pipelineId) {
      const existingEntry = await prisma.pipelineEntry.findUnique({
        where: {
          pipelineId_contactId: {
            pipelineId,
            contactId: contact.id,
          },
        },
      });

      if (existingEntry) {
        movedEntry = await prisma.pipelineEntry.update({
          where: { id: existingEntry.id },
          data: {
            stageId,
            movedAt: new Date(),
            notes: `Formulario web re-enviado: ${form.title}`,
          },
        });
      } else {
        movedEntry = await prisma.pipelineEntry.create({
          data: {
            pipelineId,
            stageId,
            contactId: contact.id,
            notes: `Lead capturado vía formulario: ${form.title}`,
          },
        });
      }
    }

    // 5. Registrar envío en FormSubmission e incrementar submissionsCount
    const ipAddress =
      req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress || null;
    const userAgent = req.headers['user-agent'] || null;

    await Promise.all([
      prisma.leadForm.update({
        where: { id: form.id },
        data: { submissionsCount: { increment: 1 } },
      }),
      prisma.formSubmission.create({
        data: {
          formId: form.id,
          contactId: contact.id,
          payload: answers,
          ipAddress,
          userAgent,
        },
      }),
    ]);

    // Registrar en AuditLog
    logAuditAction({
      organizationId: form.organizationId,
      contactId: contact.id,
      action: 'FORM_SUBMITTED',
      metadata: {
        formId: form.id,
        formTitle: form.title,
        slug: form.slug,
        contactName: `${contact.firstName} ${contact.lastName || ''}`.trim(),
        phone: normalizedPhone,
      },
    });

    // Disparar Webhooks salientes hacia n8n si están configurados
    if (isNewContact) {
      dispatchOutgoingWebhook(form.organizationId, 'LEAD_CREATED', {
        source: 'WEB_FORM',
        formId: form.id,
        formSlug: form.slug,
        formTitle: form.title,
        contact,
        answers,
      });
    }
    if (movedEntry && stageMeta) {
      const stageEventData = {
        source: 'WEB_FORM',
        pipelineId,
        entryId: movedEntry.id,
        stageId,
        toStage: stageMeta.name,
        contact,
      };
      dispatchOutgoingWebhook(form.organizationId, 'STAGE_CHANGED', stageEventData);
      if (stageMeta.isWon) {
        dispatchOutgoingWebhook(form.organizationId, 'DEAL_WON', stageEventData);
      }
    }

    // Construir enlace de WhatsApp si existe
    let finalWhatsAppUrl = form.whatsappRedirectUrl || null;
    if (finalWhatsAppUrl && normalizedPhone) {
      finalWhatsAppUrl = finalWhatsAppUrl
        .replace('{name}', encodeURIComponent(contact.firstName))
        .replace('{nombre}', encodeURIComponent(contact.firstName));
    }

    res.status(201).json({
      success: true,
      message: form.successMessage || '¡Gracias por registrarte! Nos pondremos en contacto contigo pronto.',
      whatsappRedirectUrl: finalWhatsAppUrl,
      contactId: contact.id,
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// B. RUTAS PRIVADAS (ADMIN / FORM BUILDER)
// ==========================================

privateFormsRouter.use(authMiddleware);

/**
 * GET /api/forms
 * Lista todos los formularios de la organización con tasa de conversión
 */
privateFormsRouter.get('/', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;

    const forms = await prisma.leadForm.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      include: {
        targetStage: {
          select: { id: true, name: true, pipeline: { select: { id: true, name: true } } },
        },
        assignedAgent: {
          select: { id: true, name: true, email: true },
        },
        _count: {
          select: { submissions: true },
        },
      },
    });

    const enriched = forms.map((f) => {
      const conversionRate =
        f.viewsCount > 0 ? parseFloat(((f.submissionsCount / f.viewsCount) * 100).toFixed(1)) : 0;

      return {
        ...f,
        conversionRate,
      };
    });

    res.json(enriched);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/forms
 * Crear un nuevo formulario de captura de leads
 */
privateFormsRouter.post('/', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    const validated = formPayloadSchema.parse(req.body);
    const slug = cleanSlug(validated.slug);

    if (!slug) {
      return res.status(400).json({ error: 'El slug no es válido' });
    }

    // Verificar unicidad del slug
    const existing = await prisma.leadForm.findUnique({
      where: { slug },
    });

    if (existing) {
      return res.status(409).json({
        error: `El enlace o slug "${slug}" ya está en uso. Por favor elige otro diferente.`,
      });
    }

    const created = await prisma.leadForm.create({
      data: {
        organizationId: orgId,
        slug,
        title: validated.title,
        description: validated.description || null,
        bannerUrl: validated.bannerUrl || null,
        accentColor: validated.accentColor || '#0284c7',
        fields: validated.fields,
        targetStageId: validated.targetStageId || null,
        autoAssignTag: validated.autoAssignTag?.trim() || null,
        assignedAgentId: validated.assignedAgentId || null,
        successMessage: validated.successMessage,
        whatsappRedirectUrl: validated.whatsappRedirectUrl?.trim() || null,
        isActive: validated.isActive !== undefined ? validated.isActive : true,
      },
      include: {
        targetStage: { select: { id: true, name: true } },
        assignedAgent: { select: { id: true, name: true } },
      },
    });

    res.status(201).json(created);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Datos de formulario inválidos', details: err.errors });
    }
    next(err);
  }
});

/**
 * PUT /api/forms/:id
 * Editar configuración y campos de un formulario existente
 */
privateFormsRouter.put('/:id', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    const validated = formPayloadSchema.parse(req.body);
    const slug = cleanSlug(validated.slug);

    const existing = await prisma.leadForm.findUnique({
      where: { id: req.params.id },
    });

    if (!existing || existing.organizationId !== orgId) {
      return res.status(404).json({ error: 'Formulario no encontrado' });
    }

    // Si cambia el slug, validar unicidad
    if (slug !== existing.slug) {
      const slugConflict = await prisma.leadForm.findUnique({
        where: { slug },
      });
      if (slugConflict) {
        return res.status(409).json({
          error: `El enlace o slug "${slug}" ya está en uso por otro formulario.`,
        });
      }
    }

    const updated = await prisma.leadForm.update({
      where: { id: req.params.id },
      data: {
        slug,
        title: validated.title,
        description: validated.description || null,
        bannerUrl: validated.bannerUrl || null,
        accentColor: validated.accentColor || '#0284c7',
        fields: validated.fields,
        targetStageId: validated.targetStageId || null,
        autoAssignTag: validated.autoAssignTag?.trim() || null,
        assignedAgentId: validated.assignedAgentId || null,
        successMessage: validated.successMessage,
        whatsappRedirectUrl: validated.whatsappRedirectUrl?.trim() || null,
        isActive: validated.isActive !== undefined ? validated.isActive : true,
      },
      include: {
        targetStage: { select: { id: true, name: true } },
        assignedAgent: { select: { id: true, name: true } },
      },
    });

    res.json(updated);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Datos de formulario inválidos', details: err.errors });
    }
    next(err);
  }
});

/**
 * DELETE /api/forms/:id
 * Eliminar formulario y sus respuestas asociadas
 */
privateFormsRouter.delete('/:id', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;

    const existing = await prisma.leadForm.findUnique({
      where: { id: req.params.id },
    });

    if (!existing || existing.organizationId !== orgId) {
      return res.status(404).json({ error: 'Formulario no encontrado' });
    }

    await prisma.leadForm.delete({
      where: { id: req.params.id },
    });

    res.json({ success: true, message: 'Formulario eliminado exitosamente' });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/forms/:id/submissions
 * Ver listado de respuestas y leads capturados por el formulario
 */
privateFormsRouter.get('/:id/submissions', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const form = await prisma.leadForm.findUnique({
      where: { id: req.params.id },
    });

    if (!form || form.organizationId !== orgId) {
      return res.status(404).json({ error: 'Formulario no encontrado' });
    }

    const [submissions, total] = await Promise.all([
      prisma.formSubmission.findMany({
        where: { formId: form.id },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          contact: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              email: true,
              avatarUrl: true,
            },
          },
        },
      }),
      prisma.formSubmission.count({ where: { formId: form.id } }),
    ]);

    res.json({
      form: { id: form.id, title: form.title, slug: form.slug, fields: form.fields },
      submissions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    next(err);
  }
});

export { publicFormsRouter, privateFormsRouter };
