import { Router } from 'express';
import { prisma } from '../lib/prisma.js';

const router = Router();

const GRAPH_URL = 'https://graph.facebook.com';
const WHATSAPP_API_VERSION = 'v20.0';

/**
 * Verify webhook subscription (GET). Required by the WhatsApp/Meta webhook setup.
 */
router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

/**
 * Normalize WhatsApp phone number to standard format
 */
function normalizePhone(waId) {
  // waId comes as e.g. "5215512345678" (country code + number without +)
  // Ensure it has + prefix for storage
  return `+${waId}`;
}

/**
 * Extract contact name from WhatsApp profile
 */
function extractContactName(profile) {
  if (!profile) return { firstName: 'Contacto', lastName: 'WhatsApp' };
  const name = profile.name || 'Contacto WhatsApp';
  const parts = name.trim().split(' ');
  return {
    firstName: parts[0] || 'Contacto',
    lastName: parts.slice(1).join(' ') || 'WhatsApp',
  };
}

/**
 * Find or create contact from WhatsApp data
 */
async function findOrCreateContact(waId, profile, phoneNumberId) {
  const phone = normalizePhone(waId);
  const { firstName, lastName } = extractContactName(profile);

  // Try to find by whatsappId first
  let contact = await prisma.contact.findUnique({
    where: { whatsappId: waId },
    include: { pipelineEntries: { include: { stage: true } } },
  });

  if (contact) {
    // Update profile info if changed
    const updateData = {};
    if (profile?.name && `${contact.firstName} ${contact.lastName || ''}`.trim() !== profile.name.trim()) {
      updateData.firstName = firstName;
      updateData.lastName = lastName;
    }
    if (profile?.avatar_url && contact.avatarUrl !== profile.avatar_url) {
      updateData.avatarUrl = profile.avatar_url;
    }
    if (Object.keys(updateData).length > 0) {
      contact = await prisma.contact.update({
        where: { id: contact.id },
        data: { ...updateData, lastContactAt: new Date() },
        include: { pipelineEntries: { include: { stage: true } } },
      });
    }
    return contact;
  }

  // Try to find by phone number
  contact = await prisma.contact.findUnique({
    where: { phone },
    include: { pipelineEntries: { include: { stage: true } } },
  });

  if (contact) {
    // Link WhatsApp ID
    contact = await prisma.contact.update({
      where: { id: contact.id },
      data: { whatsappId: waId, source: 'WHATSAPP', lastContactAt: new Date() },
      include: { pipelineEntries: { include: { stage: true } } },
    });
    return contact;
  }

  // Create new contact
  contact = await prisma.contact.create({
    data: {
      firstName,
      lastName,
      phone,
      whatsappId: waId,
      source: 'WHATSAPP',
      status: 'LEAD',
      avatarUrl: profile?.avatar_url,
      lastContactAt: new Date(),
    },
    include: { pipelineEntries: { include: { stage: true } } },
  });

  // Create activity
  await prisma.activity.create({
    data: {
      type: 'CONTACT_CREATED',
      subject: 'Nuevo contacto desde WhatsApp',
      description: `Contacto creado automáticamente desde mensaje entrante`,
      contactId: contact.id,
      userId: contact.ownerId || await getDefaultUserId(),
    },
  });

  return contact;
}

async function getDefaultUserId() {
  const user = await prisma.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } });
  return user?.id;
}

/**
 * Find or create conversation for a contact
 */
async function findOrCreateConversation(contactId, waMessageId, channel = 'WHATSAPP') {
  // Try to find open conversation for this contact
  let conversation = await prisma.conversation.findFirst({
    where: {
      contactId,
      channel,
      status: { in: ['OPEN', 'PENDING'] },
    },
    orderBy: { lastMessageAt: 'desc' },
  });

  if (conversation) {
    return conversation;
  }

  // Create new conversation
  conversation = await prisma.conversation.create({
    data: {
      channel,
      externalId: waMessageId,
      subject: 'Conversación WhatsApp',
      status: 'OPEN',
      priority: 'NORMAL',
      contactId,
      lastMessageAt: new Date(),
    },
    include: { contact: true, assignee: true },
  });

  // Create activity
  await prisma.activity.create({
    data: {
      type: 'WHATSAPP_MESSAGE',
      subject: 'Nueva conversación de WhatsApp',
      conversationId: conversation.id,
      contactId,
      userId: conversation.assigneeId || await getDefaultUserId(),
    },
  });

  return conversation;
}

