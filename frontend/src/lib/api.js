const API_BASE = import.meta.env?.VITE_API_BASE_URL || '/api';

class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

async function request(endpoint, options = {}) {
  const token = localStorage.getItem('auth_token');
  
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };
  
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && !endpoint.startsWith('/auth/login')) {
      // Invalidate expired token
      localStorage.removeItem('auth_token');
    }
    throw new ApiError(data.error || 'Request failed', response.status, data);
  }

  return data;
}

export const api = {
  // Auth
  login: (email, password) => request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }),
  
  register: (email, password, name) => request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, name }),
  }),
  
  me: () => request('/auth/me'),

  // Contacts
  getContacts: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/contacts${qs ? `?${qs}` : ''}`);
  },
  
  getContact: (id) => request(`/contacts/${id}`),
  
  createContact: (data) => request('/contacts', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  updateContact: (id, data) => request(`/contacts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  
  deleteContact: (id) => request(`/contacts/${id}`, {
    method: 'DELETE',
  }),
  
  bulkContacts: (data) => request('/contacts/bulk', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // Conversations
  getConversations: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/conversations${qs ? `?${qs}` : ''}`);
  },
  
  getConversation: (id) => request(`/conversations/${id}`),
  
  createConversation: (data) => request('/conversations', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  updateConversation: (id, data) => request(`/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  
  assignConversation: (id, assigneeId) => request(`/conversations/${id}/assign`, {
    method: 'POST',
    body: JSON.stringify({ assigneeId }),
  }),
  
  closeConversation: (id) => request(`/conversations/${id}/close`, {
    method: 'POST',
  }),

  // Pipeline
  getPipelines: () => request('/pipeline/pipelines'),
  
  getPipeline: (id) => request(`/pipeline/pipelines/${id}`),
  
  getPipelineKanban: (id) => request(`/pipeline/pipelines/${id}/kanban`),
  
  createPipeline: (data) => request('/pipeline/pipelines', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  updatePipeline: (id, data) => request(`/pipeline/pipelines/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  
  deletePipeline: (id) => request(`/pipeline/pipelines/${id}`, {
    method: 'DELETE',
  }),
  
  createStage: (pipelineId, data) => request(`/pipeline/pipelines/${pipelineId}/stages`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  updateStage: (id, data) => request(`/pipeline/stages/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  
  deleteStage: (id) => request(`/pipeline/stages/${id}`, {
    method: 'DELETE',
  }),
  
  getEntries: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/pipeline/entries${qs ? `?${qs}` : ''}`);
  },
  
  createEntry: (data) => request('/pipeline/entries', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  moveEntry: (id, stageId) => request(`/pipeline/entries/${id}/move`, {
    method: 'PATCH',
    body: JSON.stringify({ stageId }),
  }),
  
  updateEntry: (id, data) => request(`/pipeline/entries/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  
  deleteEntry: (id) => request(`/pipeline/entries/${id}`, {
    method: 'DELETE',
  }),

  // Messages
  getMessages: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/messages${qs ? `?${qs}` : ''}`);
  },
  
  sendMessage: (data) => request('/whatsapp/messages', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  sendTemplateMessage: (data) => request('/whatsapp/messages/template', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  sendInstagramMessage: (data) => request('/instagram/messages', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // Activities
  getActivities: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/activities${qs ? `?${qs}` : ''}`);
  },
  
  getUpcomingActivities: () => request('/activities/upcoming'),
  
  createActivity: (data) => request('/activities', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  updateActivity: (id, data) => request(`/activities/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  
  completeActivity: (id) => request(`/activities/${id}/complete`, {
    method: 'POST',
  }),
  
  reopenActivity: (id) => request(`/activities/${id}/reopen`, {
    method: 'POST',
  }),
  
  deleteActivity: (id) => request(`/activities/${id}`, {
    method: 'DELETE',
  }),

  // Tags
  getTags: () => request('/tags'),
  
  createTag: (data) => request('/tags', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  
  updateTag: (id, data) => request(`/tags/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  
  deleteTag: (id) => request(`/tags/${id}`, {
    method: 'DELETE',
  }),

  // WhatsApp
  getWhatsAppTemplates: () => request('/whatsapp/templates'),
  
  getWhatsAppPhoneNumber: () => request('/whatsapp/phone-number'),

  // Instagram
  getInstagramAccount: () => request('/instagram/account'),
  
  getInstagramMedia: () => request('/instagram/media'),

  // Organization & White-Label
  getPublicBranding: () => request('/public/branding'),
  getOrganization: () => request('/organization'),
  updateOrganization: (data) => request('/organization', {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  uploadBrandingImage: (data) => request('/organization/branding/upload', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  getIntegration: () => request('/organization/integration'),
  updateIntegration: (data) => request('/organization/integration', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  getAiConfig: () => request('/organization/ai'),
  updateAiConfig: (data) => request('/organization/ai', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // Payment Gateways
  getPaymentConfig: () => request('/organization/payments'),
  updatePaymentConfig: (data) => request('/organization/payments', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // AI Assistant Copilot
  sendAssistantMessage: (data) => request('/assistant/chat', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // SaaS Billing & Subscriptions
  getSubscription: () => request('/billing/subscription'),
  getInvoices: () => request('/billing/invoices'),
  reportPayment: (data) => request('/billing/report-payment', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  redeemGiftCard: (code) => request('/billing/redeem-giftcard', {
    method: 'POST',
    body: JSON.stringify({ code }),
  }),
  getAdminPendingInvoices: () => request('/billing/admin/pending'),
  verifyInvoice: (id, action, rejectionReason) => request(`/billing/admin/invoices/${id}/verify`, {
    method: 'POST',
    body: JSON.stringify({ action, rejectionReason }),
  }),
  getAdminGiftCards: () => request('/billing/admin/giftcards'),
  createGiftCard: (data) => request('/billing/admin/giftcards', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // Campaigns & WhatsApp Official Templates
  getTemplates: () => request('/campaigns/templates'),
  createTemplate: (data) => request('/campaigns/templates', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  syncTemplates: () => request('/campaigns/templates/sync', {
    method: 'POST',
  }),
  deleteTemplate: (id) => request(`/campaigns/templates/${id}`, {
    method: 'DELETE',
  }),

  getCampaigns: () => request('/campaigns'),
  getCampaign: (id) => request(`/campaigns/${id}`),
  previewAudience: (data) => request('/campaigns/preview-audience', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  createCampaign: (data) => request('/campaigns', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  launchCampaign: (id) => request(`/campaigns/${id}/launch`, {
    method: 'POST',
  }),
  deleteCampaign: (id) => request(`/campaigns/${id}`, {
    method: 'DELETE',
  }),

  // Analytics & Advisor Audit
  getAgentAnalytics: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/analytics/agents${qs ? `?${qs}` : ''}`);
  },
  getAuditConversations: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/analytics/audit-conversations${qs ? `?${qs}` : ''}`);
  },
  getConversationTranscript: (id) => request(`/analytics/conversations/${id}/transcript`),
  auditConversation: (id, data) => request(`/analytics/conversations/${id}/audit`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),

  // Web Forms & Mini-Landing Pages
  getForms: () => request('/forms'),
  createForm: (data) => request('/forms', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateForm: (id, data) => request(`/forms/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  deleteForm: (id) => request(`/forms/${id}`, {
    method: 'DELETE',
  }),
  getFormSubmissions: (id, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/forms/${id}/submissions${qs ? `?${qs}` : ''}`);
  },

  // Public Form Endpoints
  getPublicForm: (slug) => request(`/public/forms/${slug}`),
  submitPublicForm: (slug, data) => request(`/public/forms/${slug}/submit`, {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // n8n & External Webhooks Integration
  getWebhookSettings: () => request('/settings/webhooks'),
  rotateN8nToken: () => request('/settings/webhooks/token', {
    method: 'POST',
  }),
  saveWebhookSettings: (data) => request('/settings/webhooks', {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  testOutgoingWebhook: (data = {}) => request('/settings/webhooks/test', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  // Corporate Email (SMTP) & PDF Quotes
  getEmailSettings: () => request('/settings/email'),
  saveEmailSettings: (data) => request('/settings/email', {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  testEmailSettings: () => request('/settings/email/test', {
    method: 'POST',
  }),
  sendCrmEmail: (data) => request('/emails/send', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  getContactEmails: (contactId) => request(`/contacts/${contactId}/emails`),

  getQuotes: () => request('/quotes'),
  createQuote: (data) => request('/quotes', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateQuoteStatus: (id, status) => request(`/quotes/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  }),
  downloadQuotePdf: async (id, filename = 'cotizacion.pdf') => {
    const token = localStorage.getItem('auth_token');
    const res = await fetch(`${API_BASE}/quotes/${id}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('No se pudo descargar el PDF');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Agenda, Tasks & Real-Time Reminders
  getTasks: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/tasks${qs ? `?${qs}` : ''}`);
  },
  getUpcomingTaskAlerts: () => request('/tasks/upcoming-alerts'),
  createTask: (data) => request('/tasks', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateTask: (id, data) => request(`/tasks/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  completeTask: (id, outcomeNotes = null) => request(`/tasks/${id}/complete`, {
    method: 'PATCH',
    body: JSON.stringify({ outcomeNotes }),
  }),
  deleteTask: (id) => request(`/tasks/${id}`, {
    method: 'DELETE',
  }),

  // Onboarding Wizard & Quick Replies (/)
  completeOnboarding: (data) => request('/organization/complete-onboarding', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  getQuickReplies: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/quick-replies${qs ? `?${qs}` : ''}`);
  },
  createQuickReply: (data) => request('/quick-replies', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  updateQuickReply: (id, data) => request(`/quick-replies/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  deleteQuickReply: (id) => request(`/quick-replies/${id}`, {
    method: 'DELETE',
  }),
};

export { ApiError };