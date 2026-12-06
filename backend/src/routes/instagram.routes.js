
async function resolveInstagramCredentials(userOrgId) {
  let token = process.env.META_ACCESS_TOKEN;
  let accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

  if (userOrgId) {
    try {
      const integration = await prisma.organizationIntegration.findUnique({
        where: { organizationId: userOrgId },
      });
      if (integration) {
        if (integration.instagramBusinessAccountId) {
          accountId = integration.instagramBusinessAccountId;
        }
        if (integration.instagramAccessTokenEncrypted) {
          const dec = decryptSecret(integration.instagramAccessTokenEncrypted);
          if (dec) token = dec;
        } else if (integration.whatsappAccessTokenEncrypted) {
          const dec = decryptSecret(integration.whatsappAccessTokenEncrypted);
          if (dec) token = dec;
        }
      }
    } catch (err) {
      console.warn('[Instagram] Could not load tenant credentials, using defaults:', err.message);
    }
  }

  return { token, accountId };
}
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { requireMetaWebhookSignature } from '../middleware/webhook-signature.middleware.js';
import { safeCompare } from '../lib/meta-webhook-security.js';
import { handleIncomingMessageWithAI } from '../lib/ai-agent.service.js';
import { decryptSecret } from '../lib/crypto-vault.js';
import { isSubscriptionActive } from '../middleware/subscription.middleware.js';

const router = Router();

const GRAPH_URL = 'https://graph.facebook.com';
const INSTAGRAM_API_VERSION = 'v20.0';

/**
 * Verify webhook subscription (GET). Uses same endpoint as WhatsApp.
 */
router.get('/webhook', async (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode !== 'subscribe' || !token) {
    return res.sendStatus(403);
  }

  const verifyToken =
    process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN ||
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ||
    process.env.META_VERIFY_TOKEN;
  if (verifyToken && safeCompare(token, verifyToken)) {
    return res.status(200).send(challenge);
  }

  try {
    const tenantIntegration = await prisma.organizationIntegration.findFirst({
      where: { webhookVerifyToken: token },
    });
    if (tenantIntegration) {
      return res.status(200).send(challenge);
    }
  } catch (err) {
    console.error('[Instagram webhook GET] Error querying tenant verify token:', err);
  }

  return res.sendStatus(403);
});

/**
 * Normalize Instagram user ID (IGSID)
 */
function normalizeIGSID(igsid) {
  return `ig_${igsid}`;
}

/**
 * Extract contact name from Instagram profile
 */
function extractContactName(username, profile) {
  if (profile?.name) {
    const parts = profile.name.trim().split(' ');
    return {
      firstName: parts[0] || username || 'Contacto',
      lastName: parts.slice(1).join(' ') || 'Instagram',
    };
  }
  return {
    firstName: username || 'Contacto',
    lastName: 'Instagram',
  };
}

/**
 * Find or create contact from Instagram data
 */
