import 'dotenv/config';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import metaRoutes from './routes/meta.routes.js';
import waRoutes from './routes/whatsapp.routes.js';
import igRoutes from './routes/instagram.routes.js';
import authRoutes from './routes/auth.routes.js';
import contactsRoutes from './routes/contacts.routes.js';
import conversationsRoutes from './routes/conversations.routes.js';
import pipelineRoutes from './routes/pipeline.routes.js';
import messagesRoutes from './routes/messages.routes.js';
import activitiesRoutes from './routes/activities.routes.js';
import tagsRoutes from './routes/tags.routes.js';
import organizationRoutes from './routes/organization.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import assistantRoutes from './routes/assistant.routes.js';
import billingRoutes from './routes/billing.routes.js';
import campaignsRoutes from './routes/campaigns.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import { publicFormsRouter, privateFormsRouter } from './routes/forms.routes.js';
import metaComplianceRoutes from './routes/meta-compliance.routes.js';
import webhooksN8nRoutes from './routes/webhooks-n8n.routes.js';
import webhookSettingsRoutes from './routes/webhook-settings.routes.js';
import {
  emailSettingsRouter,
  emailsRouter,
  contactEmailsRouter,
  quotesRouter,
} from './routes/quotes-email.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import { onboardingRouter, quickRepliesRouter } from './routes/onboarding-replies.routes.js';
import { authMiddleware } from './middleware/auth.middleware.js';
import { requireActiveSubscription } from './middleware/subscription.middleware.js';
import { errorHandler, notFound } from './middleware/error.middleware.js';
import { prisma } from './lib/prisma.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();

// Necesario detrás de proxies inversos (Railway, Cloudflare, Nginx) para rate-limiting e HTTPS
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

const allowedOrigins = (
  process.env.APP_URL ||
  process.env.PUBLIC_APP_URL ||
  process.env.CLIENT_URL ||
  'http://localhost:5173'
)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Permitir peticiones same-origin o herramientas sin Origin (webhooks Meta, curl, healthchecks)
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);

// Capture the exact raw request body bytes alongside normal JSON parsing.
// Meta webhook signature verification (X-Hub-Signature-256) must be computed
// over the raw, unmodified bytes Meta sent — not a re-serialized copy — or
// valid signatures will fail to match.
app.use(express.json({
  limit: '5mb',
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  },
}));
app.use(morgan('dev'));

// Servir archivos subidos de Marca Blanca (logos, favicons)
const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));

// Rate limiting. Applied globally (generous) plus a stricter limiter on the
// auth endpoints, which are the most attractive brute-force/credential-
// stuffing target.
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts, please try again later.' },
});

