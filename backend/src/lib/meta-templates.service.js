import { prisma } from './prisma.js';
import { decryptSecret } from './crypto-vault.js';

const GRAPH_URL = 'https://graph.facebook.com';
const META_API_VERSION = 'v20.0';

/**
 * Obtiene las credenciales descifradas de WABA (WhatsApp Business Account ID) y Token de la organización
 */
export async function getOrganizationWabaCredentials(organizationId) {
  if (!organizationId) return null;

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      wabaId: true,
      waPhoneNumberId: true,
      waAccessToken: true,
    },
  });

  if (!org) return null;

  let token = null;
  if (org.waAccessToken) {
    token = decryptSecret(org.waAccessToken);
  }
  if (!token) {
    token = process.env.WHATSAPP_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN;
  }

  const wabaId = org.wabaId || process.env.META_WABA_ID || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const phoneNumberId = org.waPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;

  return {
    organizationId: org.id,
    wabaId,
    phoneNumberId,
    accessToken: token,
  };
}

/**
 * Construye el array de componentes según la especificación de Meta Graph API
 */
function buildMetaComponents({ headerType, headerText, bodyText, footerText, buttons }) {
  const components = [];

  // 1. Encabezado (HEADER)
  if (headerType && headerType !== 'NONE') {
    const headerObj = {
      type: 'HEADER',
      format: headerType, // 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'VIDEO'
    };
    if (headerType === 'TEXT' && headerText) {
      headerObj.text = headerText;
    }
    components.push(headerObj);
  }

  // 2. Cuerpo del mensaje (BODY)
  const bodyObj = {
    type: 'BODY',
    text: bodyText,
  };

  // Detectar variables tipo {{1}}, {{2}} y generar ejemplos requeridos por Meta
  const varMatches = bodyText.match(/\{\{(\d+)\}\}/g);
  if (varMatches && varMatches.length > 0) {
    const sampleValues = varMatches.map((_, i) => `Ejemplo_${i + 1}`);
    bodyObj.example = {
      body_text: [sampleValues],
    };
  }
  components.push(bodyObj);

  // 3. Pie de página (FOOTER)
  if (footerText && footerText.trim()) {
    components.push({
      type: 'FOOTER',
      text: footerText.trim(),
    });
  }

  // 4. Botones (BUTTONS)
  if (buttons && Array.isArray(buttons) && buttons.length > 0) {
    components.push({
      type: 'BUTTONS',
      buttons: buttons.map((btn, index) => {
        if (btn.type === 'URL') {
          return {
            type: 'URL',
            text: btn.text,
            url: btn.url,
          };
        }
        if (btn.type === 'PHONE_NUMBER') {
          return {
            type: 'PHONE_NUMBER',
            text: btn.text,
            phone_number: btn.phoneNumber,
          };
        }
        return {
          type: 'QUICK_REPLY',
          text: btn.text,
        };
      }),
    });
  }

  return components;
}

/**
 * Registra una nueva plantilla en Meta Graph API y la guarda en Prisma con estado PENDING
 */
