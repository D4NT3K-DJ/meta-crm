import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { logAuditAction } from '../lib/audit-logger.js';

const router = Router();

const TASK_TYPES = ['CALL', 'MEETING', 'FOLLOW_UP', 'WHATSAPP', 'EMAIL'];
const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const TASK_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

function requireOrgId(req, res) {
  const orgId = req.user?.organizationId;
  if (!orgId) {
    res.status(403).json({ error: 'Tu usuario no tiene una organización asignada.' });
    return null;
  }
  return orgId;
}

const taskSchema = z.object({
  title: z.string().trim().min(1, 'El título es obligatorio').max(200),
  description: z.string().max(3000).optional().nullable(),
  type: z.enum(TASK_TYPES).default('FOLLOW_UP'),
  priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
  dueDate: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), 'Fecha límite inválida'),
  reminderAt: z
    .string()
    .optional()
    .nullable()
    .refine((v) => !v || !Number.isNaN(new Date(v).getTime()), 'Fecha de recordatorio inválida'),
  status: z.enum(TASK_STATUSES).optional(),
  assignedToId: z.string().optional().nullable(),
  contactId: z.string().optional().nullable(),
  conversationId: z.string().optional().nullable(),
});

/**
 * GET /api/tasks/upcoming-alerts
 * Devuelve conteo y listado de tareas vencidas o próximas a vencer en los siguientes 60 minutos
 * para el usuario autenticado dentro de su organización.
 */
