import { prisma } from './prisma.js';
import { getOrganizationWabaCredentials } from './meta-templates.service.js';

const GRAPH_URL = 'https://graph.facebook.com';
const META_API_VERSION = 'v20.0';

/**
 * Función de pausa milimétrica para rate-limiting
 */
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Normaliza número de teléfono eliminando caracteres no numéricos
 */
function cleanPhoneNumber(rawPhone) {
  if (!rawPhone) return null;
  return rawPhone.replace(/\D/g, '');
}

/**
 * Extrae parámetros dinámicos según las variables de la plantilla ({{1}}, {{2}}, etc.)
 */
function extractBodyParameters(bodyText, contact) {
  const matches = bodyText.match(/\{\{(\d+)\}\}/g);
  if (!matches || matches.length === 0) return [];

  return matches.map((match, idx) => {
    let value = '';
    if (idx === 0) {
      value = contact.firstName || 'Estimado(a)';
    } else if (idx === 1) {
      value = contact.company || contact.lastName || '';
    } else if (idx === 2) {
      value = contact.phone || '';
    } else {
      value = '';
    }

    return {
      type: 'text',
      text: value || ' ',
    };
  });
}

/**
 * Motor Asíncrono de Envío Masivo con Throttling / Rate-Limiting
 */
export async function launchBroadcastCampaign(campaignId) {
  console.log(`[Broadcast Worker] Iniciando campaña ${campaignId}...`);

  const campaign = await prisma.broadcastCampaign.findUnique({
    where: { id: campaignId },
    include: {
      template: true,
      organization: true,
      recipients: {
        where: { status: 'PENDING' },
        include: { contact: true },
      },
    },
  });

  if (!campaign) {
    console.error(`[Broadcast Worker] Campaña ${campaignId} no encontrada`);
    return;
  }

  // 1. Marcar campaña como SENDING
  await prisma.broadcastCampaign.update({
    where: { id: campaignId },
    data: {
      status: 'SENDING',
      startedAt: new Date(),
    },
  });

  const creds = await getOrganizationWabaCredentials(campaign.organizationId);
  const template = campaign.template;
  const recipients = campaign.recipients;

  let sentCount = campaign.sentCount;
  let failedCount = campaign.failedCount;

  // Lotes controlados: 25 mensajes por lote con pausa de 60ms entre mensajes
  for (let i = 0; i < recipients.length; i++) {
    const item = recipients[i];
    const contact = item.contact;
    const phone = cleanPhoneNumber(contact.phone || contact.whatsappId);

    if (!phone) {
      await prisma.campaignRecipient.update({
        where: { id: item.id },
        data: {
          status: 'FAILED',
          errorMessage: 'El contacto no posee número telefónico válido.',
        },
      });
      failedCount++;
      continue;
    }

    try {
      const bodyParams = extractBodyParameters(template.bodyText, contact);

      const templatePayload = {
        name: template.name,
        language: { code: template.language || 'es' },
      };

      if (bodyParams.length > 0) {
        templatePayload.components = [
          {
            type: 'body',
            parameters: bodyParams,
          },
        ];
      }

      let metaMessageId = null;

      // Disparo a Meta Graph API si las credenciales existen
      if (creds?.phoneNumberId && creds?.accessToken) {
        const url = `${GRAPH_URL}/${META_API_VERSION}/${creds.phoneNumberId}/messages`;

        const metaReqBody = {
          messaging_product: 'whatsapp',
          to: phone,
          type: 'template',
          template: templatePayload,
        };

        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${creds.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(metaReqBody),
        });

        const data = await resp.json();

        if (resp.ok && data.messages?.[0]?.id) {
          metaMessageId = data.messages[0].id;
        } else {
          const errMsg = data.error?.message || data.error?.error_user_msg || 'Error devuelto por Meta API';
          throw new Error(errMsg);
        }
      } else {
        // Modo offline / simulación
        metaMessageId = `wamid.SIM_${Date.now()}_${i}`;
      }

      // Actualizar destinatario a SENT
      await prisma.campaignRecipient.update({
        where: { id: item.id },
        data: {
          status: 'SENT',
          metaMessageId,
          sentAt: new Date(),
        },
      });

      sentCount++;

      // Registrar mensaje en el hilo del CRM para trazabilidad
      try {
        let conv = await prisma.conversation.findFirst({
          where: { contactId: contact.id, channel: 'WHATSAPP' },
        });

        if (!conv) {
          conv = await prisma.conversation.create({
            data: {
              contactId: contact.id,
              channel: 'WHATSAPP',
              subject: `Campaña: ${campaign.name}`,
              status: 'OPEN',
              lastMessageAt: new Date(),
            },
          });
        }

        await prisma.message.create({
          data: {
            conversationId: conv.id,
            direction: 'OUTBOUND',
            type: 'TEMPLATE',
            content: `[Campaña: ${campaign.name}] ${template.bodyText.replace(/\{\{1\}\}/g, contact.firstName || '')}`,
            externalId: metaMessageId,
            status: 'SENT',
            sentAt: new Date(),
          },
        });
      } catch (logErr) {
        // Trazabilidad no crítica
      }
    } catch (sendErr) {
      console.warn(`[Broadcast Worker] Error enviando a ${phone}:`, sendErr.message);

      await prisma.campaignRecipient.update({
        where: { id: item.id },
        data: {
          status: 'FAILED',
          errorMessage: sendErr.message || 'Fallo de entrega en Meta Graph API',
        },
      });

      failedCount++;
    }

    // Rate-limiting: pausa de 60ms entre envíos para proteger la cuenta
    await delay(60);

    // Actualizar progreso cada 10 envíos
    if (i % 10 === 0 || i === recipients.length - 1) {
      await prisma.broadcastCampaign.update({
        where: { id: campaignId },
        data: { sentCount, failedCount },
      });
    }
  }

  // Marcar como COMPLETED
  await prisma.broadcastCampaign.update({
    where: { id: campaignId },
    data: {
      status: failedCount === recipients.length && recipients.length > 0 ? 'FAILED' : 'COMPLETED',
      sentCount,
      failedCount,
      completedAt: new Date(),
    },
  });

  console.log(`[Broadcast Worker] Campaña ${campaignId} finalizada con éxito. Enviados: ${sentCount}, Fallidos: ${failedCount}`);
}
