import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { dispatchOutgoingWebhook } from '../lib/outgoing-webhook.service.js';

const router = Router();
router.use(authMiddleware);

const contactSchema = z.object({
  firstName: z.string().min(1),
  lastName: z.string().optional(),
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
  whatsappId: z.string().optional().nullable(),
  instagramId: z.string().optional().nullable(),
  company: z.string().optional().nullable(),
  position: z.string().optional().nullable(),
  source: z.enum(['MANUAL', 'WHATSAPP', 'INSTAGRAM', 'FACEBOOK', 'WEBSITE', 'REFERRAL', 'IMPORT']).optional(),
  status: z.enum(['LEAD', 'QUALIFIED', 'PROSPECT', 'CUSTOMER', 'CHURNED', 'ARCHIVED']).optional(),
  tagIds: z.array(z.string()).optional(),
  customFields: z.record(z.unknown()).optional(),
  notes: z.string().optional(),
  ownerId: z.string().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
});

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().optional(),
  status: z.string().optional(),
  source: z.string().optional(),
  assigneeId: z.string().optional(),
  ownerId: z.string().optional(),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

function buildWhere(query, user) {
  // Each condition is pushed as its own AND clause instead of writing
  // directly to `where.OR`, so the free-text search's OR and the
  // role-based restriction below don't overwrite each other (they
  // previously did: an AGENT searching contacts silently lost the
  // role filter — or vice versa — because the second assignment to
  // `where.OR` clobbered the first).
  const and = [];

  if (query.search) {
    and.push({
      OR: [
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search, mode: 'insensitive' } },
        { company: { contains: query.search, mode: 'insensitive' } },
      ],
    });
  }
  if (query.status) and.push({ status: query.status });
  if (query.source) and.push({ source: query.source });
  if (query.assigneeId) and.push({ assigneeId: query.assigneeId });
  if (query.ownerId) and.push({ ownerId: query.ownerId });
  if (user.organizationId) and.push({ organizationId: user.organizationId });

  // Role-based filtering: agents only ever see contacts they own or are
  // assigned to, regardless of which other filters are also active.
  if (user.role === 'AGENT') {
    and.push({ OR: [{ ownerId: user.id }, { assigneeId: user.id }] });
  }

  return and.length > 0 ? { AND: and } : {};
}

