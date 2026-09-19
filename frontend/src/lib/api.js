const API_BASE = '/api';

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
};

export { ApiError };