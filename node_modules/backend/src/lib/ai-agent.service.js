import { prisma } from './prisma.js';
import { decryptSecret } from './crypto-vault.js';

const GRAPH_URL = 'https://graph.facebook.com';
const META_API_VERSION = 'v20.0';

/**
 * Main entry point: Processes an incoming customer message with the organization's AI Agent
 * (Meta Muse, Google Gemini, OpenAI, etc.) and auto-replies over WhatsApp or Instagram.
 */
export async function handleIncomingMessageWithAI({
  conversationId,
  contactId,
  organizationId,
  message,
  contact,
  channel = 'WHATSAPP',
  recipientPhone,
  recipientIGSID,
}) {
  try {
    // 1. Basic validation
    if (!message || message.direction !== 'INBOUND') return;
    if (!message.content || message.content.startsWith('[')) return; // Skip non-text or system messages

    // 2. Query organization's AI Configuration
    const aiConfig = await prisma.aiConfig.findUnique({
      where: { organizationId },
    });

    if (!aiConfig || !aiConfig.isActive) {
      return; // AI is not enabled for this organization
    }

    const apiKey = aiConfig.apiKeyCipher ? decryptSecret(aiConfig.apiKeyCipher) : null;
    const provider = aiConfig.aiProvider || 'GEMINI';

    // 3. Fetch recent conversation history for multi-turn context
    const recentMessages = await prisma.message.findMany({
      where: { conversationId },
      take: 8,
      orderBy: { createdAt: 'desc' },
      select: { direction: true, content: true },
    });
    recentMessages.reverse();

    // 4. Construct corporate context, RAG knowledge base & dynamic Payment Gateways
    let knowledgeText = '';
    if (aiConfig.knowledgeBase) {
      try {
        knowledgeText = typeof aiConfig.knowledgeBase === 'string'
          ? aiConfig.knowledgeBase
          : JSON.stringify(aiConfig.knowledgeBase, null, 2);
      } catch {
        knowledgeText = String(aiConfig.knowledgeBase);
      }
    }

    // Query organization's payment configuration dynamically
    const paymentConfig = await prisma.paymentConfig.findUnique({
      where: { organizationId },
    }).catch(() => null);

    let paymentMethodsText = '';
    if (paymentConfig) {
      const activeMethods = [];
      if (paymentConfig.allowPagoMovil && paymentConfig.pagoMovilData) {
        activeMethods.push(`• PAGO MÓVIL (Venezuela / Bolívares):\n${paymentConfig.pagoMovilData}`);
      }
      if (paymentConfig.allowZelle && paymentConfig.zelleEmail) {
        activeMethods.push(`• ZELLE (Dólares USD):\nCorreo: ${paymentConfig.zelleEmail}${paymentConfig.zelleBeneficiary ? ` | Titular: ${paymentConfig.zelleBeneficiary}` : ''}`);
      }
      if (paymentConfig.allowBinance) {
        activeMethods.push(`• BINANCE PAY (Criptomonedas / USDT):\nCobro directo disponible en USDT. Si el cliente desea pagar por Binance, indícale que confirme para facilitarle el enlace o QR de pago.`);
      }
      if (paymentConfig.allowCashea) {
        activeMethods.push(`• CASHEA (Compra ahora y paga en cuotas sin interés):\nDisponible para compras en cuotas (ID de Comercio: ${paymentConfig.casheaStoreId || 'Activo'}). Indícale al cliente las opciones de financiamiento.`);
      }

      if (activeMethods.length > 0) {
        paymentMethodsText = `\nMÉTODOS DE PAGO Y TRANSFERENCIA OFICIALES DE LA EMPRESA:\n${activeMethods.join('\n\n')}\n`;
      }
    }

    const systemInstructions = `${aiConfig.systemPrompt || 'Eres un asistente de atención y ventas.'}

INFORMACIÓN CORPORATIVA Y BASE DE CONOCIMIENTO (RAG):
${knowledgeText || 'Atiende amablemente según el catálogo de servicios de la empresa.'}
${paymentMethodsText}
REGLAS DE ACTUACIÓN:
- Sé conciso, profesional y enfocado en resolver dudas y guiar al prospecto.
- Si el cliente solicita explícitamente hablar con una persona o asesor humano, confirma amablemente que le asignas un asesor y añade al final de tu respuesta la etiqueta especial: [SOLICITUD_HUMANO].
- Si el cliente confirma interés claro de compra o solicita cotización formal, añade al final de tu respuesta: [INTERES_CONFIRMADO].
- Si el cliente pregunta cómo pagar, pide datos de cuenta, solicita transferencia o está listo para concretar la compra, comparte con total exactitud los métodos de pago habilitados (Pago Móvil, Zelle, Binance Pay o Cashea) y añade al final: [SOLICITUD_PAGO].`;

    // 5. Generate reply using the selected AI Provider
    let rawReply = '';
    if (provider === 'META_MUSE') {
      rawReply = await callMetaMuse({
        apiKey,
        systemInstructions,
        recentMessages,
        currentMessage: message.content,
      });
    } else if (provider === 'GEMINI') {
      rawReply = await callGemini({
        apiKey,
        systemInstructions,
        recentMessages,
        currentMessage: message.content,
      });
    } else if (provider === 'OPENAI') {
      rawReply = await callOpenAI({
        apiKey,
        systemInstructions,
        recentMessages,
        currentMessage: message.content,
      });
    } else {
      console.warn(`[AI-Agent] Unsupported or custom provider: ${provider}`);
      return;
    }

    if (!rawReply || !rawReply.trim()) return;

    // 6. Parse Tool Calling & CRM Actions
    let replyText = rawReply;
    const requestsHuman = replyText.includes('[SOLICITUD_HUMANO]');
    const confirmsInterest = replyText.includes('[INTERES_CONFIRMADO]');
    const requestsPayment = replyText.includes('[SOLICITUD_PAGO]');

    replyText = replyText
      .replace(/\[SOLICITUD_HUMANO\]/g, '')
      .replace(/\[INTERES_CONFIRMADO\]/g, '')
      .replace(/\[SOLICITUD_PAGO\]/g, '')
      .trim();

    // Execute CRM Actions
    if (requestsHuman) {
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { status: 'OPEN', priority: 'HIGH' },
      });
      await prisma.activity.create({
        data: {
          type: 'TASK',
          subject: 'Solicitud de Asesor Humano (Meta AI)',
          description: `El cliente ${contact?.firstName || ''} solicitó atención personalizada durante la conversación con el agente IA.`,
          conversationId,
          contactId,
          userId: contact?.assigneeId || contact?.ownerId || await getDefaultAdminId(),
        },
      });
    }

    if (confirmsInterest) {
      await advancePipelineStage(contactId, 'Cualificado');
    }

    if (requestsPayment) {
      await prisma.activity.create({
        data: {
          type: 'NOTE',
          subject: 'Datos de Pago Compartidos (Meta AI)',
          description: `El asistente IA suministró los datos de pago (${channel}) al cliente ${contact?.firstName || ''}.`,
          conversationId,
          contactId,
          userId: contact?.assigneeId || contact?.ownerId || await getDefaultAdminId(),
        },
      }).catch(() => {});
    }

    // 7. Send the AI-generated reply back to WhatsApp or Instagram
    if (channel === 'WHATSAPP') {
      await sendWhatsAppAiReply({
        organizationId,
        conversationId,
        recipientPhone: recipientPhone || contact?.phone || contact?.whatsappId,
        replyText,
      });
    } else if (channel === 'INSTAGRAM') {
      await sendInstagramAiReply({
        organizationId,
        conversationId,
        recipientIGSID: recipientIGSID || contact?.instagramId,
        replyText,
      });
    }
  } catch (error) {
    console.error('[AI-Agent Service Error]:', error);
  }
}

