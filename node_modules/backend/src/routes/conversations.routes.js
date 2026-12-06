import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { logAuditAction } from '../lib/audit-logger.js';

const router = Router();
router.use(authMiddleware);

const conversationSchema = z.object({
  channel: z.enum(['WHATSAPP', 'INSTAGRAM', 'FACEBOOK', 'EMAIL', 'PHONE', 'CHAT']).optional(),
  externalId: z.string().optional().nullable(),
  subject: z.string().optional().nullable(),
  status: z.enum(['OPEN', 'PENDING', 'RESOLVED', 'CLOSED', 'SPAM']).optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
  assigneeId: z.string().optional().nullable(),
  contactId: z.string(),
});

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.string().optional(),
  channel: z.string().optional(),
  assigneeId: z.string().optional(),
  contactId: z.string().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

function buildWhere(query, user) {
  const where = {};
  if (query.status) where.status = query.status;
  if (query.channel) where.channel = query.channel;
  if (query.assigneeId) where.assigneeId = query.assigneeId;
  if (query.contactId) where.contactId = query.contactId;
  if (user.organizationId) where.organizationId = user.organizationId;

  if (user.role === 'AGENT') {
    where.OR = [{ assigneeId: user.id }, { contact: { ownerId: user.id } }, { contact: { assigneeId: user.id } }];
  }
  return where;
}

router.get('/', async (req, res, next) => {
  try {
    const query = querySchema.parse(req.query);
    const where = buildWhere(query, req.user);

    const [conversations, total] = await Promise.all([
      prisma.conversation.findMany({
        where,
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, avatarUrl: true, whatsappId: true, instagramId: true } },
          assignee: { select: { id: true, name: true, email: true } },
          _count: { select: { messages: true } },
          messages: { take: 1, orderBy: { createdAt: 'desc' }, select: { id: true, content: true, direction: true, type: true, status: true, createdAt: true, senderId: true } },
        },
        orderBy: { [query.sortBy || 'lastMessageAt']: query.sortOrder || 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.conversation.count({ where }),
    ]);

    res.json({ data: conversations, meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } });
  } catch (e) {
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit || '50', 10), 1), 100);
    const before = req.query.before; // Optional cursor for infinite scrolling older messages

    const messageWhere = {};
    if (before) {
      messageWhere.createdAt = { lt: new Date(before) };
    }

    const conversation = await prisma.conversation.findUnique({
      where: { id: req.params.id },
      include: {
        contact: { include: { tags: true, owner: true, assignee: true } },
        assignee: { select: { id: true, name: true, email: true } },
        messages: {
          where: messageWhere,
          take: limit,
          orderBy: { createdAt: 'desc' }, // Fetch latest messages first
          include: { sender: { select: { id: true, name: true } } },
        },
      },
    });

    if (conversation && conversation.messages) {
      // Return in chronological order so chat feeds render naturally
      conversation.messages.reverse();
    }

    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    if (req.user.role === 'AGENT' && conversation.assigneeId !== req.user.id &&
        conversation.contact.ownerId !== req.user.id && conversation.contact.assigneeId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json(conversation);
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = conversationSchema.parse(req.body);

    const contact = await prisma.contact.findUnique({ where: { id: data.contactId } });
    if (!contact) return res.status(404).json({ error: 'Contact not found' });

    if (req.user.role === 'AGENT' && contact.ownerId !== req.user.id && contact.assigneeId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied to this contact' });
    }

    if (data.externalId) {
      const existing = await prisma.conversation.findUnique({ where: { externalId: data.externalId } });
      if (existing) return res.status(409).json({ error: 'Conversation with this externalId already exists' });
    }

    const conversation = await prisma.conversation.create({
      data: {
        ...data,
        assigneeId: data.assigneeId || req.user.id,
        lastMessageAt: new Date(),
      },
      include: { contact: true, assignee: true },
    });

    await prisma.activity.create({
      data: {
        type: 'WHATSAPP_MESSAGE',
        subject: 'Nueva conversación iniciada',
        conversationId: conversation.id,
        contactId: conversation.contactId,
        userId: req.user.id,
      },
    });

    res.status(201).json(conversation);
  } catch (e) {
    next(e);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = conversationSchema.partial().parse(req.body);

    const existing = await prisma.conversation.findUnique({ where: { id: req.params.id }, include: { contact: true } });
    if (!existing) return res.status(404).json({ error: 'Conversation not found' });

    if (req.user.role === 'AGENT' && existing.assigneeId !== req.user.id &&
        existing.contact.ownerId !== req.user.id && existing.contact.assigneeId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const updatePayload = { ...data, lastMessageAt: data.status ? undefined : new Date() };
    if (data.status === 'RESOLVED' || data.status === 'CLOSED') {
      updatePayload.resolvedAt = new Date();
      updatePayload.closedAt = new Date();
    }
    if (data.assigneeId) {
      updatePayload.assignedToId = data.assigneeId;
    }

    const conversation = await prisma.conversation.update({
      where: { id: req.params.id },
      data: updatePayload,
      include: { contact: true, assignee: true, assignedTo: true },
    });

    if (data.status && data.status !== existing.status) {
      logAuditAction({
        organizationId: req.user.organizationId || existing.organizationId,
        userId: req.user.id,
        conversationId: conversation.id,
        contactId: conversation.contactId,
        action: 'STAGE_CHANGED',
        metadata: { from: existing.status, to: data.status },
      });

      await prisma.activity.create({
        data: {
          type: 'STAGE_CHANGE',
          subject: 'Estado de conversación actualizado',
          description: `Estado cambiado de ${existing.status} a ${data.status}`,
          conversationId: conversation.id,
          contactId: conversation.contactId,
          userId: req.user.id,
        },
      });
    }

    res.json(conversation);
  } catch (e) {
    next(e);
  }
});

