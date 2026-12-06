import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { decryptSecret } from '../lib/crypto-vault.js';

const router = Router();
router.use(authMiddleware);

const chatRequestSchema = z.object({
  message: z.string().min(1),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string(),
  })).optional(),
});

/**
 * Motor de Respuestas de Asistencia Técnica del CRM (Base de Conocimiento Nativa)
 */
function getPlatformKnowledgeResponse(query) {
  const q = query.toLowerCase();

  if (q.includes('whatsapp') || q.includes('meta') || q.includes('token') || q.includes('webhook')) {
    return 'Para conectar WhatsApp Cloud API ve a Configuración ➡️ Pestaña "Conexión Meta WhatsApp". Allí ingresa tu Meta App ID, Meta App Secret, Phone Number ID y el Token de Acceso Permanente. Tus credenciales se guardan cifradas con AES-256-GCM.';
  }

  if (q.includes('pago') || q.includes('cashea') || q.includes('pago movil') || q.includes('zelle') || q.includes('binance')) {
    return 'Puedes activar y configurar tus métodos de cobro en Configuración ➡️ Pestaña "Pasarelas de Pago". Dispones de interruptores independientes para Pago Móvil, Zelle, Binance Pay (USDT) y Cashea. Los datos que configures serán comunicados automáticamente por el Asistente IA a tus prospectos al momento de pagar.';
  }

  if (q.includes('pipeline') || q.includes('embudo') || q.includes('lead') || q.includes('kanban') || q.includes('etapa')) {
    return 'En el módulo "Pipeline" puedes gestionar tus prospectos visualmente en un tablero Kanban con etapas: Nuevo Lead, Contactado, Propuesta y Cerrado Ganado. Puedes arrastrar tarjetas entre columnas o actualizar sus montos económicos en tiempo real.';
  }

  if (q.includes('marca blanca') || q.includes('logo') || q.includes('color') || q.includes('personaliz')) {
    return 'Para personalizar la Marca Blanca de tu CRM, dirígete a Configuración ➡️ Pestaña "Marca Blanca". Puedes cargar el logotipo corporativo, definir el nombre de la organización y elegir tu color primario (el cual adaptará los gráficos del Dashboard y la navegación).';
  }

  if (q.includes('contacto') || q.includes('importar') || q.includes('crear lead')) {
    return 'En el módulo "Contactos" puedes registrar prospectos manualmente, importar listas en lote o ver los leads capturados automáticamente desde los Webhooks de WhatsApp e Instagram Direct.';
  }

  return 'Estoy aquí para apoyarte en cualquier sección del CRM: conexión de WhatsApp/Instagram Cloud API, embudos de conversión en Pipeline, pasarelas de pago (Pago Móvil, Zelle, Binance, Cashea) o personalización de Marca Blanca. ¿Sobre cuál de estas funciones necesitas más detalles?';
}

/**
 * POST /api/assistant/chat
 * Recibe la consulta del usuario interno y devuelve la respuesta del Copiloto de Soporte
 */
router.post('/chat', async (req, res, next) => {
  try {
    const { message, history } = chatRequestSchema.parse(req.body);

    const userOrgId = req.user.organizationId;
    let org = null;
    if (userOrgId) {
      org = await prisma.organization.findUnique({
        where: { id: userOrgId },
        include: { aiConfig: true, paymentConfig: true },
      });
    }

    if (!org) {
      org = await prisma.organization.findFirst({
        include: { aiConfig: true, paymentConfig: true },
      });
    }

    const aiConfig = org?.aiConfig;

    // Si la organización tiene configurado Gemini u otro proveedor con API key
    if (aiConfig && aiConfig.isActive && aiConfig.apiKeyCipher) {
      const apiKey = decryptSecret(aiConfig.apiKeyCipher);
      const provider = aiConfig.aiProvider || 'GEMINI';

      if (apiKey && provider === 'GEMINI') {
        try {
          const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

          const systemPrompt = `Eres el Asistente Copiloto de Soporte Técnico interno para usuarios del CRM "${org?.name || 'Meta CRM'}".
Tu rol es guiar a los agentes y administradores a usar las funciones del CRM:
- Módulo de Contactos y Conversaciones en vivo (WhatsApp Cloud API e Instagram Direct).
- Tablero Kanban de Pipeline de Ventas.
- Módulo de Marca Blanca (Logotipo, Nombre y Color Primario).
- Pasarelas de Pago: Pago Móvil, Zelle, Binance Pay y Cashea.
- Métricas y Gráficos del Dashboard.
Sé conciso, cordial y proporciona instrucciones paso a paso con formato Markdown limpio.`;

          const contents = [
            { role: 'user', parts: [{ text: systemPrompt }] },
            { role: 'model', parts: [{ text: 'Entendido. Asistiré a los usuarios del CRM con instrucciones claras y directas.' }] },
          ];

          if (history && history.length > 0) {
            for (const h of history.slice(-4)) {
              contents.push({
                role: h.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: h.content }],
              });
            }
          }

          contents.push({ role: 'user', parts: [{ text: message }] });

          const resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contents }),
          });

          if (resp.ok) {
            const data = await resp.json();
            const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (reply) {
              return res.json({
                success: true,
                reply: reply.trim(),
                timestamp: new Date().toISOString(),
              });
            }
          }
        } catch (apiErr) {
          console.warn('[Copilot AI] Fallback a base de conocimiento local:', apiErr.message);
        }
      }
    }

    // Respuesta nativa contextual inteligente
    const localReply = getPlatformKnowledgeResponse(message);
    return res.json({
      success: true,
      reply: localReply,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