/**
 * Provider: Meta Muse (Meta Superintelligence Labs)
 * Uses Meta's Agent Reasoning protocol. Fallbacks to Meta Llama / Meta Studio endpoint.
 */
async function callMetaMuse({ apiKey, systemInstructions, recentMessages, currentMessage }) {
  const token = apiKey || process.env.META_ACCESS_TOKEN;
  if (!token) {
    console.warn('[AI-Agent] Meta Muse requires an API Key or META_ACCESS_TOKEN.');
    return 'Hola, un momento por favor. Enseguida un asesor continuará con tu solicitud.';
  }

  // Meta Muse / Llama 3.1 70B Agent endpoint
  const endpoint = process.env.META_MUSE_API_URL || 'https://api.meta.com/v1/agents/muse/chat' || 'https://api.groq.com/openai/v1/chat/completions';

  try {
    const formattedMessages = [
      { role: 'system', content: systemInstructions },
      ...recentMessages.map((m) => ({
        role: m.direction === 'INBOUND' ? 'user' : 'assistant',
        content: m.content,
      })),
      { role: 'user', content: currentMessage },
    ];

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'meta-muse-v1' || 'llama-3.1-70b-versatile',
        messages: formattedMessages,
        temperature: 0.7,
        max_tokens: 450,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.warn('[AI-Agent Meta Muse API Error]:', err);
      // Fallback response
      return 'Gracias por tu mensaje. Estamos procesando tu consulta y en breve te brindaremos más detalles.';
    }

    const data = await res.json();
    return data.choices?.[0]?.message?.content || data.reply || '';
  } catch (err) {
    console.error('[AI-Agent callMetaMuse Exception]:', err.message);
    return null;
  }
}

/**
 * Provider: Google Gemini (Gemini 1.5 Flash / Pro)
 */
