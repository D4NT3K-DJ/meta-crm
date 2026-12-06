import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { logAuditAction } from '../lib/audit-logger.js';

const router = Router();

// Todas las rutas de analíticas requieren usuario autenticado con rol ADMIN o MANAGER
router.use(authMiddleware);
router.use(requireRole('ADMIN', 'MANAGER', 'SUPER_ADMIN'));

/**
 * Helper para formatear minutos en texto amigable ("2m 15s", "< 1m", etc.)
 */
function formatResponseTime(minutes) {
  if (minutes === null || minutes === undefined || isNaN(minutes)) return 'N/A';
  if (minutes <= 0) return '< 1 min';
  if (minutes < 1) {
    const sec = Math.round(minutes * 60);
    return `${sec}s`;
  }
  const mins = Math.floor(minutes);
  const secs = Math.round((minutes - mins) * 60);
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

// ==========================================
// 1. ENDPOINT: RENDIMIENTO DE ASESORES (LEADERBOARD)
// ==========================================
/**
 * GET /api/analytics/agents
 * Calcula KPIs por cada asesor: leads asignados, chats atendidos,
 * tiempo promedio de primera respuesta, tasa de cierre y puntaje de auditoría.
 */
router.get('/agents', async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const orgId = req.user.organizationId;

    // Construir filtro de fechas
    const dateFilter = {};
    if (startDate) dateFilter.gte = new Date(startDate);
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      dateFilter.lte = end;
    }
    const hasDateFilter = Object.keys(dateFilter).length > 0;

    // 1. Obtener todos los usuarios / asesores activos de la organización
    const users = await prisma.user.findMany({
      where: {
        organizationId: orgId,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarUrl: true,
      },
      orderBy: { name: 'asc' },
    });

    // 2. Consulta paralela de datos para métricas
    const conversationWhere = {
      organizationId: orgId,
      ...(hasDateFilter ? { createdAt: dateFilter } : {}),
    };

    const contactWhere = {
      organizationId: orgId,
      ...(hasDateFilter ? { createdAt: dateFilter } : {}),
    };

    const [allConversations, allContacts, wonEntries] = await Promise.all([
      // Todas las conversaciones del periodo
      prisma.conversation.findMany({
        where: conversationWhere,
        select: {
          id: true,
          assigneeId: true,
          assignedToId: true,
          status: true,
          firstInboundAt: true,
          firstResponseAt: true,
          auditScore: true,
          createdAt: true,
          resolvedAt: true,
          closedAt: true,
        },
      }),

      // Contactos de la organización para conteo de leads asignados
      prisma.contact.findMany({
        where: contactWhere,
        select: {
          id: true,
          ownerId: true,
          assigneeId: true,
          status: true,
        },
      }),

      // Entradas de pipeline cerradas / ganadas (isWon = true)
      prisma.pipelineEntry.findMany({
        where: {
          pipeline: { organizationId: orgId },
          stage: { isWon: true },
          ...(hasDateFilter ? { updatedAt: dateFilter } : {}),
        },
        select: {
          id: true,
          contactId: true,
          contact: {
            select: {
              assigneeId: true,
              ownerId: true,
            },
          },
        },
      }),
    ]);

    // 3. Procesar métricas agregadas por cada asesor
    let totalTeamResponseTimeSum = 0;
    let totalTeamResponseCount = 0;
    let totalTeamDealsWon = 0;
    let totalTeamLeads = 0;
    let totalTeamResolved = 0;
    let totalTeamAuditScoreSum = 0;
    let totalTeamAuditCount = 0;

    const agents = users.map((u) => {
      // Leads asignados a este asesor
      const assignedContacts = allContacts.filter(
        (c) => c.assigneeId === u.id || c.ownerId === u.id
      );
      const totalLeads = assignedContacts.length;

      // Conversaciones atendidas por este asesor
      const userConversations = allConversations.filter(
        (conv) => conv.assignedToId === u.id || conv.assigneeId === u.id
      );
      const totalConversations = userConversations.length;

      // Conversaciones resueltas o cerradas
      const resolvedConversations = userConversations.filter(
        (conv) => conv.status === 'RESOLVED' || conv.status === 'CLOSED' || conv.resolvedAt || conv.closedAt
      ).length;

      // Cálculo de Tiempo Promedio de Primera Respuesta (FRT)
      const validResponses = userConversations.filter(
        (conv) => conv.firstInboundAt && conv.firstResponseAt
      );

      let avgResponseMinutes = null;
      if (validResponses.length > 0) {
        const totalMs = validResponses.reduce((sum, conv) => {
          const diff = new Date(conv.firstResponseAt).getTime() - new Date(conv.firstInboundAt).getTime();
          return sum + Math.max(0, diff);
        }, 0);
        avgResponseMinutes = totalMs / validResponses.length / 60000;

        totalTeamResponseTimeSum += totalMs;
        totalTeamResponseCount += validResponses.length;
      }

      // Tratos ganados asociados al asesor
      const wonDeals = wonEntries.filter(
        (entry) => entry.contact?.assigneeId === u.id || entry.contact?.ownerId === u.id
      ).length;

      // Tasa de cierre (% tratos ganados sobre total de leads atendidos)
      const closingRate = totalLeads > 0 ? Math.min(100, Math.round((wonDeals / totalLeads) * 100)) : 0;

      // Calificación promedio de calidad (auditScore)
      const auditedConvs = userConversations.filter((c) => c.auditScore && c.auditScore >= 1);
      let avgAuditScore = null;
      if (auditedConvs.length > 0) {
        const sumScore = auditedConvs.reduce((acc, c) => acc + c.auditScore, 0);
        avgAuditScore = parseFloat((sumScore / auditedConvs.length).toFixed(1));

        totalTeamAuditScoreSum += sumScore;
        totalTeamAuditCount += auditedConvs.length;
      }

      // Acumular totales de equipo
      totalTeamLeads += totalLeads;
      totalTeamDealsWon += wonDeals;
      totalTeamResolved += resolvedConversations;

      // Badge de tiempo de respuesta: verde (< 5 min), amarillo (< 15 min), rojo (> 15 min)
      let responseBadgeColor = 'slate';
      if (avgResponseMinutes !== null) {
        if (avgResponseMinutes <= 5) responseBadgeColor = 'emerald';
        else if (avgResponseMinutes <= 15) responseBadgeColor = 'amber';
        else responseBadgeColor = 'rose';
      }

      return {
        id: u.id,
        name: u.name || 'Sin nombre',
        email: u.email,
        role: u.role,
        avatarUrl: u.avatarUrl,
        totalLeads,
        totalConversations,
        resolvedConversations,
        avgResponseMinutes: avgResponseMinutes !== null ? parseFloat(avgResponseMinutes.toFixed(2)) : null,
        avgResponseFormatted: formatResponseTime(avgResponseMinutes),
        responseBadgeColor,
        wonDeals,
        closingRate,
        avgAuditScore,
        auditedCount: auditedConvs.length,
      };
    });

    // Ordenar asesores por volumen de actividad o tratos
    agents.sort((a, b) => b.wonDeals - a.wonDeals || b.totalConversations - a.totalConversations);

    // Resumen Global del Equipo
    const teamAvgResponseMinutes =
      totalTeamResponseCount > 0 ? totalTeamResponseTimeSum / totalTeamResponseCount / 60000 : null;

    const teamClosingRate =
      totalTeamLeads > 0 ? Math.min(100, Math.round((totalTeamDealsWon / totalTeamLeads) * 100)) : 0;

    const teamAvgAuditScore =
      totalTeamAuditCount > 0 ? parseFloat((totalTeamAuditScoreSum / totalTeamAuditCount).toFixed(1)) : null;

    res.json({
      agents,
      summary: {
        totalAgents: users.length,
        totalLeadsAttended: totalTeamLeads,
        totalDealsWon: totalTeamDealsWon,
        teamClosingRate,
        teamResolvedConversations: totalTeamResolved,
        teamAvgResponseMinutes:
          teamAvgResponseMinutes !== null ? parseFloat(teamAvgResponseMinutes.toFixed(2)) : null,
        teamAvgResponseFormatted: formatResponseTime(teamAvgResponseMinutes),
        teamAvgAuditScore,
        totalAuditedCount: totalTeamAuditCount,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. ENDPOINT: LISTADO AUDITABLE DE CHATS
// ==========================================
/**
 * GET /api/analytics/audit-conversations
 * Lista paginada de conversaciones con tiempos de respuesta,
 * estado, canal y notas de auditoría.
 */
router.get('/audit-conversations', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const skip = (page - 1) * limit;

    const { agentId, status, channel, search, startDate, endDate, minScore } = req.query;
    const orgId = req.user.organizationId;

    const where = {
      organizationId: orgId,
    };

    if (agentId) {
      where.OR = [{ assignedToId: agentId }, { assigneeId: agentId }];
    }

    if (status) {
      where.status = status;
    }

    if (channel) {
      where.channel = channel;
    }

    if (minScore) {
      where.auditScore = { gte: parseInt(minScore, 10) };
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    if (search && search.trim()) {
      const term = search.trim();
      where.AND = [
        {
          OR: [
            { subject: { contains: term, mode: 'insensitive' } },
            { contact: { firstName: { contains: term, mode: 'insensitive' } } },
            { contact: { lastName: { contains: term, mode: 'insensitive' } } },
            { contact: { phone: { contains: term, mode: 'insensitive' } } },
            { contact: { email: { contains: term, mode: 'insensitive' } } },
          ],
        },
      ];
    }

    const [conversations, total] = await Promise.all([
      prisma.conversation.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          contact: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              email: true,
              avatarUrl: true,
              company: true,
            },
          },
          assignee: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
            },
          },
          assignedTo: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarUrl: true,
            },
          },
          auditLogs: {
            take: 3,
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              action: true,
              createdAt: true,
              metadata: true,
              user: {
                select: { name: true },
              },
            },
          },
          _count: {
            select: { messages: true },
          },
        },
      }),
      prisma.conversation.count({ where }),
    ]);

    // Enriquecer cada conversación con el cálculo de tiempo de primera respuesta en minutos
    const items = conversations.map((c) => {
      let responseMinutes = null;
      if (c.firstInboundAt && c.firstResponseAt) {
        const diff = new Date(c.firstResponseAt).getTime() - new Date(c.firstInboundAt).getTime();
        responseMinutes = Math.max(0, diff) / 60000;
      }

      return {
        id: c.id,
        channel: c.channel,
        status: c.status,
        subject: c.subject,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        firstInboundAt: c.firstInboundAt,
        firstResponseAt: c.firstResponseAt,
        resolvedAt: c.resolvedAt || c.closedAt,
        responseMinutes: responseMinutes !== null ? parseFloat(responseMinutes.toFixed(1)) : null,
        responseFormatted: formatResponseTime(responseMinutes),
        auditScore: c.auditScore,
        auditNotes: c.auditNotes,
        messageCount: c._count.messages,
        contact: c.contact,
        advisor: c.assignedTo || c.assignee || null,
        recentAudits: c.auditLogs,
      };
    });

    res.json({
      data: items,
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

// ==========================================
// 3. ENDPOINT: TRANSCRIPCIÓN DETALLADA (DRAWER)
// ==========================================
/**
 * GET /api/analytics/conversations/:id/transcript
 * Obtiene la transcripción completa de mensajes y línea de tiempo
 * para auditar la conversación en el Drawer lateral.
 */
router.get('/conversations/:id/transcript', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;

    const conversation = await prisma.conversation.findUnique({
      where: { id: req.params.id },
      include: {
        contact: true,
        assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
        assignedTo: { select: { id: true, name: true, email: true, avatarUrl: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, name: true, avatarUrl: true } },
          },
        },
        auditLogs: {
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (!conversation || conversation.organizationId !== orgId) {
      return res.status(404).json({ error: 'Conversación no encontrada' });
    }

    let responseMinutes = null;
    if (conversation.firstInboundAt && conversation.firstResponseAt) {
      const diff =
        new Date(conversation.firstResponseAt).getTime() - new Date(conversation.firstInboundAt).getTime();
      responseMinutes = Math.max(0, diff) / 60000;
    }

    res.json({
      ...conversation,
      responseMinutes: responseMinutes !== null ? parseFloat(responseMinutes.toFixed(1)) : null,
      responseFormatted: formatResponseTime(responseMinutes),
      advisor: conversation.assignedTo || conversation.assignee || null,
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. ENDPOINT: AUDITAR / CALIFICAR CONVERSACIÓN
// ==========================================
/**
 * PATCH /api/analytics/conversations/:id/audit
 * Permite a gerentes y administradores registrar calificación (1 a 5 estrellas)
 * y observaciones de calidad sobre la conversación.
 */
const auditSchema = z.object({
  auditScore: z.number().int().min(1, 'El puntaje mínimo es 1').max(5, 'El puntaje máximo es 5'),
  auditNotes: z.string().optional().nullable(),
});

router.patch('/conversations/:id/audit', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    const validated = auditSchema.parse(req.body);

    const existing = await prisma.conversation.findUnique({
      where: { id: req.params.id },
    });

    if (!existing || existing.organizationId !== orgId) {
      return res.status(404).json({ error: 'Conversación no encontrada' });
    }

    const updated = await prisma.conversation.update({
      where: { id: req.params.id },
      data: {
        auditScore: validated.auditScore,
        auditNotes: validated.auditNotes,
      },
      include: {
        contact: { select: { id: true, firstName: true, lastName: true } },
        assignee: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
      },
    });

    // Registrar en AuditLog
    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      conversationId: updated.id,
      contactId: updated.contactId,
      action: 'AUDIT_REVIEWED',
      metadata: {
        auditScore: validated.auditScore,
        auditNotes: validated.auditNotes,
        reviewerName: req.user.name,
        reviewerRole: req.user.role,
        previousScore: existing.auditScore,
      },
    });

    res.json({
      success: true,
      message: 'Auditoría guardada exitosamente',
      conversation: updated,
    });
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: 'Datos de auditoría inválidos', details: err.errors });
    }
    next(err);
  }
});

export default router;