app.use('/api', globalLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

app.get(['/health', '/api/health'], (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

// Public routes (login/me are public; register is admin-only — see auth.routes.js)
app.use('/api/auth', authRoutes);
app.use('/api/public/forms', publicFormsRouter);
app.use('/api/public/meta', metaComplianceRoutes);
app.use('/api/webhooks/n8n', webhooksN8nRoutes);

// Public White-Label branding lookup (for Login screen)
app.get('/api/public/branding', async (req, res) => {
  try {
    const org = await prisma.organization.findFirst({
      orderBy: { createdAt: 'asc' },
      select: {
        name: true,
        brandName: true,
        logoUrl: true,
        faviconUrl: true,
        primaryColor: true,
        secondaryColor: true,
        accentColor: true,
      },
    });
    res.json(
      org || {
        name: 'Meta CRM Pro',
        brandName: 'Meta CRM Pro',
        logoUrl: null,
        faviconUrl: null,
        primaryColor: '#2563EB',
        secondaryColor: '#4F46E5',
        accentColor: '#0EA5E9',
      }
    );
  } catch {
    res.json({
      name: 'Meta CRM Pro',
      brandName: 'Meta CRM Pro',
      logoUrl: null,
      faviconUrl: null,
      primaryColor: '#2563EB',
      secondaryColor: '#4F46E5',
      accentColor: '#0EA5E9',
    });
  }
});

// Billing & Subscription routes (always accessible to authenticated users)
app.use('/api/billing', billingRoutes);

// Protected CRM operational routes (guarded by active subscription)
app.use('/api/contacts', requireActiveSubscription, contactsRoutes);
app.use('/api/conversations', requireActiveSubscription, conversationsRoutes);
app.use('/api/pipeline', requireActiveSubscription, pipelineRoutes);
app.use('/api/messages', requireActiveSubscription, messagesRoutes);
app.use('/api/activities', requireActiveSubscription, activitiesRoutes);
app.use('/api/tags', requireActiveSubscription, tagsRoutes);
app.use('/api/campaigns', requireActiveSubscription, campaignsRoutes);
app.use('/api/analytics', requireActiveSubscription, analyticsRoutes);
app.use('/api/forms', requireActiveSubscription, privateFormsRouter);

// Correos corporativos (SMTP) y Cotizaciones. authMiddleware va primero para que
// requireActiveSubscription evalúe la suscripción de la organización del usuario.
app.use('/api/contacts/:contactId/emails', authMiddleware, requireActiveSubscription, contactEmailsRouter);
app.use('/api/emails', authMiddleware, requireActiveSubscription, emailsRouter);
app.use('/api/quotes', authMiddleware, requireActiveSubscription, quotesRouter);
app.use('/api/tasks', authMiddleware, requireActiveSubscription, tasksRoutes);
app.use('/api/quick-replies', authMiddleware, requireActiveSubscription, quickRepliesRouter);

// Organization, Settings & Assistant routes
app.use('/api/organization/payments', paymentRoutes);
app.use('/api/organization', authMiddleware, onboardingRouter);
app.use('/api/organization', organizationRoutes);
app.use('/api/settings/webhooks', webhookSettingsRoutes);
app.use('/api/settings/email', emailSettingsRouter);
app.use('/api/assistant', assistantRoutes);

// Meta API routes (existing)
app.use('/api/meta', metaRoutes);
app.use('/api/whatsapp', waRoutes);
app.use('/api/instagram', igRoutes);

// Unificación Backend + Frontend en Producción (sirve frontend/dist cuando NODE_ENV === 'production')
const frontendDist = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (process.env.NODE_ENV === 'production') {
  if (fs.existsSync(frontendDist)) {
    app.use(
      express.static(frontendDist, {
        maxAge: '1y',
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );

    // Catch-all para rutas SPA de React Router (/dashboard, /analytics, /f/:slug, /privacidad, /terminos, etc.)
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        return next();
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(path.join(frontendDist, 'index.html'));
    });
    console.log(`[server] Serving unified production frontend from ${frontendDist}`);
  } else {
    console.warn(`[server] NODE_ENV=production pero no se encontró ${frontendDist}`);
  }
}

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5001;

const execAsync = promisify(exec);

async function autoSyncDatabase() {
  if (!process.env.DATABASE_URL) {
    console.log('[database] DATABASE_URL no configurada localmente. Omitiendo migración automática.');
    return;
  }
  try {
    console.log('[database] Sincronizando esquema de base de datos en Render / Railway / Docker...');
    const { stdout } = await execAsync('npx prisma@5.22.0 db push --schema=./prisma/schema.prisma --accept-data-loss', {
      cwd: path.join(__dirname, '..'),
    });
    console.log('[database] Estado de migración:', stdout.trim().split('\n')[0]);
  } catch (err) {
    console.warn('[database] Aviso de sincronización de tablas:', err.message);
  }
}

const server = app.listen(PORT, async () => {
  console.log(`Backend running on http://localhost:${PORT}`);
  await autoSyncDatabase();
});

// Graceful shutdown: close HTTP server and disconnect Prisma pool on SIGTERM/SIGINT
const gracefulShutdown = async (signal) => {
  console.log(`[server] ${signal} received. Closing HTTP server & Prisma pool...`);
  server.close(async () => {
    console.log('[server] HTTP server closed.');
    try {
      await prisma.$disconnect();
      console.log('[prisma] Database pool disconnected cleanly.');
    } catch (err) {
      console.error('[prisma] Error disconnecting pool:', err);
    }
    process.exit(0);
  });

  // Force close if lingering connections keep process open for > 10s
  setTimeout(() => {
    console.error('[server] Could not close connections in time, forcefully shutting down');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
