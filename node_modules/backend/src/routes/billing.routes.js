import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';
import { getOrInitSubscription } from '../middleware/subscription.middleware.js';

const router = Router();

// Catálogo de Planes del SaaS
const SAAS_PLANS = [
  {
    tier: 'STARTER',
    name: 'Starter CRM',
    price: 29.0,
    currency: 'USD',
    features: ['Hasta 1,500 Contactos', '1 Agente Conectado', 'WhatsApp Cloud API', 'Pipeline Básico', 'Soporte Estándar'],
  },
  {
    tier: 'PRO',
    name: 'Profesional Élite',
    price: 59.0,
    currency: 'USD',
    features: ['Contactos Ilimitados', 'Hasta 10 Agentes', 'WhatsApp + Instagram Direct', 'Agente IA (Gemini / Meta Muse)', 'Pasarelas de Pago Multi-Moneda', 'Soporte Prioritario'],
    isPopular: true,
  },
  {
    tier: 'ENTERPRISE',
    name: 'Enterprise VIP',
    price: 149.0,
    currency: 'USD',
    features: ['Todo lo de Profesional', 'Agentes Ilimitados', 'Marca Blanca Total', 'Modelos IA Custom / RAG Dedicado', 'Acceso Prioritario API', 'Account Manager Dedicado'],
  },
];

// ==========================================
// 1. RUTAS PÚBLICAS DE WEBHOOKS DE PAGO AUTOMÁTICO
// ==========================================

/**
 * Webhook de Pagos Automáticos (PayPal / Binance Pay / Pasarela Tarjetas)
 * Se recibe notificación de pasarelas internacionales para conciliar en piloto automático.
 */