/**
 * Create message from WhatsApp webhook payload
 */
async function createMessageFromWebhook(conversationId, contactId, msg, direction) {
  const messageType = mapMessageType(msg.type);
  const content = extractMessageContent(msg);
  const mediaUrl = extractMediaUrl(msg);
  const mediaMimeType = extractMediaMimeType(msg);

  const message = await prisma.message.create({
    data: {
      conversationId,
      direction,
      type: messageType,
      content,
      mediaUrl,
      mediaMimeType,
      externalId: msg.id,
      status: direction === 'INBOUND' ? 'READ' : 'QUEUED',
      sentAt: new Date(parseInt(msg.timestamp, 10) * 1000),
      deliveredAt: direction === 'INBOUND' ? new Date(parseInt(msg.timestamp, 10) * 1000) : null,
      readAt: direction === 'INBOUND' ? new Date() : null,
    },
  });

  // Update conversation lastMessageAt
  await prisma.conversation.update({
    where: { id: conversationId },
    data: { lastMessageAt: new Date(), status: 'OPEN' },
  });

  // Update contact lastContactAt
  await prisma.contact.update({
    where: { id: contactId },
    data: { lastContactAt: new Date() },
  });

  // Create activity
  await prisma.activity.create({
    data: {
      type: 'WHATSAPP_MESSAGE',
      subject: direction === 'INBOUND' ? 'Mensaje recibido' : 'Mensaje enviado',
      description: content.substring(0, 100),
      conversationId,
      contactId,
      userId: direction === 'INBOUND' ? await getDefaultUserId() : null, // system for inbound
    },
  });

  return message;
}

function mapMessageType(waType) {
  const typeMap = {
    text: 'TEXT',
    image: 'IMAGE',
    video: 'VIDEO',
    audio: 'AUDIO',
    document: 'DOCUMENT',
    location: 'LOCATION',
    contacts: 'CONTACT',
    template: 'TEMPLATE',
    interactive: 'INTERACTIVE',
    reaction: 'REACTION',
    sticker: 'IMAGE',
    system: 'TEXT',
  };
  return typeMap[waType] || 'TEXT';
}

function extractMessageContent(msg) {
  switch (msg.type) {
    case 'text':
      return msg.text?.body || '';
    case 'image':
      return msg.image?.caption || '[Imagen]';
    case 'video':
      return msg.video?.caption || '[Video]';
    case 'audio':
      return '[Audio]';
    case 'document':
      return msg.document?.caption || `[Documento: ${msg.document?.filename || 'archivo'}]`;
    case 'location':
      return `[Ubicación: ${msg.location?.latitude}, ${msg.location?.longitude}]`;
    case 'contacts':
      return `[Contacto compartido: ${msg.contacts?.[0]?.name?.formatted_name || 'contacto'}]`;
    case 'template':
      return `[Plantilla: ${msg.template?.name || 'desconocida'}]`;
    case 'interactive':
      return `[Interactivo: ${msg.interactive?.type || 'desconocido'}]`;
    case 'reaction':
      return `[Reacción: ${msg.reaction?.emoji || '👍'}]`;
    case 'sticker':
      return '[Sticker]';
    default:
      return `[${msg.type}]`;
  }
}

function extractMediaUrl(msg) {
  if (msg.image) return msg.image.url;
  if (msg.video) return msg.video.url;
  if (msg.audio) return msg.audio.url;
  if (msg.document) return msg.document.url;
  if (msg.sticker) return msg.sticker.url;
  return null;
}

function extractMediaMimeType(msg) {
  if (msg.image) return msg.image.mime_type;
  if (msg.video) return msg.video.mime_type;
  if (msg.audio) return msg.audio.mime_type;
  if (msg.document) return msg.document.mime_type;
  if (msg.sticker) return msg.sticker.mime_type;
  return null;
}

/**
 * Handle message status updates (sent, delivered, read, failed)
 */
