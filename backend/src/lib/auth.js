import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { prisma } from './prisma.js';

// Fail fast: never fall back to a hardcoded/known secret. A weak or
// predictable JWT_SECRET lets anyone forge valid auth tokens.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error(
    'JWT_SECRET is missing or too short (minimum 32 characters). ' +
    'Set a strong random value, e.g.: node -e "console.log(require(\"crypto\").randomBytes(32).toString(\"base64\"))"'
  );
}

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);

export async function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

export function generateToken(payload) {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
    algorithm: 'HS256',
  });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET, {
      algorithms: ['HS256'],
    });
  } catch {
    return null;
  }
}

export async function authenticateUser(email, password) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) return null;

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) return null;

  return user;
}

// In-memory cache for user lookups to relieve database pressure during bursts
const userCache = new Map();
const USER_CACHE_TTL_MS = 30 * 1000; // 30 seconds

export async function getUserById(id) {
  const cached = userCache.get(id);
  if (cached && (Date.now() - cached.timestamp < USER_CACHE_TTL_MS)) {
    return cached.user;
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, name: true, role: true, avatarUrl: true, isActive: true, organizationId: true },
  });

  if (user) {
    userCache.set(id, { user, timestamp: Date.now() });
  } else {
    userCache.delete(id);
  }

  return user;
}

export function invalidateUserCache(id) {
  if (id) {
    userCache.delete(id);
  } else {
    userCache.clear();
  }
}

export function extractTokenFromHeader(authHeader) {
  if (!authHeader?.startsWith('Bearer ')) return null;
  return authHeader.slice(7);
}