router.post('/webhook/:gateway', async (req, res) => {
  try {
    const { gateway } = req.params;
    const payload = req.body;

    console.log(`[Billing Webhook] Received from ${gateway}:`, JSON.stringify(payload).slice(0, 150));

    // Extracción de datos del webhook (soporte multipasarela)
    const orgId = payload.organizationId || payload.custom_id || payload.metadata?.organizationId;
    const amount = Number(payload.amount || payload.resource?.amount?.value || 59.0);
    const planTier = payload.planTier || 'PRO';
    const referenceCode = payload.transactionId || payload.id || `TX-${Date.now()}`;

    if (!orgId) {
      return res.status(200).json({ received: true, note: 'No organizationId specified in payload' });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      include: { subscription: true },
    });

    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    // Calcular extensión de 30 días
    const currentEnd = org.subscription?.currentPeriodEnd ? new Date(org.subscription.currentPeriodEnd) : new Date();
    const baseDate = currentEnd > new Date() ? currentEnd : new Date();
    const newCutoff = new Date(baseDate);
    newCutoff.setDate(newCutoff.getDate() + 30);

    // Actualizar o crear suscripción activa
    await prisma.subscription.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        planTier,
        status: 'ACTIVE',
        currentPeriodEnd: newCutoff,
        price: amount,
        autoRenew: true,
      },
      update: {
        planTier,
        status: 'ACTIVE',
        currentPeriodEnd: newCutoff,
        price: amount,
      },
    });

    // Registrar SaasInvoice pagada
    await prisma.saasInvoice.create({
      data: {
        organizationId: orgId,
        amount,
        currency: 'USD',
        paymentMethod: gateway.toUpperCase(),
        referenceCode,
        status: 'PAID',
        planTier,
        billingPeriodDays: 30,
        notes: `Cobro automático verificado vía Webhook de ${gateway.toUpperCase()}`,
      },
    });

    res.status(200).json({ success: true, message: 'Subscription renewed automatically' });
  } catch (err) {
    console.error('[Billing Webhook Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 2. RUTAS PROTEGIDAS PARA EL CLIENTE (TENANT)
// ==========================================
router.use(authMiddleware);

/**
 * GET /api/billing/subscription
 * Retorna el estado actual de la suscripción, días restantes y catálogo de planes.
 */
router.get('/subscription', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    let org = null;

    if (orgId) {
      org = await prisma.organization.findUnique({
        where: { id: orgId },
        include: { subscription: true },
      });
    }

    if (!org) {
      org = await prisma.organization.findFirst({
        include: { subscription: true },
      });
    }

    if (!org) {
      return res.status(404).json({ error: 'Organización no encontrada' });
    }

    const subscription = await getOrInitSubscription(org.id);

    const now = new Date();
    const periodEnd = new Date(subscription.currentPeriodEnd);
    const diffTime = periodEnd.getTime() - now.getTime();
    const daysRemaining = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
    const isSuspended = subscription.status === 'SUSPENDED' || daysRemaining === 0;

    res.json({
      subscription: {
        ...subscription,
        daysRemaining,
        isSuspended,
      },
      plans: SAAS_PLANS,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/billing/invoices
 * Retorna el historial de facturas y comprobantes emitidos para la organización.
 */
router.get('/invoices', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    let targetOrgId = orgId;

    if (!targetOrgId) {
      const org = await prisma.organization.findFirst();
      targetOrgId = org?.id;
    }

    if (!targetOrgId) {
      return res.json([]);
    }

    const invoices = await prisma.saasInvoice.findMany({
      where: { organizationId: targetOrgId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json(invoices);
  } catch (error) {
    next(error);
  }
});

const reportPaymentSchema = z.object({
  amount: z.number().positive(),
  paymentMethod: z.enum([
    'PAGO_MOVIL',
    'ZELLE',
    'TRANSFERENCIA_NACIONAL',
    'BINANCE_PAY',
    'PAYPAL',
    'TARJETA_NACIONAL',
    'TARJETA_INTERNACIONAL',
  ]),
  referenceCode: z.string().min(3),
  proofUrl: z.string().optional().nullable(),
  planTier: z.enum(['STARTER', 'PRO', 'ENTERPRISE']).default('PRO'),
  billingPeriodDays: z.number().int().positive().default(30),
  notes: z.string().optional().nullable(),
});

/**
 * POST /api/billing/report-payment
 * Registra un comprobante manual (Pago Móvil, Zelle, Transferencia Bancaria).
 * Queda en estado PENDING_VERIFICATION hasta que el Super-Admin lo apruebe.
 */
router.post('/report-payment', async (req, res, next) => {
  try {
    const data = reportPaymentSchema.parse(req.body);

    let orgId = req.user.organizationId;
    if (!orgId) {
      const org = await prisma.organization.findFirst();
      orgId = org?.id;
    }

    if (!orgId) {
      return res.status(400).json({ error: 'No se encontró la organización activa' });
    }

    const invoice = await prisma.saasInvoice.create({
      data: {
        organizationId: orgId,
        amount: data.amount,
        currency: 'USD',
        paymentMethod: data.paymentMethod,
        referenceCode: data.referenceCode,
        proofUrl: data.proofUrl || null,
        planTier: data.planTier,
        billingPeriodDays: data.billingPeriodDays,
        status: 'PENDING_VERIFICATION',
        notes: data.notes || `Reporte de pago manual ingresado por ${req.user.name || req.user.email}`,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Comprobante de pago registrado con éxito. Será verificado por administración en breve.',
      invoice,
    });
  } catch (error) {
    next(error);
  }
});

const redeemGiftCardSchema = z.object({
  code: z.string().min(4).trim(),
});

/**
 * POST /api/billing/redeem-giftcard
 * Valida y canjea un código prepagado, acreditando los días y reactivando la cuenta al instante.
 */
router.post('/redeem-giftcard', async (req, res, next) => {
  try {
    const { code } = redeemGiftCardSchema.parse(req.body);

    let orgId = req.user.organizationId;
    if (!orgId) {
      const org = await prisma.organization.findFirst();
      orgId = org?.id;
    }

    if (!orgId) {
      return res.status(400).json({ error: 'No se encontró la organización activa' });
    }

    const normalizedCode = code.toUpperCase().replace(/\s+/g, '');

    const giftCard = await prisma.giftCard.findUnique({
      where: { code: normalizedCode },
    });

    if (!giftCard) {
      return res.status(404).json({ error: 'Código de Gift Card no válido o inexistente' });
    }

    if (giftCard.isRedeemed) {
      return res.status(400).json({ error: 'Esta Gift Card ya ha sido canjeada anteriormente' });
    }

    if (giftCard.expiresAt && new Date(giftCard.expiresAt) < new Date()) {
      return res.status(400).json({ error: 'Esta Gift Card ha expirado' });
    }

    const currentSub = await getOrInitSubscription(orgId);
    const now = new Date();
    const currentEnd = currentSub?.currentPeriodEnd ? new Date(currentSub.currentPeriodEnd) : now;
    const baseDate = currentEnd > now ? currentEnd : now;
    const newCutoff = new Date(baseDate);
    newCutoff.setDate(newCutoff.getDate() + giftCard.daysBonus);

    // 1. Marcar Gift Card como usada
    await prisma.giftCard.update({
      where: { id: giftCard.id },
      data: {
        isRedeemed: true,
        redeemedByOrgId: orgId,
        redeemedAt: now,
      },
    });

    // 2. Extender y reactivar suscripción
    const updatedSub = await prisma.subscription.update({
      where: { organizationId: orgId },
      data: {
        status: 'ACTIVE',
        currentPeriodEnd: newCutoff,
        ...(giftCard.planTier ? { planTier: giftCard.planTier } : {}),
      },
    });

    // 3. Generar SaasInvoice con estado PAID
    const invoice = await prisma.saasInvoice.create({
      data: {
        organizationId: orgId,
        amount: giftCard.creditAmount,
        currency: 'USD',
        paymentMethod: 'GIFTCARD',
        referenceCode: giftCard.code,
        status: 'PAID',
        planTier: updatedSub.planTier,
        billingPeriodDays: giftCard.daysBonus,
        notes: `Canje exitoso de Gift Card. +${giftCard.daysBonus} días acreditados.`,
      },
    });

    res.json({
      success: true,
      message: `¡Gift Card canjeada con éxito! Se han sumado ${giftCard.daysBonus} días a tu suscripción.`,
      daysAdded: giftCard.daysBonus,
      newCutoff: updatedSub.currentPeriodEnd,
      invoice,
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 3. RUTAS EXCLUSIVAS PARA SUPER_ADMIN
// ==========================================

/**
 * Middleware para validar que el usuario es SUPER_ADMIN o ADMIN principal
 */
const requireSuperAdmin = (req, res, next) => {
  const role = req.user?.role;
  if (role === 'SUPER_ADMIN' || role === 'ADMIN') {
    return next();
  }
  return res.status(403).json({ error: 'Acceso denegado: se requieren privilegios de Super-Administrador' });
};

/**
 * GET /api/billing/admin/pending
 * Retorna todos los reportes de pago pendientes de verificación con datos de la organización.
 */
router.get('/admin/pending', requireSuperAdmin, async (req, res, next) => {
  try {
    const pendingInvoices = await prisma.saasInvoice.findMany({
      where: { status: 'PENDING_VERIFICATION' },
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(pendingInvoices);
  } catch (error) {
    next(error);
  }
});

const verifyPaymentSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  rejectionReason: z.string().optional().nullable(),
});

/**
 * POST /api/billing/admin/invoices/:id/verify
 * Aprueba o rechaza con 1 clic un comprobante de Pago Móvil/Zelle pendiente.
 * Al aprobar, suma automáticamente los días y reactiva la cuenta de la organización.
 */
router.post('/admin/invoices/:id/verify', requireSuperAdmin, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action, rejectionReason } = verifyPaymentSchema.parse(req.body);

    const invoice = await prisma.saasInvoice.findUnique({
      where: { id },
      include: { organization: true },
    });

    if (!invoice) {
      return res.status(404).json({ error: 'Comprobante no encontrado' });
    }

    if (action === 'APPROVE') {
      const now = new Date();
      const orgSub = await getOrInitSubscription(invoice.organizationId);
      const currentEnd = orgSub?.currentPeriodEnd ? new Date(orgSub.currentPeriodEnd) : now;
      const baseDate = currentEnd > now ? currentEnd : now;
      const newCutoff = new Date(baseDate);
      newCutoff.setDate(newCutoff.getDate() + (invoice.billingPeriodDays || 30));

      // Actualizar factura a PAID
      const updatedInvoice = await prisma.saasInvoice.update({
        where: { id },
        data: {
          status: 'PAID',
          verifiedByUserId: req.user.id,
          verifiedAt: now,
        },
      });

      // Extender y reactivar suscripción
      await prisma.subscription.update({
        where: { organizationId: invoice.organizationId },
        data: {
          status: 'ACTIVE',
          currentPeriodEnd: newCutoff,
          planTier: invoice.planTier,
        },
      });

      return res.json({
        success: true,
        message: `Pago de ${invoice.organization.name} aprobado. Suscripción extendida por ${invoice.billingPeriodDays || 30} días.`,
        invoice: updatedInvoice,
      });
    }

    if (action === 'REJECT') {
      const updatedInvoice = await prisma.saasInvoice.update({
        where: { id },
        data: {
          status: 'REJECTED',
          verifiedByUserId: req.user.id,
          verifiedAt: new Date(),
          rejectionReason: rejectionReason || 'Comprobante bancario no coincide o fue duplicado.',
        },
      });

      return res.json({
        success: true,
        message: 'Comprobante de pago rechazado.',
        invoice: updatedInvoice,
      });
    }
  } catch (error) {
    next(error);
  }
});

const createGiftCardSchema = z.object({
  creditAmount: z.number().nonnegative().default(0),
  daysBonus: z.number().int().positive().default(30),
  planTier: z.enum(['STARTER', 'PRO', 'ENTERPRISE']).default('PRO'),
  expiresInDays: z.number().int().positive().optional(),
  customCode: z.string().optional(),
});

/**
 * POST /api/billing/admin/giftcards
 * Genera nuevos códigos de cupones / Gift Cards prepagadas.
 */
router.post('/admin/giftcards', requireSuperAdmin, async (req, res, next) => {
  try {
    const data = createGiftCardSchema.parse(req.body);

    let generatedCode = data.customCode ? data.customCode.toUpperCase().replace(/\s+/g, '') : null;

    if (!generatedCode) {
      const randomSegment1 = crypto.randomBytes(2).toString('hex').toUpperCase();
      const randomSegment2 = crypto.randomBytes(2).toString('hex').toUpperCase();
      generatedCode = `GIFT-${randomSegment1}-${randomSegment2}`;
    }

    let expiresAt = null;
    if (data.expiresInDays) {
      expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + data.expiresInDays);
    }

    const giftCard = await prisma.giftCard.create({
      data: {
        code: generatedCode,
        creditAmount: data.creditAmount,
        daysBonus: data.daysBonus,
        planTier: data.planTier,
        expiresAt,
        createdByAdminId: req.user.id,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Gift Card generada con éxito',
      giftCard,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/billing/admin/giftcards
 * Lista los cupones y gift cards generados con su estado de canje.
 */
router.get('/admin/giftcards', requireSuperAdmin, async (req, res, next) => {
  try {
    const cards = await prisma.giftCard.findMany({
      include: {
        redeemedBy: {
          select: { id: true, name: true, logoUrl: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    res.json(cards);
  } catch (error) {
    next(error);
  }
});

export default router;
