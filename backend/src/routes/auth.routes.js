import { Router } from 'express';
import { z } from 'zod';
import { authenticateUser, generateToken, hashPassword } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).max(100).optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'AGENT']).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

// Account creation is admin-only: an open, unauthenticated /register endpoint
// lets anyone mint themselves a CRM account (by default with write access to
// every contact/conversation). Only an authenticated ADMIN may create new
// users now; the initial admin account is created by prisma/seed.js.
router.post('/register', authMiddleware, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const passwordHash = await hashPassword(data.password);
    const user = await prisma.user.create({
      data: {
        email: data.email,
        passwordHash,
        name: data.name,
        role: data.role || 'AGENT',
      },
      select: { id: true, email: true, name: true, role: true },
    });

    // Note: this no longer logs the created user in (it's an admin action
    // creating an account for someone else), so we don't return a token.
    res.status(201).json({ user });
  } catch (e) {
    next(e);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);

    const user = await authenticateUser(data.email, data.password);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = generateToken({ sub: user.id, email: user.email, role: user.role });
    res.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role, avatarUrl: user.avatarUrl },
      token,
    });
  } catch (e) {
    next(e);
  }
});

router.get('/me', authMiddleware, (req, res) => {
  res.json({ user: req.user });
});

export default router;