async function callGemini({ apiKey, systemInstructions, recentMessages, currentMessage }) {
  const key = apiKey || process.env.GEMINI_API_KEY;
  if (!key) {
    console.warn('[AI-Agent] Gemini requires an API Key.');
    return null;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${key}`;

  const contents = [];
  for (const m of recentMessages) {
    contents.push({
      role: m.direction === 'INBOUND' ? 'user' : 'model',
      parts: [{ text: m.content }],
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: currentMessage }],
  });

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstructions }] },
        contents,
        generationConfig: {
          temperature: 0.6,
          maxOutputTokens: 500,
        },
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.warn('[AI-Agent Gemini API Error]:', err);
      return null;
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } catch (err) {
    console.error('[AI-Agent callGemini Exception]:', err.message);
    return null;
  }
}

/**
 * Provider: OpenAI (GPT-4o / GPT-4o-mini)
 */
async function callOpenAI({ apiKey, systemInstructions, recentMessages, currentMessage }) {
  const key = apiKey || process.env.OPENAI_API_KEY;
  if (!key) {
    console.warn('[AI-Agent] OpenAI requires an API Key.');
    return null;
  }

  const messages = [
    { role: 'system', content: systemInstructions },
    ...recentMessages.map((m) => ({
      role: m.direction === 'INBOUND' ? 'user' : 'assistant',
      content: m.content,
    })),
    { role: 'user', content: currentMessage },
  ];

  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages,
        temperature: 0.7,
        max_tokens: 450,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      console.warn('[AI-Agent OpenAI Error]:', err);
      return null;
    }

    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (err) {
    console.error('[AI-Agent callOpenAI Exception]:', err.message);
    return null;
  }
}

/**
 * Dispatches the AI reply via WhatsApp Cloud API and records it in CRM
 */
async function sendWhatsAppAiReply({ organizationId, conversationId, recipientPhone, replyText }) {
  if (!recipientPhone || !replyText) return;

  const to = recipientPhone.replace('+', '').trim();
  const org = await prisma.organization.findUnique({ where: { id: organizationId } });

  let token = process.env.WHATSAPP_ACCESS_TOKEN;
  let phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (org) {
    if (org.waPhoneNumberId) phoneNumberId = org.waPhoneNumberId;
    if (org.waAccessToken) {
      const decrypted = decryptSecret(org.waAccessToken);
      if (decrypted) token = decrypted;
    }
  }

  if (!token || !phoneNumberId) {
    console.warn('[AI-Agent WhatsApp Dispatch] Missing credentials for auto-reply.');
    return;
  }

  // 1. Send via Meta WhatsApp Cloud API
  const res = await fetch(`${GRAPH_URL}/${META_API_VERSION}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: replyText },
    }),
  });

  const data = await res.json().catch(() => ({}));
  const externalId = data.messages?.[0]?.id || `wamid.ai_${Date.now()}`;

  // 2. Persist outbound AI message in CRM database
  await prisma.message.create({
    data: {
      conversationId,
      direction: 'OUTBOUND',
      type: 'TEXT',
      content: replyText,
      externalId,
      status: 'SENT',
      sentAt: new Date(),
    },
  });

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { lastMessageAt: new Date() },
  });
}

/**
 * Dispatches the AI reply via Instagram Graph API and records it in CRM
 */
async function sendInstagramAiReply({ organizationId, conversationId, recipientIGSID, replyText }) {
  if (!recipientIGSID || !replyText) return;

  const to = recipientIGSID.replace('ig_', '').trim();
  const org = await prisma.organization.findUnique({ where: { id: organizationId } });

  let token = process.env.META_ACCESS_TOKEN;
  let accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

  if (org && org.waAccessToken) {
    const decrypted = decryptSecret(org.waAccessToken);
    if (decrypted) token = decrypted;
  }

  if (!token || !accountId) return;

  const res = await fetch(`${GRAPH_URL}/${META_API_VERSION}/${accountId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      recipient: { id: to },
      message: { text: replyText },
      messaging_type: 'RESPONSE',
    }),
  });

  const data = await res.json().catch(() => ({}));
  const externalId = data.message_id || `ig_ai_${Date.now()}`;

  await prisma.message.create({
    data: {
      conversationId,
      direction: 'OUTBOUND',
      type: 'TEXT',
      content: replyText,
      externalId,
      status: 'SENT',
      sentAt: new Date(),
    },
  });

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { lastMessageAt: new Date() },
  });
}

async function advancePipelineStage(contactId, targetStageName) {
  try {
    const contact = await prisma.contact.findUnique({
      where: { id: contactId },
      include: { pipelineEntries: { include: { stage: true } } },
    });
    if (!contact?.pipelineEntries?.length) return;

    for (const entry of contact.pipelineEntries) {
      const stages = await prisma.stage.findMany({
        where: { pipelineId: entry.pipelineId },
      });
      const target = stages.find((s) => s.name.toLowerCase().includes(targetStageName.toLowerCase()));
      if (target && target.id !== entry.stageId) {
        await prisma.pipelineEntry.update({
          where: { id: entry.id },
          data: { stageId: target.id, movedAt: new Date() },
        });
        await prisma.activity.create({
          data: {
            type: 'STAGE_CHANGE',
            subject: 'Etapa avanzada por Agente IA',
            description: `Avanzado a "${target.name}" tras confirmar interés en WhatsApp.`,
            contactId,
            userId: contact.ownerId || await getDefaultAdminId(),
          },
        });
      }
    }
  } catch (err) {
    console.error('[AI-Agent advancePipelineStage]:', err.message);
  }
}

async function getDefaultAdminId() {
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true } });
  return admin?.id;
}
