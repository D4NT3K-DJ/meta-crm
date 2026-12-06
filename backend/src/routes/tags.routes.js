import { Router } from 'express';
import { z } from 'zod';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { prisma } from '../lib/prisma.js';

const router = Router();
router.use(authMiddleware);

const tagSchema = z.object({
  name: z.string().min(1).max(50),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

router.get('/', async (req, res, next) => {
  try {
    const tags = await prisma.tag.findMany({
      include: { _count: { select: { contacts: true } } },
      orderBy: { name: 'asc' },
    });
    res.json(tags);
  } catch (e) {
    next(e);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = tagSchema.parse(req.body);
    const tag = await prisma.tag.create({ data: { ...data, color: data.color || '#6366F1' } });
    res.status(201).json(tag);
  } catch (e) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Tag name already exists' });
    next(e);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = tagSchema.partial().parse(req.body);
    const tag = await prisma.tag.update({ where: { id: req.params.id }, data });
    res.json(tag);
  } catch (e) {
    if (e.code === 'P2002') return res.status(409).json({ error: 'Tag name already exists' });
    if (e.code === 'P2025') return res.status(404).json({ error: 'Tag not found' });
    next(e);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await prisma.tag.delete({ where: { id: req.params.id } });
    res.status(204).send();
  } catch (e) {
    if (e.code === 'P2025') return res.status(404).json({ error: 'Tag not found' });
    next(e);
  }
});

export default router;