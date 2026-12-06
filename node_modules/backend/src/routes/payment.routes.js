import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';
import { encryptSecret } from '../lib/crypto-vault.js';

const router = Router();
router.use(authMiddleware);

const paymentConfigSchema = z.object({
  allowPagoMovil: z.boolean().optional(),
  allowBinance: z.boolean().optional(),
  allowCashea: z.boolean().optional(),
  allowZelle: z.boolean().optional(),

  // Datos públicos
  pagoMovilData: z.string().optional().nullable(),
  zelleEmail: z.string().optional().nullable(),
  zelleBeneficiary: z.string().optional().nullable(),
  casheaStoreId: z.string().optional().nullable(),

  // Credenciales privadas para cifrar (AES-256-GCM)
  binanceApiKey: z.string().optional().nullable(),
  binanceSecretKey: z.string().optional().nullable(),
  casheaApiKey: z.string().optional().nullable(),
});

/**
 * Resuelve la organización activa del usuario autenticado
 */
async function resolveOrganization(userId, userOrgId) {
  if (userOrgId) {
    const org = await prisma.organization.findUnique({
      where: { id: userOrgId },
      include: { paymentConfig: true },
    });
    if (org) return org;
  }

  let org = await prisma.organization.findFirst({
    include: { paymentConfig: true },
  });

  if (!org) {
    org = await prisma.organization.create({
      data: {
        name: 'Meta CRM Pro',
        primaryColor: '#000000',
      },
      include: { paymentConfig: true },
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

/**
 * GET /api/organization/payments
 * Obtiene la configuración de pagos activa sin exponer claves secretas en texto plano
 */
router.get('/', async (req, res, next) => {
  try {
    const org = await resolveOrganization(req.user.id, req.user.organizationId);

    let config = org.paymentConfig;
    if (!config) {
      config = await prisma.paymentConfig.create({
        data: {
          organizationId: org.id,
          allowPagoMovil: false,
          allowBinance: false,
          allowCashea: false,
          allowZelle: false,
        },
      });
    }

    res.json({
      allowPagoMovil: config.allowPagoMovil,
      allowBinance: config.allowBinance,
      allowCashea: config.allowCashea,
      allowZelle: config.allowZelle,

      pagoMovilData: config.pagoMovilData || '',
      zelleEmail: config.zelleEmail || '',
      zelleBeneficiary: config.zelleBeneficiary || '',
      casheaStoreId: config.casheaStoreId || '',

      hasBinanceApiKey: Boolean(config.binanceApiKeyCipher),
      hasBinanceSecretKey: Boolean(config.binanceSecretKeyCipher),
      hasCasheaApiKey: Boolean(config.casheaApiKeyCipher),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/organization/payments
 * Guarda o actualiza los métodos de cobro, aplicando cifrado AES-256-GCM para secretos de Binance y Cashea
 */
router.post('/', requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const data = paymentConfigSchema.parse(req.body);
    const org = await resolveOrganization(req.user.id, req.user.organizationId);

    const updatePayload = {};

    if (data.allowPagoMovil !== undefined) updatePayload.allowPagoMovil = data.allowPagoMovil;
    if (data.allowBinance !== undefined) updatePayload.allowBinance = data.allowBinance;
    if (data.allowCashea !== undefined) updatePayload.allowCashea = data.allowCashea;
    if (data.allowZelle !== undefined) updatePayload.allowZelle = data.allowZelle;

    if (data.pagoMovilData !== undefined) updatePayload.pagoMovilData = data.pagoMovilData;
    if (data.zelleEmail !== undefined) updatePayload.zelleEmail = data.zelleEmail;
    if (data.zelleBeneficiary !== undefined) updatePayload.zelleBeneficiary = data.zelleBeneficiary;
    if (data.casheaStoreId !== undefined) updatePayload.casheaStoreId = data.casheaStoreId;

    // Cifrado de credenciales sensibles con AES-256-GCM
    if (data.binanceApiKey && data.binanceApiKey.trim()) {
      updatePayload.binanceApiKeyCipher = encryptSecret(data.binanceApiKey.trim());
    }
    if (data.binanceSecretKey && data.binanceSecretKey.trim()) {
      updatePayload.binanceSecretKeyCipher = encryptSecret(data.binanceSecretKey.trim());
    }
    if (data.casheaApiKey && data.casheaApiKey.trim()) {
      updatePayload.casheaApiKeyCipher = encryptSecret(data.casheaApiKey.trim());
    }

    const savedConfig = await prisma.paymentConfig.upsert({
      where: { organizationId: org.id },
      create: {
        organizationId: org.id,
        allowPagoMovil: data.allowPagoMovil ?? false,
        allowBinance: data.allowBinance ?? false,
        allowCashea: data.allowCashea ?? false,
        allowZelle: data.allowZelle ?? false,
        ...updatePayload,
      },
      update: updatePayload,
    });

    res.json({
      success: true,
      allowPagoMovil: savedConfig.allowPagoMovil,
      allowBinance: savedConfig.allowBinance,
      allowCashea: savedConfig.allowCashea,
      allowZelle: savedConfig.allowZelle,

      pagoMovilData: savedConfig.pagoMovilData,
      zelleEmail: savedConfig.zelleEmail,
      zelleBeneficiary: savedConfig.zelleBeneficiary,
      casheaStoreId: savedConfig.casheaStoreId,

      hasBinanceApiKey: Boolean(savedConfig.binanceApiKeyCipher),
      hasBinanceSecretKey: Boolean(savedConfig.binanceSecretKeyCipher),
      hasCasheaApiKey: Boolean(savedConfig.casheaApiKeyCipher),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