async function handleStatusUpdate(statuses) {
  for (const status of statuses) {
    const message = await prisma.message.findUnique({
      where: { externalId: status.id },
    });

    if (!message) continue;

    const updateData = { status: mapMessageStatus(status.status) };
    if (status.status === 'delivered') updateData.deliveredAt = new Date(parseInt(status.timestamp, 10) * 1000);
    if (status.status === 'read') updateData.readAt = new Date(parseInt(status.timestamp, 10) * 1000);
    if (status.status === 'failed') updateData.failedReason = status.errors?.[0]?.title || 'Failed';

    await prisma.message.update({
      where: { id: message.id },
      data: updateData,
    });
  }
}

function mapMessageStatus(waStatus) {
  const statusMap = {
    sent: 'SENT',
    delivered: 'DELIVERED',
    read: 'READ',
    failed: 'FAILED',
    deleted: 'SENT', // treat as sent
  };
  return statusMap[waStatus] || 'SENT';
}

/**
 * Main webhook handler
 */
router.post('/webhook', async (req, res) => {
  try {
    const body = req.body;

    if (body?.object !== 'whatsapp_business_account') {
      return res.sendStatus(404);
    }

    // Process each entry
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field !== 'messages') continue;

        const value = change.value;
        const contacts = value.contacts || [];
        const messages = value.messages || [];
        const statuses = value.statuses || [];

        // Build contact profile map
        const contactProfiles = {};
        for (const c of contacts) {
          contactProfiles[c.wa_id] = c.profile;
        }

        // Handle incoming messages
        for (const msg of messages) {
          const waId = msg.from;
          const profile = contactProfiles[waId];

          // Find or create contact
          const contact = await findOrCreateContact(waId, profile, value.metadata?.phone_number_id);

          // Find or create conversation
          const conversation = await findOrCreateConversation(contact.id, msg.id);

          // Create message (don't let unique constraint errors stop pipeline automation)
          try {
            await createMessageFromWebhook(conversation.id, contact.id, msg, 'INBOUND');
          } catch (msgError) {
            if (msgError.code !== 'P2002') { // Ignore unique constraint on externalId
              console.error('Error creating message:', msgError);
            }
          }

          // Pipeline automation: move to "Contactado" if in "Nuevo Lead"
          await maybeMovePipelineStage(contact, 'CONTACTADO');
        }

        // Handle message status updates
        if (statuses.length > 0) {
          await handleStatusUpdate(statuses);
        }
      }
    }

    res.sendStatus(200);
  } catch (error) {
    console.error('WhatsApp webhook error:', error);
    // Always return 200 to Meta to avoid retries, but log the error
    res.sendStatus(200);
  }
});

/**
 * Pipeline automation: move contact to specific stage if conditions met
 */
async function maybeMovePipelineStage(contact, targetStageName) {
  if (!contact.pipelineEntries || contact.pipelineEntries.length === 0) return;

  for (const entry of contact.pipelineEntries) {
    const currentStage = entry.stage;
    if (currentStage.name.toLowerCase() === 'nuevo lead' && targetStageName.toLowerCase() === 'contactado') {
      // Find the "Contactado" stage in the same pipeline (case-insensitive for SQLite compatibility)
      const stages = await prisma.stage.findMany({
        where: { pipelineId: entry.pipelineId },
      });
      const targetStage = stages.find(s => s.name.toLowerCase() === targetStageName.toLowerCase());

      if (targetStage && targetStage.id !== currentStage.id) {
        await prisma.pipelineEntry.update({
          where: { id: entry.id },
          data: { stageId: targetStage.id, movedAt: new Date() },
        });

        await prisma.activity.create({
          data: {
            type: 'STAGE_CHANGE',
            subject: 'Etapa actualizada automáticamente',
            description: `Movido de "${currentStage.name}" a "${targetStage.name}" por mensaje entrante`,
            contactId: contact.id,
            userId: await getDefaultUserId(),
          },
        });
      }
    }
  }
}

/**
 * Send a text message through the WhatsApp Cloud API.
 * Also creates outbound message in CRM.
 * Supports mock mode for development (WHATSAPP_MOCK=true)
 */
