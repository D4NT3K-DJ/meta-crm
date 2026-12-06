import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';
import { encryptSecret } from '../lib/crypto-vault.js';
import paymentRoutes from './payment.routes.js';

const router = Router();
router.use(authMiddleware);
router.use('/payments', paymentRoutes);

const orgSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  logoUrl: z.string().url().or(z.literal('')).nullable().optional(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
});

const integrationSchema = z.object({
  metaAppId: z.string().optional().nullable(),
  metaAppSecret: z.string().optional().nullable(),
  waPhoneNumberId: z.string().optional().nullable(),
  wabaId: z.string().optional().nullable(),
  waAccessToken: z.string().optional().nullable(),
  webhookVerifyToken: z.string().optional().nullable(),
});

const aiConfigSchema = z.object({
  aiProvider: z.enum(['GEMINI', 'META_MUSE', 'OPENAI', 'CLAUDE', 'CUSTOM']).optional(),
  apiKey: z.string().optional(),
  systemPrompt: z.string().min(1).optional(),
  knowledgeBase: z.unknown().optional(),
  isActive: z.boolean().optional(),
});

async function resolveOrganization(userId, userOrgId) {
  if (userOrgId) {
    const org = await prisma.organization.findUnique({
      where: { id: userOrgId },
      include: { aiConfig: true },
    });
    if (org) return org;
  }

  let org = await prisma.organization.findFirst({
    include: { aiConfig: true },
  });

  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: 'Meta CRM Pro',
        primaryColor: '#000000',
        aiConfig: {
          create: {
            aiProvider: 'GEMINI',
            systemPrompt: 'Eres un asistente ejecutivo de ventas y soporte de atención al cliente de alto nivel.',
            isActive: true,
          },
        },
      },
      include: { aiConfig: true },
    });
  }

  if (userId) {
    await prisma.user.update({
      where: { id: userId },
      data: { organizationId: org.id },
    }).catch(() => {});
  }

  return org;
}

// 1. Get branding
router.get('/', async (req, res, next) => {
  try {
    const org = await resolveOrganization(req.user.id, req.user.organizationId);
    res.json({
      id: org.id,
      name: org.name,
      logoUrl: org.logoUrl,
      primaryColor: org.primaryColor,
    });
  } catch (e) {
    next(e);
  }
});

// 2. Update branding (Admin / Manager)
router.patch('/', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const data = orgSchema.parse(req.body);
    const org = await resolveOrganization(req.user.id, req.user.organizationId);

    const updated = await prisma.organization.update({
      where: { id: org.id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl || null } : {}),
        ...(data.primaryColor ? { primaryColor: data.primaryColor } : {}),
      },
    });

    res.json(updated);
  } catch (e) {
    next(e);
  }
});

// 3. Get Meta integration config (Admin only)
router.get('/integration', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const org = await resolveOrganization(req.user.id, req.user.organizationId);
    res.json({
      metaAppId: org.metaAppId || '',
      waPhoneNumberId: org.waPhoneNumberId || '',
      wabaId: org.wabaId || '',
      webhookVerifyToken: org.webhookVerifyToken || '',
      hasMetaAppSecret: Boolean(org.metaAppSecret),
      hasWaAccessToken: Boolean(org.waAccessToken),
    });
  } catch (e) {
    next(e);
  }
});

// 4. Update Meta integration config (Admin only, encrypted secrets)
router.post('/integration', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const data = integrationSchema.parse(req.body);
    const org = await resolveOrganization(req.user.id, req.user.organizationId);

    const updateData = {
      ...(data.metaAppId !== undefined ? { metaAppId: data.metaAppId } : {}),
      ...(data.waPhoneNumberId !== undefined ? { waPhoneNumberId: data.waPhoneNumberId } : {}),
      ...(data.wabaId !== undefined ? { wabaId: data.wabaId } : {}),
      ...(data.webhookVerifyToken !== undefined ? { webhookVerifyToken: data.webhookVerifyToken } : {}),
    };

    if (data.metaAppSecret) {
      updateData.metaAppSecret = encryptSecret(data.metaAppSecret);
    }
    if (data.waAccessToken) {
      updateData.waAccessToken = encryptSecret(data.waAccessToken);
    }

    const updated = await prisma.organization.update({
      where: { id: org.id },
      data: updateData,
    });

    res.json({
      success: true,
      metaAppId: updated.metaAppId,
      waPhoneNumberId: updated.waPhoneNumberId,
      wabaId: updated.wabaId,
      webhookVerifyToken: updated.webhookVerifyToken,
      hasMetaAppSecret: Boolean(updated.metaAppSecret),
      hasWaAccessToken: Boolean(updated.waAccessToken),
    });
  } catch (e) {
    next(e);
  }
});

// 5. Get AI Config (Admin only)
router.get('/ai', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const org = await resolveOrganization(req.user.id, req.user.organizationId);
    let aiConfig = org.aiConfig;

    if (!aiConfig) {
      aiConfig = await prisma.aiConfig.create({
        data: {
          organizationId: org.id,
          aiProvider: 'GEMINI',
          systemPrompt: 'Eres un asistente ejecutivo de ventas y soporte de atención al cliente de alto nivel.',
          isActive: true,
        },
      });
    }

    res.json({
      aiProvider: aiConfig.aiProvider,
      systemPrompt: aiConfig.systemPrompt,
      knowledgeBase: aiConfig.knowledgeBase || {},
      isActive: aiConfig.isActive,
      hasApiKey: Boolean(aiConfig.apiKeyCipher),
    });
  } catch (e) {
    next(e);
  }
});

// 6. Update AI Config (Admin only)
router.post('/ai', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const data = aiConfigSchema.parse(req.body);
    const org = await resolveOrganization(req.user.id, req.user.organizationId);

    const updateData = {
      ...(data.aiProvider ? { aiProvider: data.aiProvider } : {}),
      ...(data.systemPrompt ? { systemPrompt: data.systemPrompt } : {}),
      ...(data.knowledgeBase !== undefined ? { knowledgeBase: data.knowledgeBase } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    };

    if (data.apiKey) {
      updateData.apiKeyCipher = encryptSecret(data.apiKey);
    }

    const saved = await prisma.aiConfig.upsert({
      where: { organizationId: org.id },
      create: {
        organizationId: org.id,
        aiProvider: data.aiProvider || 'GEMINI',
        systemPrompt: data.systemPrompt || 'Asistente de ventas',
        ...updateData,
      },
      update: updateData,
    });

    res.json({
      success: true,
      aiProvider: saved.aiProvider,
      systemPrompt: saved.systemPrompt,
      knowledgeBase: saved.knowledgeBase,
      isActive: saved.isActive,
      hasApiKey: Boolean(saved.apiKeyCipher),
    });
  } catch (e) {
    next(e);
  }
});

export default router;