async function findOrCreateContact(igsid, username, profile, organizationId = null) {
  const instagramId = normalizeIGSID(igsid);
  const { firstName, lastName } = extractContactName(username, profile);

  // Try to find by instagramId first
  let contact = await prisma.contact.findUnique({
    where: { instagramId },
    include: { pipelineEntries: { include: { stage: true } } },
  });

  if (contact) {
    // Update profile info if changed
    const updateData = {};
    if (profile?.name && `${contact.firstName} ${contact.lastName || ''}`.trim() !== profile.name.trim()) {
      updateData.firstName = firstName;
      updateData.lastName = lastName;
    }
    if (profile?.profile_picture_url && contact.avatarUrl !== profile.profile_picture_url) {
      updateData.avatarUrl = profile.profile_picture_url;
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

  // Create new contact
  contact = await prisma.contact.create({
    data: {
      firstName,
      lastName,
      instagramId,
      username: username || null,
      source: 'INSTAGRAM',
      status: 'LEAD',
      avatarUrl: profile?.profile_picture_url,
      organizationId,
      lastContactAt: new Date(),
    },
    include: { pipelineEntries: { include: { stage: true } } },
  });

  // Create activity
  await prisma.activity.create({
    data: {
      type: 'CONTACT_CREATED',
      subject: 'Nuevo contacto desde Instagram',
      description: `Contacto creado automáticamente desde mensaje entrante de Instagram`,
      contactId: contact.id,
      userId: await getDefaultUserId(),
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
async function findOrCreateConversation(contactId, igMessageId, channel = 'INSTAGRAM', organizationId = null) {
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
      externalId: igMessageId,
      subject: 'Conversación Instagram',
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
      type: 'INSTAGRAM_MESSAGE',
      subject: 'Nueva conversación de Instagram',
      conversationId: conversation.id,
      contactId,
      userId: conversation.assigneeId || await getDefaultUserId(),
    },
  });

  return conversation;
}

/**
 * Create message from Instagram webhook payload
 */
async function createMessageFromWebhook(conversationId, contactId, msg, direction, timestamp) {
  const messageType = mapMessageType(msg);
  const content = extractMessageContent(msg);
  const mediaUrl = extractMediaUrl(msg);
  const mediaMimeType = extractMediaMimeType(msg);
  const externalId = msg.mid || msg.id;

  const ts = timestamp || msg.timestamp;
  const sentAt = ts ? new Date(parseInt(ts, 10) * 1000) : new Date();

  const message = await prisma.message.create({
    data: {
      conversationId,
      direction,
      type: messageType,
      content,
      mediaUrl,
      mediaMimeType,
      externalId,
      status: direction === 'INBOUND' ? 'READ' : 'QUEUED',
      sentAt,
      deliveredAt: direction === 'INBOUND' ? sentAt : null,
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
      type: 'INSTAGRAM_MESSAGE',
      subject: direction === 'INBOUND' ? 'Mensaje recibido (Instagram)' : 'Mensaje enviado (Instagram)',
      description: content.substring(0, 100),
      conversationId,
      contactId,
      userId: direction === 'INBOUND' ? await getDefaultUserId() : null,
    },
  });

  return message;
}

function mapMessageType(msg) {
  // Instagram messages don't have explicit type, infer from content
  if (msg.text) return 'TEXT';
  if (msg.image) return 'IMAGE';
  if (msg.video) return 'VIDEO';
  if (msg.audio) return 'AUDIO';
  if (msg.file) return 'DOCUMENT';
  if (msg.location) return 'LOCATION';
  if (msg.reaction) return 'REACTION';
  if (msg.story_reply) return 'TEXT';
  if (msg.post_comment) return 'TEXT';
  return 'TEXT';
}

function extractMessageContent(msg) {
  if (msg.text) return msg.text.body || msg.text || '';
  if (msg.image) return msg.image.caption || '[Imagen]';
  if (msg.video) return msg.video.caption || '[Video]';
  if (msg.audio) return '[Audio]';
  if (msg.file) return `[Archivo: ${msg.file?.filename || 'archivo'}]`;
  if (msg.location) return `[Ubicación]`;
  if (msg.reaction) return `[Reacción: ${msg.reaction?.emoji || '👍'}]`;
  if (msg.story_reply) return `[Respuesta a historia: ${msg.story_reply?.text || ''}]`;
  if (msg.post_comment) return `[Comentario: ${msg.post_comment?.text || ''}]`;
  return `[desconocido]`;
}

function extractMediaUrl(msg) {
  if (msg.image) return msg.image.url;
  if (msg.video) return msg.video.url;
  if (msg.audio) return msg.audio.url;
  if (msg.file) return msg.file.url;
  return null;
}

function extractMediaMimeType(msg) {
  if (msg.image) return msg.image.mime_type;
  if (msg.video) return msg.video.mime_type;
  if (msg.audio) return msg.audio.mime_type;
  if (msg.file) return msg.file.mime_type;
  return null;
}

/**
 * Main webhook handler for Instagram
 */
router.post('/webhook', requireMetaWebhookSignature(['INSTAGRAM_WEBHOOK_SECRET', 'META_APP_SECRET']), async (req, res) => {
  const body = req.body;

  // Instagram webhook comes with object: 'instagram'
  if (body?.object !== 'instagram') {
    return res.sendStatus(200);
  }

  // 1. Immediately acknowledge receipt to Meta (<50ms)
  res.status(200).send('EVENT_RECEIVED');

  // 2. Process Instagram payloads asynchronously in background
  setImmediate(async () => {
    try {
      await processInstagramWebhookEntries(body.entry || []);
    } catch (error) {
      console.error('[Instagram webhook background processing error]:', error);
    }
  });
});

async function processInstagramWebhookEntries(entries) {
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      // Handle messages
      if (change.field === 'messages') {
        const value = change.value;
        const message = value.message || (value.messages?.[0]);
        const sender = value.sender;

        if (!message) {
          continue;
        }

        const igsid = sender?.id;
        const username = sender?.username;
        const profile = sender;

        try {
          // Dynamic tenant resolution by Instagram Business Account ID
          const incomingAccountId = entry.id || value.recipient?.id;
          let tenantOrgId = null;

          if (incomingAccountId) {
            const tenantIntegration = await prisma.organizationIntegration.findUnique({
              where: { instagramBusinessAccountId: incomingAccountId },
              select: { organizationId: true },
            });
            tenantOrgId = tenantIntegration?.organizationId || null;
          }

          // Pausar procesamiento si la suscripción de la organización está vencida o suspendida
          if (tenantOrgId) {
            const active = await isSubscriptionActive(tenantOrgId);
            if (!active) {
              console.warn(`[Instagram Webhook] Mensaje pausado para organización ${tenantOrgId} (Suscripción SUSPENDED o vencida)`);
              continue;
            }
          }

          // Find or create contact with organizationId
          const contact = await findOrCreateContact(igsid, username, profile, tenantOrgId);

          // Find or create conversation with organizationId
          const conversation = await findOrCreateConversation(contact.id, message.mid || message.id, 'INSTAGRAM', tenantOrgId);

          // Create message (idempotency handled by unique constraint on externalId)
          let createdMsg = null;
          try {
            createdMsg = await createMessageFromWebhook(conversation.id, contact.id, message, 'INBOUND', value.timestamp);
          } catch (msgError) {
            if (msgError.code !== 'P2002') {
              console.error('Error creating Instagram message:', msgError);
            }
          }

          // Pipeline automation
          await maybeMovePipelineStage(contact, 'CONTACTADO');

          // Autonomous AI Agent Response (Meta Muse / Gemini / OpenAI)
          if (createdMsg && tenantOrgId) {
            handleIncomingMessageWithAI({
              conversationId: conversation.id,
              contactId: contact.id,
              organizationId: tenantOrgId,
              message: createdMsg,
              contact,
              channel: 'INSTAGRAM',
              recipientIGSID: igsid,
            }).catch((err) => console.error('[Instagram AI-Agent Error]:', err));
          }
        } catch (itemErr) {
          console.error(`Error processing Instagram message ${message.mid || message.id}:`, itemErr);
        }
      }

      // Handle messaging_postbacks (quick replies, etc.)
      if (change.field === 'messaging_postbacks') {
        const value = change.value;
        const postbacks = value.messaging_postbacks || [];
        
        for (const postback of postbacks) {
          const igsid = postback.sender?.id;
          if (igsid) {
            try {
              const contact = await findOrCreateContact(igsid, postback.sender?.username, postback.sender);
              const conversation = await findOrCreateConversation(contact.id, postback.postback?.mid || `postback_${Date.now()}`);
              
              await createMessageFromWebhook(conversation.id, contact.id, {
                id: postback.postback?.mid || `postback_${Date.now()}`,
                type: 'text',
                text: postback.postback?.payload || 'Postback',
                timestamp: String(Math.floor(postback.timestamp / 1000) || Date.now() / 1000),
              }, 'INBOUND');
            } catch (postbackErr) {
              console.error('Error processing Instagram postback:', postbackErr);
            }
          }
        }
      }
    }
  }
}

/**
 * Pipeline automation: move contact to specific stage if conditions met
 */
async function maybeMovePipelineStage(contact, targetStageName) {
  if (!contact.pipelineEntries || contact.pipelineEntries.length === 0) return;

  for (const entry of contact.pipelineEntries) {
    const currentStage = entry.stage;
    if (currentStage.name.toLowerCase() === 'nuevo lead' && targetStageName.toLowerCase() === 'contactado') {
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
            subject: 'Etapa actualizada automáticamente (Instagram)',
            description: `Movido de "${currentStage.name}" a "${targetStage.name}" por mensaje entrante de Instagram`,
            contactId: contact.id,
            userId: await getDefaultUserId(),
          },
        });
      }
    }
  }
}

