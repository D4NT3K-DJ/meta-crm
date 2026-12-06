import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';
import { dispatchOutgoingWebhook } from '../lib/outgoing-webhook.service.js';

const router = Router();
router.use(authMiddleware);

const pipelineSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  isDefault: z.boolean().optional(),
});

const stageSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  order: z.number().int().positive(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  probability: z.number().int().min(0).max(100).optional(),
  isClosed: z.boolean().optional(),
  isWon: z.boolean().optional(),
});

const entrySchema = z.object({
  pipelineId: z.string(),
  stageId: z.number().int().positive(),
  contactId: z.string(),
  value: z.number().optional().nullable(),
  expectedCloseDate: z.string().datetime().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const moveEntrySchema = z.object({
  stageId: z.number().int().positive(),
});

// PIPELINES
router.get('/pipelines', async (req, res, next) => {
  try {
    const where = req.user.role === 'ADMIN' ? {} : { ownerId: req.user.id };
    const pipelines = await prisma.pipeline.findMany({
      where,
      include: {
        stages: { orderBy: { order: 'asc' } },
        _count: { select: { entries: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(pipelines);
  } catch (e) {
    next(e);
  }
});

router.get('/pipelines/:id', async (req, res, next) => {
  try {
    const pipeline = await prisma.pipeline.findUnique({
      where: { id: req.params.id },
      include: {
        stages: { orderBy: { order: 'asc' } },
        entries: {
          include: { contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, avatarUrl: true } }, stage: true },
          orderBy: { movedAt: 'desc' },
        },
      },
    });
    if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });
    if (req.user.role !== 'ADMIN' && pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });
    res.json(pipeline);
  } catch (e) {
    next(e);
  }
});

router.post('/pipelines', async (req, res, next) => {
  try {
    const data = pipelineSchema.parse(req.body);

    if (data.isDefault) {
      await prisma.pipeline.updateMany({ where: { ownerId: req.user.id, isDefault: true }, data: { isDefault: false } });
    }

    const pipeline = await prisma.pipeline.create({
      data: { ...data, ownerId: req.user.id },
      include: { stages: { orderBy: { order: 'asc' } } },
    });
    res.status(201).json(pipeline);
  } catch (e) {
    next(e);
  }
});

router.patch('/pipelines/:id', async (req, res, next) => {
  try {
    const data = pipelineSchema.partial().parse(req.body);
    const pipeline = await prisma.pipeline.findUnique({ where: { id: req.params.id } });
    if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });
    if (req.user.role !== 'ADMIN' && pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    if (data.isDefault) {
      await prisma.pipeline.updateMany({ where: { ownerId: req.user.id, isDefault: true, NOT: { id: pipeline.id } }, data: { isDefault: false } });
    }

    const updated = await prisma.pipeline.update({
      where: { id: req.params.id },
      data,
      include: { stages: { orderBy: { order: 'asc' } } },
    });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.delete('/pipelines/:id', async (req, res, next) => {
  try {
    const pipeline = await prisma.pipeline.findUnique({ where: { id: req.params.id } });
    if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });
    if (req.user.role !== 'ADMIN' && pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    await prisma.pipeline.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

// STAGES
router.post('/pipelines/:pipelineId/stages', async (req, res, next) => {
  try {
    const data = stageSchema.parse(req.body);
    const pipeline = await prisma.pipeline.findUnique({ where: { id: req.params.pipelineId } });
    if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });
    if (req.user.role !== 'ADMIN' && pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    // Shift orders if needed
    await prisma.stage.updateMany({
      where: { pipelineId: pipeline.id, order: { gte: data.order } },
      data: { order: { increment: 1 } },
    });

    const stage = await prisma.stage.create({
      data: { pipelineId: pipeline.id, ...data },
    });
    res.status(201).json(stage);
  } catch (e) {
    next(e);
  }
});

router.patch('/stages/:id', async (req, res, next) => {
  try {
    const data = stageSchema.partial().parse(req.body);
    const stage = await prisma.stage.findUnique({ where: { id: parseInt(req.params.id) }, include: { pipeline: true } });
    if (!stage) return res.status(404).json({ error: 'Stage not found' });
    if (req.user.role !== 'ADMIN' && stage.pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    // Handle order change
    if (data.order && data.order !== stage.order) {
      if (data.order > stage.order) {
        await prisma.stage.updateMany({
          where: { pipelineId: stage.pipelineId, order: { gt: stage.order, lte: data.order } },
          data: { order: { decrement: 1 } },
        });
      } else {
        await prisma.stage.updateMany({
          where: { pipelineId: stage.pipelineId, order: { gte: data.order, lt: stage.order } },
          data: { order: { increment: 1 } },
        });
      }
    }

    const updated = await prisma.stage.update({ where: { id: stage.id }, data });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.delete('/stages/:id', async (req, res, next) => {
  try {
    const stage = await prisma.stage.findUnique({ where: { id: parseInt(req.params.id) }, include: { pipeline: true, _count: { select: { entries: true } } } });
    if (!stage) return res.status(404).json({ error: 'Stage not found' });
    if (req.user.role !== 'ADMIN' && stage.pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });
    if (stage._count.entries > 0) return res.status(400).json({ error: 'Cannot delete stage with entries' });

    await prisma.stage.delete({ where: { id: stage.id } });
    // Reorder remaining
    await prisma.stage.updateMany({
      where: { pipelineId: stage.pipelineId, order: { gt: stage.order } },
      data: { order: { decrement: 1 } },
    });
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

// PIPELINE ENTRIES
router.get('/entries', async (req, res, next) => {
  try {
    const { pipelineId, stageId, contactId } = req.query;
    const where = {};
    if (pipelineId) where.pipelineId = pipelineId;
    if (stageId) where.stageId = parseInt(stageId);
    if (contactId) where.contactId = contactId;

    // Filter by user's pipelines
    if (req.user.role !== 'ADMIN') {
      const userPipelines = await prisma.pipeline.findMany({ where: { ownerId: req.user.id }, select: { id: true } });
      where.pipelineId = { in: userPipelines.map(p => p.id) };
    }

    const entries = await prisma.pipelineEntry.findMany({
      where,
      include: { contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, avatarUrl: true, company: true } }, stage: true, pipeline: true },
      orderBy: { movedAt: 'desc' },
    });
    res.json(entries);
  } catch (e) {
    next(e);
  }
});

router.post('/entries', async (req, res, next) => {
  try {
    const data = entrySchema.parse(req.body);

    const pipeline = await prisma.pipeline.findUnique({ where: { id: data.pipelineId } });
    if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });
    if (req.user.role !== 'ADMIN' && pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    const contact = await prisma.contact.findUnique({ where: { id: data.contactId } });
    if (!contact) return res.status(404).json({ error: 'Contact not found' });
    if (req.user.role === 'AGENT' && contact.ownerId !== req.user.id && contact.assigneeId !== req.user.id) {
      return res.status(403).json({ error: 'Access denied to this contact' });
    }

    // Check if contact already in pipeline
    const existing = await prisma.pipelineEntry.findUnique({ where: { pipelineId_contactId: { pipelineId: data.pipelineId, contactId: data.contactId } } });
    if (existing) return res.status(409).json({ error: 'Contact already in this pipeline' });

    const entry = await prisma.pipelineEntry.create({
      data: { ...data, expectedCloseDate: data.expectedCloseDate ? new Date(data.expectedCloseDate) : null, movedAt: new Date() },
      include: { contact: true, stage: true, pipeline: true },
    });

    await prisma.activity.create({
      data: {
        type: 'STAGE_CHANGE',
        subject: 'Contacto agregado a pipeline',
        description: `Agregado a "${pipeline.name}" en etapa "${entry.stage.name}"`,
        contactId: entry.contactId,
        userId: req.user.id,
      },
    });

    const orgId = pipeline.organizationId || req.user.organizationId;
    if (orgId) {
      const eventPayload = {
        pipelineId: entry.pipelineId,
        pipelineName: pipeline.name,
        entryId: entry.id,
        fromStage: null,
        toStage: entry.stage.name,
        stageId: entry.stageId,
        value: entry.value,
        contact: entry.contact,
      };
      dispatchOutgoingWebhook(orgId, 'STAGE_CHANGED', eventPayload);
      if (entry.stage?.isWon) {
        dispatchOutgoingWebhook(orgId, 'DEAL_WON', eventPayload);
      }
    }

    res.status(201).json(entry);
  } catch (e) {
    next(e);
  }
});

router.patch('/entries/:id/move', async (req, res, next) => {
  try {
    const { stageId } = moveEntrySchema.parse(req.body);
    const entry = await prisma.pipelineEntry.findUnique({ where: { id: req.params.id }, include: { stage: true, pipeline: true, contact: true } });
    if (!entry) return res.status(404).json({ error: 'Pipeline entry not found' });
    if (req.user.role !== 'ADMIN' && entry.pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    const newStage = await prisma.stage.findUnique({ where: { id: stageId } });
    if (!newStage) return res.status(404).json({ error: 'Stage not found' });
    if (newStage.pipelineId !== entry.pipelineId) return res.status(400).json({ error: 'Stage belongs to different pipeline' });

    const updated = await prisma.pipelineEntry.update({
      where: { id: req.params.id },
      data: { stageId, movedAt: new Date() },
      include: { contact: true, stage: true, pipeline: true },
    });

    await prisma.activity.create({
      data: {
        type: 'STAGE_CHANGE',
        subject: 'Etapa de pipeline actualizada',
        description: `Movido de "${entry.stage.name}" a "${newStage.name}"`,
        contactId: entry.contactId,
        userId: req.user.id,
      },
    });

    const orgId = entry.pipeline.organizationId || req.user.organizationId;
    if (orgId) {
      const eventPayload = {
        pipelineId: updated.pipelineId,
        pipelineName: updated.pipeline.name,
        entryId: updated.id,
        fromStage: entry.stage.name,
        toStage: newStage.name,
        stageId: newStage.id,
        value: updated.value,
        contact: updated.contact,
      };
      dispatchOutgoingWebhook(orgId, 'STAGE_CHANGED', eventPayload);
      if (newStage.isWon) {
        dispatchOutgoingWebhook(orgId, 'DEAL_WON', eventPayload);
      }
    }

    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.patch('/entries/:id', async (req, res, next) => {
  try {
    const data = entrySchema.partial().parse(req.body);
    const entry = await prisma.pipelineEntry.findUnique({ where: { id: req.params.id }, include: { pipeline: true } });
    if (!entry) return res.status(404).json({ error: 'Pipeline entry not found' });
    if (req.user.role !== 'ADMIN' && entry.pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    const updateData = { ...data };
    if (data.expectedCloseDate) updateData.expectedCloseDate = new Date(data.expectedCloseDate);

    const updated = await prisma.pipelineEntry.update({ where: { id: req.params.id }, data: updateData, include: { contact: true, stage: true, pipeline: true } });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.delete('/entries/:id', async (req, res, next) => {
  try {
    const entry = await prisma.pipelineEntry.findUnique({ where: { id: req.params.id }, include: { pipeline: true, contact: true } });
    if (!entry) return res.status(404).json({ error: 'Pipeline entry not found' });
    if (req.user.role !== 'ADMIN' && entry.pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    await prisma.pipelineEntry.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (e) {
    next(e);
  }
});

// Kanban view - grouped by stage
router.get('/pipelines/:id/kanban', async (req, res, next) => {
  try {
    const pipeline = await prisma.pipeline.findUnique({ where: { id: req.params.id }, include: { stages: { orderBy: { order: 'asc' } } } });
    if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });
    if (req.user.role !== 'ADMIN' && pipeline.ownerId !== req.user.id) return res.status(403).json({ error: 'Access denied' });

    const entries = await prisma.pipelineEntry.findMany({
      where: { pipelineId: pipeline.id },
      include: { contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, avatarUrl: true, company: true, status: true } }, stage: true },
      orderBy: { movedAt: 'desc' },
    });

    const kanban = pipeline.stages.map(stage => ({
      ...stage,
      entries: entries.filter(e => e.stageId === stage.id),
    }));

    res.json({ pipeline: { id: pipeline.id, name: pipeline.name }, stages: kanban });
  } catch (e) {
    next(e);
  }
});

export default router;