import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { logAuditAction } from '../lib/audit-logger.js';

const router = Router();
router.use(authMiddleware);

const messageSchema = z.object({
  conversationId: z.string(),
  content: z.string().min(1),
  type: z.enum(['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'LOCATION', 'CONTACT', 'TEMPLATE', 'INTERACTIVE', 'REACTION']).optional(),
  mediaUrl: z.string().url().optional().nullable(),
  mediaMimeType: z.string().optional().nullable(),
});

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
  conversationId: z.string().optional(),
  direction: z.enum(['INBOUND', 'OUTBOUND']).optional(),
  status: z.enum(['QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED']).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const query = querySchema.parse(req.query);
    const where = {};

    if (query.conversationId) where.conversationId = query.conversationId;
    if (query.direction) where.direction = query.direction;
    if (query.status) where.status = query.status;
    if (query.startDate || query.endDate) {
      where.createdAt = {};
      if (query.startDate) where.createdAt.gte = new Date(query.startDate);
      if (query.endDate) where.createdAt.lte = new Date(query.endDate);
    }

    // Filter by user's conversations directly via relational subquery (eliminates N+1 findMany)
    if (req.user.role !== 'ADMIN') {
      where.conversation = {
        OR: [
          { assigneeId: req.user.id },
          { contact: { ownerId: req.user.id } },
          { contact: { assigneeId: req.user.id } },
        ],
      };
    }

    const [messages, total] = await Promise.all([
      prisma.message.findMany({
        where,
        include: {
          conversation: { select: { id: true, subject: true, contact: { select: { id: true, firstName: true, lastName: true } } } },
          sender: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.message.count({ where }),
    ]);

    res.json({ data: messages, meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } });
  } catch (e) {
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const message = await prisma.message.findUnique({
      where: { id: req.params.id },
      include: { conversation: { include: { contact: true } }, sender: { select: { id: true, name: true } } },
    });
    if (!message) return res.status(404).json({ error: 'Message not found' });
    res.json(message);
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = messageSchema.parse(req.body);

    const conversation = await prisma.conversation.findUnique({ where: { id: data.conversationId }, include: { contact: true } });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    if (req.user.role === 'AGENT' && conversation.assigneeId !== req.user.id &&
        conversation.contact.ownerId !== req.user.id && conversation.contact.assigneeId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const message = await prisma.message.create({
      data: {
        conversationId: data.conversationId,
        senderId: req.user.id,
        direction: 'OUTBOUND',
        type: data.type || 'TEXT',
        content: data.content,
        mediaUrl: data.mediaUrl,
        mediaMimeType: data.mediaMimeType,
        status: 'QUEUED',
        sentAt: new Date(),
      },
      include: { conversation: true, sender: { select: { id: true, name: true } } },
    });

    // Actualizar conversación: lastMessageAt y cálculo automático de primer tiempo de respuesta
    const convUpdate = {
      lastMessageAt: new Date(),
      status: 'OPEN',
    };

    // Si es la primera respuesta de un asesor a esta conversación, registrar timestamp
    if (!conversation.firstResponseAt) {
      convUpdate.firstResponseAt = new Date();
    }
    if (!conversation.assignedToId && !conversation.assigneeId) {
      convUpdate.assignedToId = req.user.id;
      convUpdate.assigneeId = req.user.id;
    }

    await prisma.conversation.update({
      where: { id: data.conversationId },
      data: convUpdate,
    });

    // Registrar en AuditLog de forma asíncrona
    logAuditAction({
      organizationId: req.user.organizationId || conversation.organizationId,
      userId: req.user.id,
      conversationId: data.conversationId,
      contactId: conversation.contactId,
      action: 'MESSAGE_SENT',
      metadata: {
        messageId: message.id,
        type: data.type || 'TEXT',
        preview: data.content.substring(0, 100),
        firstResponseRecorded: !conversation.firstResponseAt,
      },
    });

    await prisma.activity.create({
      data: {
        type: 'WHATSAPP_MESSAGE',
        subject: 'Mensaje enviado',
        description: data.content.substring(0, 100),
        conversationId: data.conversationId,
        contactId: conversation.contactId,
        userId: req.user.id,
      },
    });

    res.status(201).json(message);
  } catch (e) {
    next(e);
  }
});

// Update message status (for webhooks)
router.patch('/:id/status', async (req, res, next) => {
  try {
    const schema = z.object({ status: z.enum(['SENT', 'DELIVERED', 'READ', 'FAILED']), failedReason: z.string().optional() });
    const { status, failedReason } = schema.parse(req.body);

    const message = await prisma.message.findUnique({ where: { id: req.params.id } });
    if (!message) return res.status(404).json({ error: 'Message not found' });

    const updateData = { status };
    if (status === 'DELIVERED') updateData.deliveredAt = new Date();
    if (status === 'READ') updateData.readAt = new Date();
    if (status === 'FAILED') updateData.failedReason = failedReason;

    const updated = await prisma.message.update({ where: { id: req.params.id }, data: updateData });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

export default router;