router.get('/upcoming-alerts', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const now = new Date();
    const in60Min = new Date(now.getTime() + 60 * 60 * 1000);

    const tasks = await prisma.crmTask.findMany({
      where: {
        organizationId: orgId,
        assignedToId: req.user.id,
        status: { in: ['PENDING', 'IN_PROGRESS'] },
        dueDate: { lte: in60Min },
      },
      orderBy: { dueDate: 'asc' },
      take: 15,
      include: {
        contact: {
          select: { id: true, firstName: true, lastName: true, phone: true },
        },
        conversation: {
          select: { id: true, channel: true },
        },
      },
    });

    const overdueCount = tasks.filter((t) => new Date(t.dueDate) < now).length;
    const upcomingCount = tasks.length - overdueCount;

    res.json({
      count: tasks.length,
      overdueCount,
      upcomingCount,
      tasks,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/tasks
 * Lista tareas filtrables por estado (incluyendo OVERDUE), tipo, prioridad, asesor y rango de fechas.
 */
router.get('/', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const { status, type, priority, assignedToId, contactId, startDate, endDate } = req.query;
    const now = new Date();

    const where = { organizationId: orgId };

    if (req.user.role === 'AGENT') {
      where.OR = [{ assignedToId: req.user.id }, { createdById: req.user.id }];
    } else if (assignedToId) {
      where.assignedToId = String(assignedToId);
    }

    if (type && TASK_TYPES.includes(String(type))) {
      where.type = String(type);
    }
    if (priority && TASK_PRIORITIES.includes(String(priority))) {
      where.priority = String(priority);
    }
    if (contactId) {
      where.contactId = String(contactId);
    }

    if (status === 'OVERDUE') {
      where.status = { in: ['PENDING', 'IN_PROGRESS'] };
      where.dueDate = { lt: now };
    } else if (status && TASK_STATUSES.includes(String(status))) {
      where.status = String(status);
    }

    if (startDate || endDate) {
      where.dueDate = { ...(where.dueDate || {}) };
      if (startDate) where.dueDate.gte = new Date(String(startDate));
      if (endDate) {
        const end = new Date(String(endDate));
        end.setHours(23, 59, 59, 999);
        where.dueDate.lte = end;
      }
    }

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const endOfWeek = new Date(startOfToday);
    endOfWeek.setDate(endOfWeek.getDate() + 7);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    const baseScope =
      req.user.role === 'AGENT'
        ? { organizationId: orgId, OR: [{ assignedToId: req.user.id }, { createdById: req.user.id }] }
        : { organizationId: orgId };

    const [tasks, todayCount, overdueCount, weekCount, completedMonthCount, advisors] = await Promise.all([
      prisma.crmTask.findMany({
        where,
        orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
        take: 300,
        include: {
          assignedTo: { select: { id: true, name: true, email: true } },
          createdBy: { select: { id: true, name: true } },
          contact: { select: { id: true, firstName: true, lastName: true, phone: true, email: true } },
          conversation: { select: { id: true, channel: true } },
        },
      }),
      prisma.crmTask.count({
        where: {
          ...baseScope,
          status: { in: ['PENDING', 'IN_PROGRESS'] },
          dueDate: { gte: startOfToday, lte: endOfToday },
        },
      }),
      prisma.crmTask.count({
        where: {
          ...baseScope,
          status: { in: ['PENDING', 'IN_PROGRESS'] },
          dueDate: { lt: now },
        },
      }),
      prisma.crmTask.count({
        where: {
          ...baseScope,
          status: { in: ['PENDING', 'IN_PROGRESS'] },
          dueDate: { gte: startOfToday, lte: endOfWeek },
        },
      }),
      prisma.crmTask.count({
        where: {
          ...baseScope,
          status: 'COMPLETED',
          completedAt: { gte: startOfMonth },
        },
      }),
      prisma.user.findMany({
        where: { organizationId: orgId, isActive: true },
        select: { id: true, name: true, email: true, role: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    res.json({
      data: tasks,
      summary: { todayCount, overdueCount, weekCount, completedMonthCount },
      advisors,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/tasks
 * Crea una nueva tarea/cita comercial y registra TASK_CREATED en AuditLog.
 */
router.post('/', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const data = taskSchema.parse(req.body);
    const assignedToId = data.assignedToId || req.user.id;

    // Validar que el contacto pertenezca a la organización si fue especificado
    if (data.contactId) {
      const contact = await prisma.contact.findFirst({
        where: { id: data.contactId, organizationId: orgId },
        select: { id: true },
      });
      if (!contact) return res.status(404).json({ error: 'Contacto no encontrado en tu organización' });
    }

    const created = await prisma.crmTask.create({
      data: {
        organizationId: orgId,
        assignedToId,
        createdById: req.user.id,
        contactId: data.contactId || null,
        conversationId: data.conversationId || null,
        title: data.title,
        description: data.description?.trim() || null,
        type: data.type,
        priority: data.priority,
        dueDate: new Date(data.dueDate),
        reminderAt: data.reminderAt ? new Date(data.reminderAt) : null,
        status: data.status || 'PENDING',
      },
      include: {
        assignedTo: { select: { id: true, name: true, email: true } },
        contact: { select: { id: true, firstName: true, lastName: true, phone: true } },
        conversation: { select: { id: true, channel: true } },
      },
    });

    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      contactId: created.contactId,
      conversationId: created.conversationId,
      action: 'TASK_CREATED',
      metadata: {
        taskId: created.id,
        title: created.title,
        type: created.type,
        priority: created.priority,
        dueDate: created.dueDate,
      },
    });

    res.status(201).json(created);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Datos de tarea inválidos' });
    }
    next(err);
  }
});

/**
 * PUT /api/tasks/:id
 * Actualiza una tarea existente dentro de la organización.
 */
router.put('/:id', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const existing = await prisma.crmTask.findFirst({
      where: { id: req.params.id, organizationId: orgId },
    });
    if (!existing) return res.status(404).json({ error: 'Tarea no encontrada' });

    const data = taskSchema.partial().parse(req.body);

    const updated = await prisma.crmTask.update({
      where: { id: existing.id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description?.trim() || null } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.priority !== undefined ? { priority: data.priority } : {}),
        ...(data.dueDate !== undefined ? { dueDate: new Date(data.dueDate) } : {}),
        ...(data.reminderAt !== undefined
          ? { reminderAt: data.reminderAt ? new Date(data.reminderAt) : null }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.assignedToId ? { assignedToId: data.assignedToId } : {}),
        ...(data.contactId !== undefined ? { contactId: data.contactId || null } : {}),
        ...(data.conversationId !== undefined ? { conversationId: data.conversationId || null } : {}),
      },
      include: {
        assignedTo: { select: { id: true, name: true, email: true } },
        contact: { select: { id: true, firstName: true, lastName: true, phone: true } },
        conversation: { select: { id: true, channel: true } },
      },
    });

    res.json(updated);
  } catch (err) {
    if (err.name === 'ZodError') {
      return res.status(400).json({ error: err.errors?.[0]?.message || 'Datos inválidos' });
    }
    next(err);
  }
});

/**
 * PATCH /api/tasks/:id/complete
 * Marca una tarea como COMPLETED, registra completedAt y outcomeNotes + TASK_COMPLETED en AuditLog.
 */
router.patch('/:id/complete', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const existing = await prisma.crmTask.findFirst({
      where: { id: req.params.id, organizationId: orgId },
    });
    if (!existing) return res.status(404).json({ error: 'Tarea no encontrada' });

    const { outcomeNotes } = z
      .object({ outcomeNotes: z.string().max(2000).optional().nullable() })
      .parse(req.body || {});

    const updated = await prisma.crmTask.update({
      where: { id: existing.id },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        ...(outcomeNotes !== undefined ? { outcomeNotes: outcomeNotes?.trim() || null } : {}),
      },
      include: {
        assignedTo: { select: { id: true, name: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
      },
    });

    logAuditAction({
      organizationId: orgId,
      userId: req.user.id,
      contactId: updated.contactId,
      conversationId: updated.conversationId,
      action: 'TASK_COMPLETED',
      metadata: {
        taskId: updated.id,
        title: updated.title,
        outcomeNotes: updated.outcomeNotes || null,
      },
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/tasks/:id
 * Elimina la tarea de forma segura dentro de la organización.
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const orgId = requireOrgId(req, res);
    if (!orgId) return;

    const existing = await prisma.crmTask.findFirst({
      where: { id: req.params.id, organizationId: orgId },
    });
    if (!existing) return res.status(404).json({ error: 'Tarea no encontrada' });

    await prisma.crmTask.delete({ where: { id: existing.id } });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
