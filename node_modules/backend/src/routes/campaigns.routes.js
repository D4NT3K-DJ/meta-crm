import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import {
  createTemplateOnMeta,
  syncTemplatesFromMeta,
  deleteTemplateOnMeta,
} from '../lib/meta-templates.service.js';
import { launchBroadcastCampaign } from '../lib/broadcast-worker.js';

const router = Router();
router.use(authMiddleware);

// --- SCHEMAS DE VALIDACIÓN ---

const createTemplateSchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio'),
  language: z.string().default('es'),
  category: z.enum(['MARKETING', 'UTILITY', 'AUTHENTICATION']).default('MARKETING'),
  headerType: z.enum(['NONE', 'TEXT', 'IMAGE', 'DOCUMENT', 'VIDEO']).default('NONE'),
  headerText: z.string().optional().nullable(),
  bodyText: z.string().min(1, 'El cuerpo del mensaje es obligatorio'),
  footerText: z.string().optional().nullable(),
  buttons: z
    .array(
      z.object({
        type: z.enum(['QUICK_REPLY', 'URL', 'PHONE_NUMBER']),
        text: z.string().min(1),
        url: z.string().optional(),
        phoneNumber: z.string().optional(),
      })
    )
    .optional()
    .nullable(),
});

const previewAudienceSchema = z.object({
  targetTagIds: z.array(z.string()).optional(),
  source: z.enum(['ALL', 'TAGS', 'CSV']).default('ALL'),
  csvPhones: z.array(z.string()).optional(),
});

const createCampaignSchema = z.object({
  name: z.string().min(1, 'El nombre de la campaña es obligatorio'),
  templateId: z.string().min(1, 'Debe seleccionar una plantilla oficial'),
  targetTagIds: z.array(z.string()).optional(),
  customContactIds: z.array(z.string()).optional(),
  scheduledAt: z.string().optional().nullable(),
  autoLaunch: z.boolean().optional().default(false),
});

// ==========================================
// 1. RUTAS DE GESTIÓN DE PLANTILLAS OFICIALES
// ==========================================

/**
 * Listar todas las plantillas registradas para la organización
 */
router.get('/templates', async (req, res, next) => {
  try {
    const templates = await prisma.whatsappTemplate.findMany({
      where: { organizationId: req.user.organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: {
          select: { campaigns: true },
        },
      },
    });

    res.json(templates);
  } catch (err) {
    next(err);
  }
});

/**
 * Crear y enviar a aprobación una nueva plantilla oficial a Meta Graph API
 */
router.post('/templates', async (req, res, next) => {
  try {
    const validated = createTemplateSchema.parse(req.body);

    const savedTemplate = await createTemplateOnMeta({
      organizationId: req.user.organizationId,
      templateData: validated,
    });

    res.status(201).json(savedTemplate);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Datos de plantilla inválidos', details: err.errors });
    }
    next(err);
  }
});

/**
 * Sincronizar estados de plantillas con Meta Graph API (APPROVED / REJECTED / PENDING)
 */
