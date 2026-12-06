import { prisma } from './prisma.js';

/**
 * Registra un evento de auditoría de forma asíncrona sin bloquear el ciclo de petición/respuesta
 *
 * @param {Object} params
 * @param {string} params.organizationId - ID de la organización
 * @param {string} [params.userId] - ID del usuario actor
 * @param {string} [params.conversationId] - ID de la conversación asociada
 * @param {string} [params.contactId] - ID del contacto asociado
 * @param {string} params.action - ASSIGNED_CHAT | STAGE_CHANGED | MESSAGE_SENT | PAYMENT_VERIFIED | AUDIT_REVIEWED | STATUS_CHANGED
 * @param {Object} [params.metadata] - Información contextual adicional
 */
export function logAuditAction({
  organizationId,
  userId = null,
  conversationId = null,
  contactId = null,
  action,
  metadata = null,
}) {
  if (!organizationId || !action) return;

  setImmediate(async () => {
    try {
      await prisma.auditLog.create({
        data: {
          organizationId,
          userId,
          conversationId,
          contactId,
          action,
          metadata: metadata || {},
        },
      });
    } catch (err) {
      console.error('[AuditLog] Error registrando auditoría:', err.message);
    }
  });
}
