import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { decryptSecret } from './crypto-vault.js';

export const SUPPORTED_WEBHOOK_EVENTS = ['LEAD_CREATED', 'STAGE_CHANGED', 'DEAL_WON'];

/**
 * Ejecuta la petición HTTP POST hacia la URL de webhook saliente (ej. n8n)
 * con firma HMAC-SHA256 en el header X-CRM-Signature y timeout estricto de 5 segundos.
 */
async function postWebhookPayload({ url, secret, eventName, organizationId, data }) {
  const payloadObj = {
    event: eventName,
    timestamp: new Date().toISOString(),
    organizationId,
    data,
  };

  const rawBody = JSON.stringify(payloadObj);
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'Meta-CRM-Webhook/1.0',
    'X-CRM-Event': eventName,
  };

  if (secret) {
    const signature = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');
    headers['X-CRM-Signature'] = `sha256=${signature}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);
  const startedAt = Date.now();

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: rawBody,
      signal: controller.signal,
    });

    const durationMs = Date.now() - startedAt;
    const responseText = await response.text().catch(() => '');

    return {
      ok: response.ok,
      statusCode: response.status,
      statusText: response.statusText,
      responseBody: responseText.slice(0, 500),
      durationMs,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Envía un evento de webhook saliente de manera totalmente asíncrona (setImmediate)
 * para no bloquear ni ralentizar las operaciones principales del CRM.
 *
 * @param {string} organizationId
 * @param {'LEAD_CREATED' | 'STAGE_CHANGED' | 'DEAL_WON'} eventName
 * @param {Object} data
 */
export function dispatchOutgoingWebhook(organizationId, eventName, data) {
  if (!organizationId || !eventName) return;

  setImmediate(async () => {
    try {
      const integration = await prisma.webhookIntegration.findUnique({
        where: { organizationId },
      });

      if (!integration || !integration.isWebhookActive || !integration.outgoingWebhookUrl) {
        return;
      }

      const activeEvents = Array.isArray(integration.webhookEvents)
        ? integration.webhookEvents
        : SUPPORTED_WEBHOOK_EVENTS;

      if (!activeEvents.includes(eventName)) {
        return;
      }

      const secret = integration.outgoingWebhookSecretCipher
        ? decryptSecret(integration.outgoingWebhookSecretCipher)
        : null;

      const result = await postWebhookPayload({
        url: integration.outgoingWebhookUrl,
        secret,
        eventName,
        organizationId,
        data,
      });

      if (!result.ok) {
        console.warn(
          `[Outgoing Webhook] Org ${organizationId} (${eventName}) respondió HTTP ${result.statusCode}: ${result.responseBody}`
        );
      }
    } catch (err) {
      const reason = err.name === 'AbortError' ? 'Timeout (5s excedidos)' : err.message;
      console.error(`[Outgoing Webhook] Error enviando ${eventName} para org ${organizationId}: ${reason}`);
    }
  });
}

/**
 * Envía un evento de prueba síncrono (TEST_EVENT) hacia la URL de n8n configurada
 * para validar conectividad y firma HMAC desde el panel de Configuración.
 */
export async function sendTestOutgoingWebhook(organizationId, overrides = {}) {
  const integration = await prisma.webhookIntegration.findUnique({
    where: { organizationId },
  });

  const targetUrl = overrides.outgoingWebhookUrl?.trim() || integration?.outgoingWebhookUrl;
  if (!targetUrl) {
    return {
      ok: false,
      statusCode: 0,
      error: 'No hay una URL de Webhook saliente configurada.',
    };
  }

  let secret = null;
  if (overrides.outgoingWebhookSecret) {
    secret = overrides.outgoingWebhookSecret;
  } else if (integration?.outgoingWebhookSecretCipher) {
    secret = decryptSecret(integration.outgoingWebhookSecretCipher);
  }

  try {
    const result = await postWebhookPayload({
      url: targetUrl,
      secret,
      eventName: 'TEST_EVENT',
      organizationId,
      data: {
        message: 'Prueba de conexión exitosa desde Meta CRM Pro hacia n8n.',
        sampleLead: {
          firstName: 'María',
          lastName: 'González',
          phone: '584121234567',
          email: 'maria.prueba@empresa.com',
          stage: 'Nuevo Lead',
        },
      },
    });

    return result;
  } catch (err) {
    return {
      ok: false,
      statusCode: 0,
      error: err.name === 'AbortError' ? 'Tiempo de espera agotado (5000 ms)' : err.message,
    };
  }
}