router.post('/templates/sync', async (req, res, next) => {
  try {
    const result = await syncTemplatesFromMeta(req.user.organizationId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * Eliminar plantilla en Meta y en la base de datos local
 */
router.delete('/templates/:id', async (req, res, next) => {
  try {
    await deleteTemplateOnMeta(req.user.organizationId, req.params.id);
    res.json({ success: true, message: 'Plantilla eliminada exitosamente' });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. RUTAS DE CAMPAÑAS MASIVAS (BROADCASTS)
// ==========================================

/**
 * Listar campañas de difusión con métricas de entrega
 */
router.get('/', async (req, res, next) => {
  try {
    const campaigns = await prisma.broadcastCampaign.findMany({
      where: { organizationId: req.user.organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        template: {
          select: {
            id: true,
            name: true,
            category: true,
            language: true,
            status: true,
          },
        },
      },
    });

    res.json(campaigns);
  } catch (err) {
    next(err);
  }
});

/**
 * Previsualizar tamaño y muestra de audiencia antes de crear la campaña
 */
router.post('/preview-audience', async (req, res, next) => {
  try {
    const { targetTagIds, source } = previewAudienceSchema.parse(req.body);

    const whereClause = {
      organizationId: req.user.organizationId,
      OR: [
        { phone: { not: null } },
        { whatsappId: { not: null } },
      ],
    };

    if (source === 'TAGS' && targetTagIds && targetTagIds.length > 0) {
      whereClause.tags = {
        some: {
          id: { in: targetTagIds },
        },
      };
    }

    const [totalCount, sampleContacts] = await Promise.all([
      prisma.contact.count({ where: whereClause }),
      prisma.contact.findMany({
        where: whereClause,
        take: 8,
        select: {
          id: true,
          firstName: true,
          lastName: true,
          phone: true,
          whatsappId: true,
          company: true,
        },
      }),
    ]);

    res.json({
      totalCount,
      sample: sampleContacts,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Obtener detalle de una campaña específica y sus destinatarios
 */
router.get('/:id', async (req, res, next) => {
  try {
    const campaign = await prisma.broadcastCampaign.findUnique({
      where: { id: req.params.id },
      include: {
        template: true,
        recipients: {
          take: 100,
          orderBy: { createdAt: 'desc' },
          include: {
            contact: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                whatsappId: true,
                company: true,
              },
            },
          },
        },
      },
    });

    if (!campaign || campaign.organizationId !== req.user.organizationId) {
      return res.status(404).json({ error: 'Campaña no encontrada' });
    }

    res.json(campaign);
  } catch (err) {
    next(err);
  }
});

/**
 * Crear una nueva campaña masiva y asignar sus destinatarios
 */
router.post('/', async (req, res, next) => {
  try {
    const data = createCampaignSchema.parse(req.body);

    // 1. Validar que la plantilla pertenezca a la organización
    const template = await prisma.whatsappTemplate.findUnique({
      where: { id: data.templateId },
    });

    if (!template || template.organizationId !== req.user.organizationId) {
      return res.status(400).json({ error: 'La plantilla seleccionada no es válida para su organización' });
    }

    // 2. Determinar audiencia de contactos con teléfono válido
    const contactWhere = {
      organizationId: req.user.organizationId,
      OR: [
        { phone: { not: null } },
        { whatsappId: { not: null } },
      ],
    };

    if (data.customContactIds && data.customContactIds.length > 0) {
      contactWhere.id = { in: data.customContactIds };
    } else if (data.targetTagIds && data.targetTagIds.length > 0) {
      contactWhere.tags = {
        some: {
          id: { in: data.targetTagIds },
        },
      };
    }

    const targetContacts = await prisma.contact.findMany({
      where: contactWhere,
      select: { id: true, phone: true, whatsappId: true },
    });

    if (targetContacts.length === 0) {
      return res.status(400).json({
        error: 'No se encontraron contactos con número de teléfono en el segmento seleccionado.',
      });
    }

    // 3. Crear registro de campaña
    const campaign = await prisma.broadcastCampaign.create({
      data: {
        organizationId: req.user.organizationId,
        templateId: template.id,
        name: data.name,
        targetTagIds: data.targetTagIds || [],
        scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
        status: data.autoLaunch ? 'QUEUED' : 'DRAFT',
        totalRecipients: targetContacts.length,
      },
    });

    // 4. Crear destinatarios en lote
    const recipientsData = targetContacts.map((contact) => ({
      campaignId: campaign.id,
      contactId: contact.id,
      status: 'PENDING',
    }));

    await prisma.campaignRecipient.createMany({
      data: recipientsData,
    });

    // 5. Si autoLaunch está activado, despachar inmediatamente en segundo plano
    if (data.autoLaunch) {
      setImmediate(() => {
        launchBroadcastCampaign(campaign.id).catch((err) =>
          console.error('[Campaigns] Error ejecutando autoLaunch:', err)
        );
      });
    }

    const created = await prisma.broadcastCampaign.findUnique({
      where: { id: campaign.id },
      include: { template: true },
    });

    res.status(201).json(created);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Datos de campaña inválidos', details: err.errors });
    }
    next(err);
  }
});

/**
 * Disparar el envío de una campaña existente
 */
router.post('/:id/launch', async (req, res, next) => {
  try {
    const campaign = await prisma.broadcastCampaign.findUnique({
      where: { id: req.params.id },
    });

    if (!campaign || campaign.organizationId !== req.user.organizationId) {
      return res.status(404).json({ error: 'Campaña no encontrada' });
    }

    if (campaign.status === 'SENDING') {
      return res.status(400).json({ error: 'La campaña ya se encuentra en proceso de envío' });
    }

    if (campaign.status === 'COMPLETED') {
      return res.status(400).json({ error: 'Esta campaña ya ha finalizado su envío' });
    }

    await prisma.broadcastCampaign.update({
      where: { id: campaign.id },
      data: { status: 'QUEUED' },
    });

    // Lanzar worker asíncrono
    setImmediate(() => {
      launchBroadcastCampaign(campaign.id).catch((err) =>
        console.error('[Campaigns] Error lanzando worker:', err)
      );
    });

    res.json({
      success: true,
      message: 'Campaña colocada en cola de envío exitosamente',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Eliminar una campaña
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const campaign = await prisma.broadcastCampaign.findUnique({
      where: { id: req.params.id },
    });

    if (!campaign || campaign.organizationId !== req.user.organizationId) {
      return res.status(404).json({ error: 'Campaña no encontrada' });
    }

    await prisma.broadcastCampaign.delete({
      where: { id: req.params.id },
    });

    res.json({ success: true, message: 'Campaña eliminada' });
  } catch (err) {
    next(err);
  }
});

export default router;