export async function createTemplateOnMeta({ organizationId, templateData }) {
  const creds = await getOrganizationWabaCredentials(organizationId);

  // Normalizar nombre a snake_case en minúsculas sin espacios
  const cleanName = templateData.name.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');

  const components = buildMetaComponents({
    headerType: templateData.headerType,
    headerText: templateData.headerText,
    bodyText: templateData.bodyText,
    footerText: templateData.footerText,
    buttons: templateData.buttons,
  });

  let metaTemplateId = null;
  let status = 'PENDING';
  let metaResponseData = null;

  // Si WABA ID y AccessToken están configurados, invocar Meta Graph API
  if (creds?.wabaId && creds?.accessToken) {
    try {
      const url = `${GRAPH_URL}/${META_API_VERSION}/${creds.wabaId}/message_templates`;

      const metaPayload = {
        name: cleanName,
        category: templateData.category || 'MARKETING',
        language: templateData.language || 'es',
        components,
      };

      console.log(`[Meta Templates] Creating template ${cleanName} on WABA ${creds.wabaId}...`);

      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${creds.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(metaPayload),
      });

      const data = await resp.json();
      metaResponseData = data;

      if (!resp.ok) {
        console.error('[Meta Templates] Error from Meta Graph API:', data);
        const errMsg = data.error?.message || data.error?.error_user_msg || 'Error al registrar plantilla en Meta';
        throw new Error(`Meta API: ${errMsg}`);
      }

      metaTemplateId = data.id;
      status = data.status || 'PENDING';
    } catch (apiErr) {
      // Si la API falla por credenciales o conexión, relanzar error explicativo
      throw apiErr;
    }
  } else {
    // Si no hay credenciales Meta en desarrollo, generar ID simulado para pruebas locales
    metaTemplateId = `sim_${Date.now()}`;
    status = 'APPROVED'; // En modo offline o demo permitir testeo inmediato
    console.log(`[Meta Templates] Offline / Demo Mode: Created template with simulated ID ${metaTemplateId}`);
  }

  // Guardar en Prisma
  const savedTemplate = await prisma.whatsappTemplate.create({
    data: {
      organizationId,
      metaTemplateId,
      name: cleanName,
      language: templateData.language || 'es',
      category: templateData.category || 'MARKETING',
      headerType: templateData.headerType || 'NONE',
      headerText: templateData.headerText || null,
      bodyText: templateData.bodyText,
      footerText: templateData.footerText || null,
      buttons: templateData.buttons || null,
      status,
    },
  });

  return savedTemplate;
}

/**
 * Sincroniza el estado de las plantillas desde Meta Graph API (APPROVED / REJECTED / PENDING)
 */
export async function syncTemplatesFromMeta(organizationId) {
  const creds = await getOrganizationWabaCredentials(organizationId);

  if (!creds?.wabaId || !creds?.accessToken) {
    // Si no hay credenciales, simular aprobación en modo demo
    const localTemplates = await prisma.whatsappTemplate.findMany({
      where: { organizationId },
    });
    return {
      success: true,
      syncedCount: localTemplates.length,
      note: 'Sin credenciales WABA en vivo. Modo demo activo.',
      templates: localTemplates,
    };
  }

  const url = `${GRAPH_URL}/${META_API_VERSION}/${creds.wabaId}/message_templates?limit=100`;

  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${creds.accessToken}`,
    },
  });

  const data = await resp.json();

  if (!resp.ok) {
    const errMsg = data.error?.message || 'Error al consultar plantillas de Meta';
    throw new Error(errMsg);
  }

  const metaTemplates = data.data || [];
  let updatedCount = 0;

  for (const mt of metaTemplates) {
    const existing = await prisma.whatsappTemplate.findFirst({
      where: {
        organizationId,
        OR: [
          { metaTemplateId: mt.id },
          { name: mt.name, language: mt.language },
        ],
      },
    });

    if (existing) {
      await prisma.whatsappTemplate.update({
        where: { id: existing.id },
        data: {
          metaTemplateId: mt.id,
          status: mt.status, // 'APPROVED', 'REJECTED', 'PENDING', 'PAUSED'
          rejectionReason: mt.rejected_reason || null,
        },
      });
      updatedCount++;
    }
  }

  const allTemplates = await prisma.whatsappTemplate.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
  });

  return {
    success: true,
    metaCount: metaTemplates.length,
    updatedCount,
    templates: allTemplates,
  };
}

/**
 * Elimina una plantilla tanto en Meta Graph API como en la base de datos local
 */
export async function deleteTemplateOnMeta(organizationId, templateId) {
  const template = await prisma.whatsappTemplate.findUnique({
    where: { id: templateId },
  });

  if (!template || template.organizationId !== organizationId) {
    throw new Error('Plantilla no encontrada');
  }

  const creds = await getOrganizationWabaCredentials(organizationId);

  if (creds?.wabaId && creds?.accessToken && template.name) {
    try {
      const url = `${GRAPH_URL}/${META_API_VERSION}/${creds.wabaId}/message_templates?name=${encodeURIComponent(template.name)}`;
      await fetch(url, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${creds.accessToken}` },
      });
    } catch (err) {
      console.warn('[Meta Templates] Notice deleting from Meta:', err.message);
    }
  }

  await prisma.whatsappTemplate.delete({
    where: { id: templateId },
  });

  return { success: true };
}
