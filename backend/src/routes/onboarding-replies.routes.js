import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireRole } from '../middleware/auth.middleware.js';

export const onboardingRouter = Router();
export const quickRepliesRouter = Router();

const VERTICAL_PIPELINES = {
  ECOMMERCE: {
    name: 'Embudo E-Commerce / Retail',
    stages: [
      { name: 'Nuevo Lead', color: '#3B82F6', probability: 15 },
      { name: 'Cotizado', color: '#8B5CF6', probability: 40 },
      { name: 'Link de Pago / Cashea', color: '#F59E0B', probability: 75 },
      { name: 'Pagado', color: '#10B981', probability: 100, isClosed: true, isWon: true },
      { name: 'Enviado', color: '#06B6D4', probability: 100, isClosed: true, isWon: true },
    ],
  },
  RESTAURANT: {
    name: 'Embudo Restaurante / Delivery',
    stages: [
      { name: 'Nuevo Pedido', color: '#3B82F6', probability: 20 },
      { name: 'Confirmado', color: '#8B5CF6', probability: 50 },
      { name: 'En Cocina', color: '#F59E0B', probability: 75 },
      { name: 'En Camino', color: '#0EA5E9', probability: 90 },
      { name: 'Entregado', color: '#10B981', probability: 100, isClosed: true, isWon: true },
    ],
  },
  EDUCATION: {
    name: 'Embudo Admisiones / Academia',
    stages: [
      { name: 'Interesado', color: '#3B82F6', probability: 20 },
      { name: 'Documentos', color: '#8B5CF6', probability: 50 },
      { name: 'Aranceles', color: '#F59E0B', probability: 80 },
      { name: 'Inscrito', color: '#10B981', probability: 100, isClosed: true, isWon: true },
    ],
  },
  SERVICES: {
    name: 'Embudo Servicios Corporativos',
    stages: [
      { name: 'Nuevo Prospecto', color: '#3B82F6', probability: 15 },
      { name: 'Diagnóstico', color: '#8B5CF6', probability: 35 },
      { name: 'Propuesta Enviada', color: '#F59E0B', probability: 65 },
      { name: 'Negociación', color: '#EC4899', probability: 85 },
      { name: 'Cerrado Ganado', color: '#10B981', probability: 100, isClosed: true, isWon: true },
    ],
  },
};

const DEFAULT_QUICK_REPLIES = [
  {
    shortcut: 'pagomovil',
    title: 'Datos Pago Móvil BDV',
    category: 'PAGOS',
    content:
      'Hola {{contact.name}}, puedes realizar tu Pago Móvil a:\n🏦 Banco de Venezuela (0102)\n📱 0414-0000000\n🆔 J-00000000-0\nEnvíanos el comprobante por aquí para validar tu pago.',
  },
  {
    shortcut: 'cashea',
    title: 'Financiamiento Cashea',
    category: 'PAGOS',
    content:
      '¡Hola {{contact.name}}! Aceptamos Cashea en cuotas sin interés. Indícanos tu nivel para enviarte el enlace de pago.',
  },
  {
    shortcut: 'saludo',
    title: 'Saludo Corporativo',
    category: 'VENTAS',
    content:
      '¡Hola {{contact.name}}! Bienvenido(a), soy tu asesor comercial. ¿En qué podemos ayudarte hoy?',
  },
];

