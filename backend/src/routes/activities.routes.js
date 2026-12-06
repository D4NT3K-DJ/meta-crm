import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';

const router = Router();
router.use(authMiddleware);

const activitySchema = z.object({
  type: z.enum(['CALL', 'MEETING', 'EMAIL', 'TASK', 'NOTE', 'WHATSAPP_MESSAGE', 'INSTAGRAM_MESSAGE', 'STAGE_CHANGE', 'CONTACT_CREATED', 'CONTACT_UPDATED']),
  subject: z.string().min(1),
  description: z.string().optional().nullable(),
  dueAt: z.string().datetime().optional().nullable(),
  contactId: z.string().optional().nullable(),
  conversationId: z.string().optional().nullable(),
});

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  type: z.string().optional(),
  contactId: z.string().optional(),
  conversationId: z.string().optional(),
  userId: z.string().optional(),
  completed: z.coerce.boolean().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

function buildWhere(query, user) {
  const where = {};
  if (query.type) where.type = query.type;
  if (query.contactId) where.contactId = query.contactId;
  if (query.conversationId) where.conversationId = query.conversationId;
  if (query.userId) where.userId = query.userId;
  if (query.completed !== undefined) where.completedAt = query.completed ? { not: null } : null;
  if (query.startDate || query.endDate) {
    where.dueAt = {};
    if (query.startDate) where.dueAt.gte = new Date(query.startDate);
    if (query.endDate) where.dueAt.lte = new Date(query.endDate);
  }

  if (user.role === 'AGENT') {
    where.userId = user.id;
  }

  return where;
}

router.get('/', async (req, res, next) => {
  try {
    const query = querySchema.parse(req.query);
    const where = buildWhere(query, req.user);

    const [activities, total] = await Promise.all([
      prisma.activity.findMany({
        where,
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true } },
          conversation: { select: { id: true, subject: true } },
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: { dueAt: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.activity.count({ where }),
    ]);

    res.json({ data: activities, meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } });
  } catch (e) {
    next(e);
  }
});

router.get('/upcoming', async (req, res, next) => {
  try {
    const now = new Date();
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const where = buildWhere({ completed: false, startDate: now.toISOString(), endDate: nextWeek.toISOString() }, req.user);

    const activities = await prisma.activity.findMany({
      where,
      include: {
        contact: { select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true } },
        conversation: { select: { id: true, subject: true } },
        user: { select: { id: true, name: true } },
      },
      orderBy: { dueAt: 'asc' },
      take: 50,
    });

    res.json(activities);
  } catch (e) {
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const activity = await prisma.activity.findUnique({
      where: { id: req.params.id },
      include: { contact: true, conversation: true, user: true },
    });
    if (!activity) return res.status(404).json({ error: 'Activity not found' });
    res.json(activity);
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = activitySchema.parse(req.body);

    if (data.contactId) {
      const contact = await prisma.contact.findUnique({ where: { id: data.contactId } });
      if (!contact) return res.status(404).json({ error: 'Contact not found' });
      if (req.user.role === 'AGENT' && contact.ownerId !== req.user.id && contact.assigneeId !== req.user.id) {
        return res.status(403).json({ error: 'Access denied to this contact' });
      }
    }
    if (data.conversationId) {
      const conv = await prisma.conversation.findUnique({ where: { id: data.conversationId }, include: { contact: true } });
      if (!conv) return res.status(404).json({ error: 'Conversation not found' });
      if (req.user.role === 'AGENT' && conv.assigneeId !== req.user.id &&
          conv.contact.ownerId !== req.user.id && conv.contact.assigneeId !== req.user.id) {
        return res.status(403).json({ error: 'Access denied to this conversation' });
      }
    }

    const activity = await prisma.activity.create({
      data: { ...data, dueAt: data.dueAt ? new Date(data.dueAt) : null, userId: req.user.id },
      include: { contact: true, conversation: true, user: true },
    });

    res.status(201).json(activity);
  } catch (e) {
    next(e);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = activitySchema.partial().parse(req.body);
    const activity = await prisma.activity.findUnique({ where: { id: req.params.id } });
    if (!activity) return res.status(404).json({ error: 'Activity not found' });
    if (req.user.role !== 'ADMIN' && activity.userId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    const updateData = { ...data };
    if (data.dueAt) updateData.dueAt = new Date(data.dueAt);

    const updated = await prisma.activity.update({ where: { id: req.params.id }, data: updateData, include: { contact: true, conversation: true, user: true } });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.post('/:id/complete', async (req, res, next) => {
  try {
    const activity = await prisma.activity.update({
      where: { id: req.params.id },
      data: { completedAt: new Date() },
      include: { contact: true, conversation: true, user: true },
    });
    res.json(activity);
  } catch (e) {
    next(e);
  }
});

router.post('/:id/reopen', async (req, res, next) => {
  try {
    const activity = await prisma.activity.update({
      where: { id: req.params.id },
      data: { completedAt: null },
      include: { contact: true, conversation: true, user: true },
    });
    res.json(activity);
  } catch (e) {
    next(e);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const activity = await prisma.activity.findUnique({ where: { id: req.params.id } });
    if (!activity) return res.status(404).json({ error: 'Activity not found' });
    if (req.user.role !== 'ADMIN' && activity.userId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    await prisma.activity.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

export default router;