/**
 * Send a message through Instagram Graph API
 * Supports mock mode for development (INSTAGRAM_MOCK=true)
 */
router.post('/messages', authMiddleware, async (req, res, next) => {
  try {
    const { to, text, contactId, conversationId } = req.body;
    const { token, accountId } = await resolveInstagramCredentials(req.user?.organizationId);
    const isMock = process.env.INSTAGRAM_MOCK === 'true';

    if (!to || !text) {
      return res.status(400).json({ error: '`to` (IGSID) and `text` are required' });
    }

    let data;
    let igMessageId;

    if (isMock) {
      igMessageId = `ig_mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      data = {
        recipient_id: to,
        message_id: igMessageId,
      };
    } else {
      if (!token || !accountId) {
        return res.status(500).json({ error: 'Instagram credentials not configured' });
      }

      const result = await fetch(
        `${GRAPH_URL}/${INSTAGRAM_API_VERSION}/${accountId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            recipient: { id: to },
            message: { text },
            messaging_type: 'RESPONSE',
          }),
        }
      );

      data = await result.json();

      if (!result.ok) {
        return res.status(result.status).json(data);
      }
      igMessageId = data.message_id;
    }

    // If contactId/conversationId provided, create outbound message in CRM
    if (contactId && conversationId && igMessageId) {
      await prisma.message.create({
        data: {
          conversationId,
          senderId: req.user?.id,
          direction: 'OUTBOUND',
          type: 'TEXT',
          content: text,
          externalId: igMessageId,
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
 * Get Instagram business account info
 */
router.get('/account', authMiddleware, async (req, res, next) => {
  try {
    const { token, accountId } = await resolveInstagramCredentials(req.user?.organizationId);

    if (!token || !accountId) {
      return res.status(500).json({ error: 'Instagram credentials not configured' });
    }

    const result = await fetch(
      `${GRAPH_URL}/${INSTAGRAM_API_VERSION}/${accountId}?fields=id,username,name,profile_picture_url,followers_count,follows_count,media_count`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const data = await result.json();
    if (!result.ok) return res.status(result.status).json(data);

    res.json(data);
  } catch (e) {
    next(e);
  }
});

// Keep existing media endpoint
router.get('/media', authMiddleware, async (req, res, next) => {
  try {
    const token = process.env.META_ACCESS_TOKEN;
    const accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    if (!token || !accountId) {
      return res.status(500).json({ error: 'Instagram credentials not configured' });
    }

    const qs = new URLSearchParams({
      access_token: token,
      fields: 'id,caption,media_type,media_url,permalink,timestamp',
    });

    const result = await fetch(`${GRAPH_URL}/${accountId}/media?${qs}`);
    const data = await result.json();

    if (!result.ok) return res.status(result.status).json(data);
    res.json(data);
  } catch (e) {
    next(e);
  }
});

export default router;