const completeOnboardingSchema = z.object({
  skip: z.boolean().optional(),
  brandName: z.string().max(100).optional().nullable(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  logoUrl: z.string().optional().nullable(),
  businessVertical: z.enum(['ECOMMERCE', 'RESTAURANT', 'EDUCATION', 'SERVICES']).optional(),
});

// POST /api/organization/complete-onboarding
onboardingRouter.post('/complete-onboarding', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    if (!orgId) {
      return res.status(400).json({ error: 'Usuario sin organización asignada' });
    }

    const data = completeOnboardingSchema.parse(req.body || {});
    const vertical = data.businessVertical || 'ECOMMERCE';

    if (data.skip) {
      const updated = await prisma.organization.update({
        where: { id: orgId },
        data: { onboardingCompleted: true },
        select: {
          id: true,
          name: true,
          brandName: true,
          logoUrl: true,
          primaryColor: true,
          onboardingCompleted: true,
          businessVertical: true,
        },
      });
      return res.json({ organization: updated, skipped: true });
    }

    const updatedOrg = await prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(data.brandName?.trim() ? { brandName: data.brandName.trim(), name: data.brandName.trim() } : {}),
        ...(data.primaryColor ? { primaryColor: data.primaryColor } : {}),
        ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl || null } : {}),
        businessVertical: vertical,
        onboardingCompleted: true,
      },
      select: {
        id: true,
        name: true,
        brandName: true,
        logoUrl: true,
        faviconUrl: true,
        primaryColor: true,
        secondaryColor: true,
        accentColor: true,
        onboardingCompleted: true,
        businessVertical: true,
      },
    });

    // Crear Pipeline adaptado al rubro si aún no existe o reemplazar el vacío por defecto
    const template = VERTICAL_PIPELINES[vertical] || VERTICAL_PIPELINES.ECOMMERCE;
    const existingPipeline = await prisma.pipeline.findFirst({
      where: { organizationId: orgId },
      include: { _count: { select: { entries: true } } },
    });

    let createdPipeline = null;
    if (!existingPipeline || existingPipeline._count.entries === 0) {
      if (existingPipeline) {
        await prisma.pipeline.updateMany({
          where: { organizationId: orgId },
          data: { isDefault: false },
        });
      }
      createdPipeline = await prisma.pipeline.create({
        data: {
          name: template.name,
          description: `Embudo configurado automáticamente para ${vertical}`,
          isDefault: true,
          ownerId: req.user.id,
          organizationId: orgId,
          stages: {
            create: template.stages.map((st, idx) => ({
              name: st.name,
              order: idx + 1,
              color: st.color,
              probability: st.probability,
              isClosed: Boolean(st.isClosed),
              isWon: Boolean(st.isWon),
            })),
          },
        },
        include: { stages: { orderBy: { order: 'asc' } } },
      });
    }

    // Activar Trial gratuito de 7 días si aún no tiene suscripción
    const existingSub = await prisma.subscription.findUnique({
      where: { organizationId: orgId },
    });
    let subscription = existingSub;
    if (!existingSub) {
      const trialEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      subscription = await prisma.subscription.create({
        data: {
          organizationId: orgId,
          planTier: 'PRO',
          status: 'TRIAL',
          currentPeriodEnd: trialEnd,
          trialEndsAt: trialEnd,
          autoRenew: false,
          price: 0,
          currency: 'USD',
        },
      });
    }

    // Crear 3 respuestas rápidas iniciales de ejemplo
    for (const qr of DEFAULT_QUICK_REPLIES) {
      await prisma.quickReply.upsert({
        where: {
          organizationId_shortcut: {
            organizationId: orgId,
            shortcut: qr.shortcut,
          },
        },
        update: {},
        create: {
          organizationId: orgId,
          shortcut: qr.shortcut,
          title: qr.title,
          content: qr.content,
          category: qr.category,
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        organizationId: orgId,
        userId: req.user.id,
        action: 'ONBOARDING_COMPLETED',
        entity: 'Organization',
        entityId: orgId,
        details: { businessVertical: vertical },
      },
    }).catch(() => {});

    res.json({
      organization: updatedOrg,
      pipeline: createdPipeline,
      subscription,
    });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Datos de onboarding inválidos' });
    }
    next(err);
  }
});

// ========================
// CRUD Respuestas Rápidas (/)
// ========================
const normalizeShortcut = (raw) =>
  String(raw || '')
    .trim()
    .replace(/^\/+/, '')
    .toLowerCase()
    .replace(/\s+/g, '');

const quickReplySchema = z.object({
  shortcut: z.string().min(2).max(40),
  title: z.string().min(2).max(100),
  content: z.string().min(1).max(3000),
  category: z.enum(['PAGOS', 'VENTAS', 'SOPORTE']).optional(),
});

// GET /api/quick-replies
quickRepliesRouter.get('/', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    if (!orgId) return res.json({ data: [] });

    const { search, category } = req.query;
    const where = { organizationId: orgId };
    if (category && category !== 'ALL') {
      where.category = String(category);
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { shortcut: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { content: { contains: q, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.quickReply.findMany({
      where,
      orderBy: [{ category: 'asc' }, { shortcut: 'asc' }],
    });

    res.json({ data: items });
  } catch (err) {
    next(err);
  }
});

// POST /api/quick-replies
quickRepliesRouter.post('/', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    if (!orgId) return res.status(400).json({ error: 'Organización requerida' });

    const data = quickReplySchema.parse(req.body);
    const shortcut = normalizeShortcut(data.shortcut);
    if (!shortcut || !/^[a-z0-9_-]+$/i.test(shortcut)) {
      return res.status(400).json({ error: 'El atajo solo puede contener letras, números, guiones o guion bajo (sin espacios)' });
    }

    const exists = await prisma.quickReply.findUnique({
      where: { organizationId_shortcut: { organizationId: orgId, shortcut } },
    });
    if (exists) {
      return res.status(409).json({ error: `Ya existe un atajo /${shortcut}` });
    }

    const created = await prisma.quickReply.create({
      data: {
        organizationId: orgId,
        shortcut,
        title: data.title.trim(),
        content: data.content,
        category: data.category || 'VENTAS',
      },
    });

    res.status(201).json(created);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Datos inválidos' });
    }
    next(err);
  }
});

// PUT /api/quick-replies/:id
quickRepliesRouter.put('/:id', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    const { id } = req.params;
    const existing = await prisma.quickReply.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Respuesta rápida no encontrada' });
    }

    const data = quickReplySchema.partial().parse(req.body);
    const nextShortcut = data.shortcut !== undefined ? normalizeShortcut(data.shortcut) : existing.shortcut;
    if (!nextShortcut || !/^[a-z0-9_-]+$/i.test(nextShortcut)) {
      return res.status(400).json({ error: 'Atajo inválido (sin espacios)' });
    }

    const updated = await prisma.quickReply.update({
      where: { id },
      data: {
        shortcut: nextShortcut,
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.content !== undefined ? { content: data.content } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
      },
    });

    res.json(updated);
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Ese comando /atajo ya existe en tu organización' });
    }
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Datos inválidos' });
    }
    next(err);
  }
});

// DELETE /api/quick-replies/:id
quickRepliesRouter.delete('/:id', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    const { id } = req.params;
    const existing = await prisma.quickReply.findFirst({
      where: { id, organizationId: orgId },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Respuesta rápida no encontrada' });
    }

    await prisma.quickReply.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
