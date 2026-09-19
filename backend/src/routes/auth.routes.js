import { Router } from 'express';
import { z } from 'zod';
import { authenticateUser, generateToken, hashPassword } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

router.post('/register', async (req, res, next) => {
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
        role: 'AGENT',
      },
      select: { id: true, email: true, name: true, role: true },
    });

    const token = generateToken({ sub: user.id, email: user.email, role: user.role });
    res.status(201).json({ user, token });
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

router.get('/me', async (req, res, next) => {
  try {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'No token' });

    const { verifyToken } = await import('../lib/auth.js');
    const decoded = verifyToken(token);
    if (!decoded) return res.status(401).json({ error: 'Invalid token' });

    const user = await getUserById(decoded.sub || decoded.id);
    if (!user) return res.status(401).json({ error: 'User not found' });

    res.json({ user });
  } catch (e) {
    next(e);
  }
});

async function getUserById(id) {
  const { prisma } = await import('../lib/prisma.js');
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, role: true, avatarUrl: true, isActive: true },
  });
}

export default router;