router.post('/:id/assign', async (req, res, next) => {
  try {
    const schema = z.object({ assigneeId: z.string() });
    const { assigneeId } = schema.parse(req.body);

    const conversation = await prisma.conversation.update({
      where: { id: req.params.id },
      data: { assigneeId, assignedToId: assigneeId },
      include: { assignee: true, contact: true },
    });

    logAuditAction({
      organizationId: req.user.organizationId || conversation.organizationId,
      userId: req.user.id,
      conversationId: conversation.id,
      contactId: conversation.contactId,
      action: 'ASSIGNED_CHAT',
      metadata: { assignedToId: assigneeId, assigneeName: conversation.assignee?.name },
    });

    await prisma.activity.create({
      data: {
        type: 'TASK',
        subject: 'Conversación reasignada',
        description: `Reasignado a ${conversation.assignee?.name || 'sin asignar'}`,
        conversationId: conversation.id,
        contactId: conversation.contactId,
        userId: req.user.id,
      },
    });

    res.json(conversation);
  } catch (e) {
    next(e);
  }
});

router.post('/:id/close', async (req, res, next) => {
  try {
    const conversation = await prisma.conversation.update({
      where: { id: req.params.id },
      data: { status: 'CLOSED', closedAt: new Date(), resolvedAt: new Date() },
      include: { contact: true },
    });

    logAuditAction({
      organizationId: req.user.organizationId || conversation.organizationId,
      userId: req.user.id,
      conversationId: conversation.id,
      contactId: conversation.contactId,
      action: 'STATUS_CHANGED',
      metadata: { newStatus: 'CLOSED' },
    });

    await prisma.activity.create({
      data: {
        type: 'TASK',
        subject: 'Conversación cerrada',
        conversationId: conversation.id,
        contactId: conversation.contactId,
        userId: req.user.id,
      },
    });

    res.json(conversation);
  } catch (e) {
    next(e);
  }
});

export default router;