router.get('/', async (req, res, next) => {
  try {
    const query = querySchema.parse(req.query);
    const where = buildWhere(query, req.user);

    const [contacts, total] = await Promise.all([
      prisma.contact.findMany({
        where,
        include: {
          tags: true,
          owner: { select: { id: true, name: true, email: true } },
          assignee: { select: { id: true, name: true, email: true } },
          _count: { select: { conversations: true, activities: true, pipelineEntries: true } },
        },
        orderBy: { [query.sortBy || 'createdAt']: query.sortOrder || 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.contact.count({ where }),
    ]);

    res.json({
      data: contacts,
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  } catch (e) {
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const contact = await prisma.contact.findUnique({
      where: { id: req.params.id },
      include: {
        tags: true,
        owner: { select: { id: true, name: true, email: true } },
        assignee: { select: { id: true, name: true, email: true } },
        conversations: { include: { assignee: { select: { id: true, name: true } }, _count: { select: { messages: true } } }, orderBy: { lastMessageAt: 'desc' } },
        activities: { include: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: 'desc' }, take: 20 },
        pipelineEntries: { include: { stage: true, pipeline: true } },
      },
    });

    if (!contact) return res.status(404).json({ error: 'Contact not found' });

    // Check permissions
    if (req.user.role === 'AGENT' && contact.ownerId !== req.user.id && contact.assigneeId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json(contact);
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = contactSchema.parse(req.body);

    // Check uniqueness in a single combined query
    const dupConditions = [];
    if (data.email) dupConditions.push({ email: data.email });
    if (data.whatsappId) dupConditions.push({ whatsappId: data.whatsappId });
    if (data.instagramId) dupConditions.push({ instagramId: data.instagramId });

    if (dupConditions.length > 0) {
      const duplicate = await prisma.contact.findFirst({
        where: { OR: dupConditions },
        select: { email: true, whatsappId: true, instagramId: true },
      });
      if (duplicate) {
        if (data.email && duplicate.email === data.email) return res.status(409).json({ error: 'Email already exists' });
        if (data.whatsappId && duplicate.whatsappId === data.whatsappId) return res.status(409).json({ error: 'WhatsApp ID already exists' });
        if (data.instagramId && duplicate.instagramId === data.instagramId) return res.status(409).json({ error: 'Instagram ID already exists' });
      }
    }

    const { tagIds, ...rest } = data;
    const contact = await prisma.contact.create({
      data: {
        ...rest,
        organizationId: req.user.organizationId || undefined,
        ownerId: rest.ownerId || req.user.id,
        tags: tagIds ? { connect: tagIds.map(id => ({ id })) } : undefined,
      },
      include: { tags: true, owner: true, assignee: true },
    });

    // Create activity
    await prisma.activity.create({
      data: {
        type: 'CONTACT_CREATED',
        subject: 'Contacto creado',
        description: `Nuevo contacto: ${contact.firstName} ${contact.lastName || ''}`,
        contactId: contact.id,
        userId: req.user.id,
      },
    });

    const orgId = contact.organizationId || req.user.organizationId;
    if (orgId) {
      dispatchOutgoingWebhook(orgId, 'LEAD_CREATED', {
        source: contact.source || 'MANUAL',
        contact,
      });
    }

    res.status(201).json(contact);
  } catch (e) {
    next(e);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = contactSchema.partial().parse(req.body);

    const existing = await prisma.contact.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Contact not found' });

    // Check permissions
    if (req.user.role === 'AGENT' && existing.ownerId !== req.user.id && existing.assigneeId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Check uniqueness if changing (in a single combined query)
    const patchDupConditions = [];
    if (data.email && data.email !== existing.email) patchDupConditions.push({ email: data.email });
    if (data.whatsappId && data.whatsappId !== existing.whatsappId) patchDupConditions.push({ whatsappId: data.whatsappId });
    if (data.instagramId && data.instagramId !== existing.instagramId) patchDupConditions.push({ instagramId: data.instagramId });

    if (patchDupConditions.length > 0) {
      const duplicate = await prisma.contact.findFirst({
        where: {
          id: { not: req.params.id },
          OR: patchDupConditions,
        },
        select: { email: true, whatsappId: true, instagramId: true },
      });
      if (duplicate) {
        if (data.email && duplicate.email === data.email) return res.status(409).json({ error: 'Email already exists' });
        if (data.whatsappId && duplicate.whatsappId === data.whatsappId) return res.status(409).json({ error: 'WhatsApp ID already exists' });
        if (data.instagramId && duplicate.instagramId === data.instagramId) return res.status(409).json({ error: 'Instagram ID already exists' });
      }
    }

    const { tagIds, ...rest } = data;
    const contact = await prisma.contact.update({
      where: { id: req.params.id },
      data: {
        ...rest,
        tags: tagIds ? { set: tagIds.map(id => ({ id })) } : undefined,
      },
      include: { tags: true, owner: true, assignee: true },
    });

    // Create activity if status changed
    if (data.status && data.status !== existing.status) {
      await prisma.activity.create({
        data: {
          type: 'CONTACT_UPDATED',
          subject: 'Estado de contacto actualizado',
          description: `Estado cambiado de ${existing.status} a ${data.status}`,
          contactId: contact.id,
          userId: req.user.id,
        },
      });
    }

    res.json(contact);
  } catch (e) {
    next(e);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.contact.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Contact not found' });

    if (req.user.role !== 'ADMIN' && existing.ownerId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await prisma.contact.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

// Bulk operations
router.post('/bulk', async (req, res, next) => {
  try {
    const schema = z.object({
      ids: z.array(z.string()).min(1),
      action: z.enum(['delete', 'assign', 'changeStatus', 'addTags', 'removeTags']),
      assigneeId: z.string().optional(),
      status: z.enum(['LEAD', 'QUALIFIED', 'PROSPECT', 'CUSTOMER', 'CHURNED', 'ARCHIVED']).optional(),
      tagIds: z.array(z.string()).optional(),
    });
    const { ids, action, assigneeId, status, tagIds } = schema.parse(req.body);

    // Check permissions
    const contacts = await prisma.contact.findMany({ where: { id: { in: ids } } });
    if (req.user.role === 'AGENT') {
      const unauthorized = contacts.filter(c => c.ownerId !== req.user.id && c.assigneeId !== req.user.id);
      if (unauthorized.length > 0) return res.status(403).json({ error: 'Access denied to some contacts' });
    }

    let result;
    switch (action) {
      case 'delete':
        result = await prisma.contact.deleteMany({ where: { id: { in: ids } } });
        break;
      case 'assign':
        result = await prisma.contact.updateMany({ where: { id: { in: ids } }, data: { assigneeId } });
        break;
      case 'changeStatus':
        result = await prisma.contact.updateMany({ where: { id: { in: ids } }, data: { status } });
        break;
      case 'addTags':
        if (tagIds && tagIds.length > 0) {
          await prisma.$transaction(
            ids.map(id => prisma.contact.update({
              where: { id },
              data: { tags: { connect: tagIds.map(tId => ({ id: tId })) } },
            }))
          );
        }
        result = { count: ids.length };
        break;
      case 'removeTags':
        if (tagIds && tagIds.length > 0) {
          await prisma.$transaction(
            ids.map(id => prisma.contact.update({
              where: { id },
              data: { tags: { disconnect: tagIds.map(tId => ({ id: tId })) } },
            }))
          );
        }
        result = { count: ids.length };
        break;
    }

    res.json({ success: true, ...result });
  } catch (e) {
    next(e);
  }
});

export default router;