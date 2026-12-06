import { prisma } from '../lib/prisma.js';

/**
 * Resuelve y valida el estado de suscripción de la organización en tiempo real.
 * Si no existe una suscripción registrada, inicializa un período de prueba (TRIAL) de 14 días.
 */
export async function getOrInitSubscription(organizationId) {
  if (!organizationId) return null;

  let subscription = await prisma.subscription.findUnique({
    where: { organizationId },
  });

  const now = new Date();

  // Inicialización automática de período de prueba para nuevas organizaciones
  if (!subscription) {
    const trialDays = 14;
    const currentPeriodEnd = new Date();
    currentPeriodEnd.setDate(currentPeriodEnd.getDate() + trialDays);

    subscription = await prisma.subscription.create({
      data: {
        organizationId,
        planTier: 'PRO',
        status: 'TRIAL',
        currentPeriodEnd,
        trialEndsAt: currentPeriodEnd,
        autoRenew: true,
        price: 59.0,
      },
    });
    return subscription;
  }

  // Comprobar si la fecha de corte expiró
  if (subscription.currentPeriodEnd && new Date(subscription.currentPeriodEnd) < now) {
    if (subscription.status === 'ACTIVE' || subscription.status === 'TRIAL') {
      subscription = await prisma.subscription.update({
        where: { id: subscription.id },
        data: { status: 'SUSPENDED' },
      });
    }
  }

  return subscription;
}

/**
 * Validador booleano rápido para webhooks de Meta (WhatsApp / Instagram).
 * Si la suscripción está suspendida o vencida, pausa temporalmente el procesamiento de mensajes entrantes.
 */
export async function isSubscriptionActive(organizationId) {
  try {
    if (!organizationId) return true; // Fallback tolerante si aún no se resuelve orgId
    const subscription = await getOrInitSubscription(organizationId);
    if (!subscription) return true;

    if (subscription.status === 'SUSPENDED' || subscription.status === 'PAST_DUE') {
      return false;
    }

    if (new Date(subscription.currentPeriodEnd) < new Date()) {
      return false;
    }

    return true;
  } catch (err) {
    console.error('[subscription.middleware] Error checking subscription status:', err.message);
    return true; // En caso de fallo transitorio en DB no tirar el webhook
  }
}

/**
 * Middleware para rutas operativas del CRM (Contactos, Conversaciones, Pipeline, etc.).
 * Bloquea el acceso y redirige a la pantalla de facturación si la cuenta está vencida.
 */
export async function requireActiveSubscription(req, res, next) {
  try {
    // Si el usuario es SUPER_ADMIN, permitir siempre el acceso sin bloqueos
    if (req.user && req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    let orgId = req.user?.organizationId;

    if (!orgId) {
      // Buscar primera organización si el usuario no tiene org asignada
      const org = await prisma.organization.findFirst();
      orgId = org?.id;
    }

    if (!orgId) {
      return next();
    }

    const subscription = await getOrInitSubscription(orgId);

    if (!subscription) {
      return next();
    }

    const isExpired = new Date(subscription.currentPeriodEnd) < new Date();
    const isSuspended = subscription.status === 'SUSPENDED' || subscription.status === 'PAST_DUE';

    if (isExpired || isSuspended) {
      return res.status(402).json({
        error: 'SUBSCRIPTION_SUSPENDED',
        message: 'Tu suscripción al CRM ha expirado o se encuentra suspendida por falta de pago.',
        detail: 'Por favor, regulariza tu mensualidad para reactivar el acceso completo y la recepción de mensajes.',
        billingUrl: '/billing',
        planTier: subscription.planTier,
        status: subscription.status,
        currentPeriodEnd: subscription.currentPeriodEnd,
      });
    }

    req.subscription = subscription;
    next();
  } catch (err) {
    console.error('[requireActiveSubscription Error]:', err);
    next(err);
  }
}