router.post('/messages', async (req, res, next) => {
  try {
    const { to, text, contactId, conversationId } = req.body;
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const isMock = process.env.WHATSAPP_MOCK === 'true';

    if (!to || !text) {
      return res.status(400).json({ error: '`to` and `text` are required' });
    }

    let data;
    let waMessageId;

    if (isMock) {
      // Mock mode for development
      waMessageId = `wamid.mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      data = {
        messaging_product: 'whatsapp',
        contacts: [{ input: to, wa_id: to.replace('+', '') }],
        messages: [{ id: waMessageId }],
      };
    } else {
      if (!token || !phoneNumberId) {
        return res.status(500).json({ error: 'WhatsApp credentials not configured' });
      }

      // Send to WhatsApp API
      const result = await fetch(
        `${GRAPH_URL}/${WHATSAPP_API_VERSION}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { body: text },
          }),
        }
      );

      data = await result.json();

      if (!result.ok) {
        return res.status(result.status).json(data);
      }
      waMessageId = data.messages?.[0]?.id;
    }

    // If contactId/conversationId provided, create outbound message in CRM
    if (contactId && conversationId && waMessageId) {
      await prisma.message.create({
        data: {
          conversationId,
          senderId: req.user?.id,
          direction: 'OUTBOUND',
          type: 'TEXT',
          content: text,
          externalId: waMessageId,
          status: 'SENT',
          sentAt: new Date(),
        },
      });

      await prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: new Date(), status: 'OPEN' },
      });

      await prisma.contact.update({
        where: { id: contactId },
        data: { lastContactAt: new Date() },
      });
    }

    res.json(data);
  } catch (e) {
    next(e);
  }
});

/**
 * Send template message
 */
router.post('/messages/template', async (req, res, next) => {
  try {
    const { to, templateName, languageCode = 'es_MX', components, contactId, conversationId } = req.body;
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const isMock = process.env.WHATSAPP_MOCK === 'true';

    if (!to || !templateName) {
      return res.status(400).json({ error: '`to` and `templateName` are required' });
    }

    let data;
    let waMessageId;

    if (isMock) {
      waMessageId = `wamid.mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      data = {
        messaging_product: 'whatsapp',
        contacts: [{ input: to, wa_id: to.replace('+', '') }],
        messages: [{ id: waMessageId }],
      };
    } else {
      if (!token || !phoneNumberId) {
        return res.status(500).json({ error: 'WhatsApp credentials not configured' });
      }

      const result = await fetch(
        `${GRAPH_URL}/${WHATSAPP_API_VERSION}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'template',
            template: {
              name: templateName,
              language: { code: languageCode },
              components: components || [],
            },
          }),
        }
      );

      data = await result.json();

      if (!result.ok) {
        return res.status(result.status).json(data);
      }
      waMessageId = data.messages?.[0]?.id;
    }

    // Create outbound message record if CRM IDs provided
    if (contactId && conversationId && waMessageId) {
      await prisma.message.create({
        data: {
          conversationId,
          senderId: req.user?.id,
          direction: 'OUTBOUND',
          type: 'TEMPLATE',
          content: `[Plantilla: ${templateName}]`,
          externalId: waMessageId,
          status: 'SENT',
          sentAt: new Date(),
        },
      });

      await prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: new Date() },
      });
    }

    res.json(data);
  } catch (e) {
    next(e);
  }
});

/**
 * Get message templates
 */
router.get('/templates', async (req, res, next) => {
  try {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const businessId = process.env.META_BUSINESS_ID;

    if (!token || !businessId) {
      return res.status(500).json({ error: 'WhatsApp credentials not configured' });
    }

    const result = await fetch(
      `${GRAPH_URL}/${WHATSAPP_API_VERSION}/${businessId}/message_templates`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const data = await result.json();
    if (!result.ok) return res.status(result.status).json(data);

    res.json(data);
  } catch (e) {
    next(e);
  }
});

/**
 * Get phone number info
 */
router.get('/phone-number', async (req, res, next) => {
  try {
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

    if (!token || !phoneNumberId) {
      return res.status(500).json({ error: 'WhatsApp credentials not configured' });
    }

    const result = await fetch(
      `${GRAPH_URL}/${WHATSAPP_API_VERSION}/${phoneNumberId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const data = await result.json();
    if (!result.ok) return res.status(result.status).json(data);

    res.json(data);
  } catch (e) {
    next(e);
  }
});

export default router;