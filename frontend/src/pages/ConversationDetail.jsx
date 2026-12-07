import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

const STATUS_COLORS = {
  OPEN: 'bg-green-900/30 text-green-400',
  PENDING: 'bg-yellow-900/30 text-yellow-400',
  RESOLVED: 'bg-blue-900/30 text-blue-400',
  CLOSED: 'bg-slate-700 text-slate-400',
  SPAM: 'bg-red-900/30 text-red-400',
};

const CHANNEL_ICONS = {
  WHATSAPP: '💬',
  INSTAGRAM: '📸',
  FACEBOOK: '👥',
  EMAIL: '✉️',
  PHONE: '📞',
  CHAT: '💭',
};

const PRIORITY_COLORS = {
  LOW: 'bg-gray-900/30 text-gray-400',
  NORMAL: 'bg-slate-700 text-slate-300',
  HIGH: 'bg-orange-900/30 text-orange-400',
  URGENT: 'bg-red-900/30 text-red-400',
};

export function ConversationDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inboxList, setInboxList] = useState([]);
  const [showMobileInbox, setShowMobileInbox] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [contactEmails, setContactEmails] = useState([]);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: '',
    type: 'FOLLOW_UP',
    priority: 'MEDIUM',
    dueDate: '',
    description: '',
  });
  const [quickReplies, setQuickReplies] = useState([]);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashActiveIdx, setSlashActiveIdx] = useState(0);
  const messagesEndRef = useRef(null);
  const chatInputRef = useRef(null);

  useEffect(() => {
    api.getQuickReplies()
      .then((res) => setQuickReplies(res?.data || []))
      .catch(() => {});
  }, []);

  const filteredQuickReplies = quickReplies.filter((qr) => {
    if (!slashQuery) return true;
    const q = slashQuery.toLowerCase();
    return (
      qr.shortcut.toLowerCase().includes(q) ||
      qr.title.toLowerCase().includes(q) ||
      (qr.category || '').toLowerCase().includes(q)
    );
  });

  const expandQuickReplyContent = (content) => {
    const contactName =
      conversation?.contact?.firstName ||
      conversation?.contact?.name ||
      conversation?.contact?.phone ||
      'Cliente';
    return String(content || '').replace(/\{\{\s*contact\.name\s*\}\}/gi, contactName);
  };

  const handleSelectQuickReply = (qr) => {
    const expanded = expandQuickReplyContent(qr.content);
    const updated = newMessage.replace(/(?:^|\s)\/[a-zA-Z0-9_-]*$/, (match) => {
      const prefix = match.startsWith(' ') ? ' ' : '';
      return `${prefix}${expanded}`;
    });
    setNewMessage(updated === newMessage ? expanded : updated);
    setSlashMenuOpen(false);
    setSlashQuery('');
    setSlashActiveIdx(0);
    setTimeout(() => chatInputRef.current?.focus(), 0);
  };

  const handleMessageInputChange = (e) => {
    const val = e.target.value;
    setNewMessage(val);
    const match = val.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
    if (match) {
      setSlashMenuOpen(true);
      setSlashQuery(match[1].toLowerCase());
      setSlashActiveIdx(0);
    } else {
      setSlashMenuOpen(false);
      setSlashQuery('');
    }
  };

  const handleMessageKeyDown = (e) => {
    if (slashMenuOpen && filteredQuickReplies.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashActiveIdx((idx) => (idx + 1) % filteredQuickReplies.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashActiveIdx((idx) => (idx - 1 + filteredQuickReplies.length) % filteredQuickReplies.length);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSelectQuickReply(filteredQuickReplies[slashActiveIdx] || filteredQuickReplies[0]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashMenuOpen(false);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (newMessage.trim() && !sending) {
        handleSend(e);
      }
    }
  };

  const openQuickTask = () => {
    const defaultDate = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const localIso = `${defaultDate.getFullYear()}-${pad(defaultDate.getMonth() + 1)}-${pad(defaultDate.getDate())}T${pad(defaultDate.getHours())}:${pad(defaultDate.getMinutes())}`;
    setTaskForm({
      title: `Seguimiento — ${conversation?.contact?.firstName || conversation?.contact?.name || 'Cliente'}`,
      type: 'FOLLOW_UP',
      priority: 'MEDIUM',
      dueDate: localIso,
      description: '',
    });
    setShowTaskModal(true);
  };

  const handleCreateQuickTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim() || !taskForm.dueDate || savingTask) return;
    setSavingTask(true);
    try {
      await api.createTask({
        title: taskForm.title.trim(),
        type: taskForm.type,
        priority: taskForm.priority,
        dueDate: new Date(taskForm.dueDate).toISOString(),
        description: taskForm.description.trim() || null,
        contactId: conversation?.contactId || null,
        conversationId: conversation?.id || null,
      });
      setShowTaskModal(false);
      alert('Seguimiento agendado en tu calendario.');
    } catch (err) {
      alert(err.message || 'Error al agendar seguimiento');
    } finally {
      setSavingTask(false);
    }
  };

  const openQuickEmail = async () => {
    setEmailSubject(`Seguimiento — ${conversation?.contact?.firstName || 'Cliente'}`);
    setEmailBody('');
    setShowEmailModal(true);
    if (conversation?.contactId) {
      try {
        const logs = await api.getContactEmails(conversation.contactId);
        setContactEmails(Array.isArray(logs) ? logs : []);
      } catch {
        setContactEmails([]);
      }
    }
  };

  const handleSendQuickEmail = async (e) => {
    e.preventDefault();
    if (!conversation?.contactId || sendingEmail) return;
    setSendingEmail(true);
    try {
      await api.sendCrmEmail({
        contactId: conversation.contactId,
        subject: emailSubject,
        message: emailBody,
      });
      const logs = await api.getContactEmails(conversation.contactId).catch(() => []);
      setContactEmails(Array.isArray(logs) ? logs : []);
      setEmailBody('');
      alert('Correo enviado exitosamente.');
    } catch (err) {
      alert(err.message || 'Error enviando correo SMTP');
    } finally {
      setSendingEmail(false);
    }
  };

  const loadInbox = useCallback(async () => {
    try {
      const res = await api.getConversations({ limit: 25, page: 1 });
      setInboxList(res?.data || []);
    } catch (e) {
      console.warn('No se pudo cargar la lista lateral del Inbox:', e.message);
    }
  }, []);

  const loadConversation = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const conv = await api.getConversation(id);
      setConversation(conv);
      setMessages(conv.messages || []);
    } catch (e) {
      console.error(e);
      if (showSpinner) navigate('/conversations');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [id, navigate]);

  // Initial load with full spinner + sidebar inbox list
  useEffect(() => {
    setShowMobileInbox(false);
    loadConversation(true);
    loadInbox();
  }, [loadConversation, loadInbox]);

  // Real-time polling for incoming WhatsApp/Instagram webhook messages (every 4 seconds)
  useEffect(() => {
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible' && !sending) {
        loadConversation(false);
        loadInbox();
      }
    }, 4000);

    return () => clearInterval(pollInterval);
  }, [loadConversation, loadInbox, sending]);

  const scrollToBottom = (behavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  useEffect(() => {
    if (!showMobileInbox) {
      scrollToBottom(loading ? 'auto' : 'smooth');
    }
  }, [messages.length, loading, showMobileInbox]);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || sending) return;

    const text = newMessage.trim();
    const tempId = `temp_${Date.now()}`;

    // Optimistic UI update: render message immediately in chat feed
    const optimisticMessage = {
      id: tempId,
      direction: 'OUTBOUND',
      type: 'TEXT',
      content: text,
      status: 'QUEUED',
      createdAt: new Date().toISOString(),
      sentAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    setNewMessage('');
    setSending(true);

    try {
      const channel = conversation?.channel;
      if (channel === 'WHATSAPP') {
        await api.sendMessage({
          to: conversation.contact?.whatsappId?.replace('+', ''),
          text,
          contactId: conversation.contactId,
          conversationId: conversation.id,
        });
      } else if (channel === 'INSTAGRAM') {
        await api.sendInstagramMessage({
          to: conversation.contact?.instagramId,
          text,
          contactId: conversation.contactId,
          conversationId: conversation.id,
        });
      }

      await loadConversation(false);
    } catch (e) {
      alert(e.message || 'Error al enviar mensaje');
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setNewMessage(text);
    } finally {
      setSending(false);
    }
  };

  const handleClose = async () => {
    if (!confirm('¿Cerrar esta conversación?')) return;
    try {
      await api.closeConversation(id);
      loadConversation(false);
      loadInbox();
    } catch (e) {
      alert(e.message);
    }
  };

  const handleSelectConversation = (convId) => {
    setShowMobileInbox(false);
    if (convId !== id) {
      navigate(`/conversations/${convId}`);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-4 border-sky-500 border-t-transparent"></div>
      </div>
    );
  }

  if (!conversation) return null;

  return (
    <div className="flex h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] sm:h-[calc(100vh-8.5rem)] min-h-[460px] bg-white dark:bg-[#1E293B] sm:border sm:border-slate-700 sm:rounded-2xl overflow-hidden">
      {/* Panel Izquierdo: Lista de Chats (Siempre visible en lg+, alternable en móviles) */}
      <aside
        className={`${ showMobileInbox ? 'flex w-full' : 'hidden' } lg:flex lg:w-80 flex-col border-r border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#111827]/90 shrink-0`}
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">Chats Recientes</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{inboxList.length} conversaciones</p>
          </div>
          {showMobileInbox && (
            <button
              type="button"
              onClick={() => setShowMobileInbox(false)}
              className="lg:hidden px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold"
            >
              Volver al chat ›
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70 overscroll-contain">
          {inboxList.map((item) => {
            const isActive = item.id === id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectConversation(item.id)}
                className={`w-full text-left px-3.5 py-3 flex items-center gap-3 transition-colors min-h-[64px] ${ isActive ? 'bg-sky-600/20 border-l-4 border-sky-500' : 'hover:bg-slate-800/70 active:bg-slate-800' }`}
              >
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-900 dark:text-white text-sm font-bold shrink-0 overflow-hidden">
                  {item.contact?.avatarUrl ? (
                    <img src={item.contact.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover" />
                  ) : (
                    item.contact?.firstName?.charAt(0).toUpperCase() || '?'
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.contact?.firstName} {item.contact?.lastName || ''}
                    </p>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                      {CHANNEL_ICONS[item.channel] || '💬'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.messages?.[0]?.content || 'Sin mensajes'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Panel Derecho: Conversación Activa */}
      <div className={`${showMobileInbox ? 'hidden lg:flex' : 'flex'} flex-1 flex-col min-w-0 bg-white dark:bg-[#1E293B]`}>
        {/* Header del Chat */}
        <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-[#0F172A]/80">
          {/* Botón rápido para volver o alternar lista de chats en teléfonos */}
          <button
            type="button"
            onClick={() => setShowMobileInbox(true)}
            aria-label="Ver lista de chats"
            className="lg:hidden px-2.5 py-2 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-xs font-bold flex items-center gap-1 shrink-0 min-h-[40px]"
          >
            <span>←</span>
            <span>Chats</span>
          </button>

          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300 text-sm sm:text-base font-bold shrink-0 overflow-hidden">
            {conversation.contact?.avatarUrl ? (
              <img src={conversation.contact.avatarUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              conversation.contact?.firstName?.charAt(0).toUpperCase()
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {conversation.contact?.firstName} {conversation.contact?.lastName || ''}
              </h2>
              <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full shrink-0 ${STATUS_COLORS[conversation.status] || ''}`}>
                {conversation.status}
              </span>
              <span className={`hidden sm:inline-block px-2 py-0.5 text-[10px] rounded-full shrink-0 ${PRIORITY_COLORS[conversation.priority] || ''}`}>
                {conversation.priority}
              </span>
              <span className="text-base sm:text-lg shrink-0">{CHANNEL_ICONS[conversation.channel] || '💬'}</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {conversation.contact?.phone || conversation.contact?.email || 'Sin contacto'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openQuickTask}
              className="px-2.5 py-1.5 text-xs font-bold bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 rounded-xl transition-colors min-h-[36px]"
              title="Agendar seguimiento o recordatorio"
            >
              <span className="sm:hidden">⏰</span>
              <span className="hidden sm:inline">⏰ Agendar Seguimiento</span>
            </button>
            <button
              type="button"
              onClick={openQuickEmail}
              className="px-2.5 py-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl transition-colors min-h-[36px]"
              title="Enviar correo corporativo"
            >
              <span className="sm:hidden">✉️</span>
              <span className="hidden sm:inline">✉️ Enviar Email</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/quotes?contactId=${conversation.contactId}`)}
              className="px-2.5 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white rounded-xl transition-colors min-h-[36px]"
              title="Crear nueva cotización PDF"
            >
              <span className="sm:hidden">📄</span>
              <span className="hidden sm:inline">📄 Nueva Cotización</span>
            </button>
            {conversation.status !== 'CLOSED' && (
              <button
                onClick={handleClose}
                className="px-2.5 sm:px-3 py-1.5 text-xs font-bold bg-red-900/30 text-red-400 hover:bg-red-900/50 border border-red-700/70 rounded-xl transition-colors min-h-[36px]"
              >
                Cerrar
              </button>
            )}
          </div>
        </div>

        {/* Feed de Mensajes */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 sm:space-y-4 overscroll-contain">
          {messages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-slate-500 text-sm">
              <p>No hay mensajes en esta conversación</p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.direction === 'OUTBOUND' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] sm:max-w-[70%] px-3.5 py-2 rounded-2xl shadow-sm ${ msg.direction === 'OUTBOUND' ? 'bg-sky-600 text-white rounded-tr-none' : 'bg-slate-700 text-white rounded-tl-none' }`}
                >
                  <p className="text-sm whitespace-pre-wrap break-words">{msg.content}</p>
                  <div className="flex items-center justify-end gap-1.5 mt-1 text-[10px] opacity-80">
                    <span>
                      {new Date(msg.sentAt || msg.createdAt).toLocaleTimeString('es-MX', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {msg.direction === 'OUTBOUND' && (
                      <span
                        className={
                          msg.status === 'READ'
                            ? 'text-emerald-300'
                            : msg.status === 'DELIVERED'
                            ? 'text-sky-200'
                            : 'text-slate-300'
                        }
                      >
                        {msg.status === 'READ' ? '✓✓' : msg.status === 'DELIVERED' ? '✓' : '🕒'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Caja de Entrada Táctil con Safe-Area + Menú Slash (/) */}
        {conversation.status !== 'CLOSED' && (
          <form
            onSubmit={handleSend}
            className="relative p-2.5 sm:p-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827]/90 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:pb-4"
          >
            {/* Menú flotante de Respuestas Rápidas (/) */}
            {slashMenuOpen && (
              <div className="absolute left-2.5 right-2.5 sm:left-4 sm:right-4 bottom-full mb-2 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden z-40">
                <div className="px-3.5 py-2 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    ⚡ Respuestas Rápidas (/)
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/settings')}
                    className="text-sky-600 dark:text-sky-400 hover:underline font-semibold"
                  >
                    Gestionar atajos →
                  </button>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredQuickReplies.length > 0 ? (
                    filteredQuickReplies.map((qr, idx) => (
                      <button
                        key={qr.id}
                        type="button"
                        onClick={() => handleSelectQuickReply(qr)}
                        className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-start justify-between gap-3 ${
                          idx === slashActiveIdx
                            ? 'bg-sky-50 dark:bg-sky-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                              /{qr.shortcut}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {qr.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                            {expandQuickReplyContent(qr.content)}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                          {qr.category}
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      No hay atajos que coincidan con "/{slashQuery}".
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex gap-2 items-end">
              <textarea
                ref={chatInputRef}
                rows={1}
                value={newMessage}
                onChange={handleMessageInputChange}
                onKeyDown={handleMessageKeyDown}
                placeholder="Escribe un mensaje o / para respuestas rápidas..."
                disabled={sending}
                className="flex-1 px-3.5 py-2.5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-500 focus:ring-2 focus:ring-sky-500 focus:border-transparent outline-none min-h-[44px] max-h-32 resize-y"
              />
              <button
                type="button"
                onClick={() => {
                  setSlashQuery('');
                  setSlashActiveIdx(0);
                  setSlashMenuOpen((o) => !o);
                }}
                title="Atajos rápidos (/)"
                className="px-3 py-2.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 rounded-xl text-sm font-bold transition-colors min-h-[44px] shrink-0"
              >
                ⚡
              </button>
              <button
                type="submit"
                disabled={sending || !newMessage.trim()}
                className="px-4 sm:px-6 py-2.5 bg-sky-600 hover:bg-sky-500 active:scale-95 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-all min-h-[44px] shrink-0"
              >
                {sending ? '...' : 'Enviar'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Modal Rápido de Correo Corporativo desde el Chat */}
      {showEmailModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                ✉️ Enviar Email a {conversation.contact?.firstName}
              </h3>
              <button
                type="button"
                onClick={() => setShowEmailModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            {!conversation.contact?.email ? (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-700 dark:text-amber-300">
                ⚠️ Este contacto no tiene un correo electrónico registrado en su ficha.
              </div>
            ) : (
              <form onSubmit={handleSendQuickEmail} className="space-y-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Destinatario: <strong className="text-slate-900 dark:text-white">{conversation.contact.email}</strong>
                </div>
                <input
                  type="text"
                  required
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder="Asunto del correo"
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                />
                <textarea
                  rows={4}
                  required
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                  placeholder="Escribe el mensaje corporativo..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEmailModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    Cerrar
                  </button>
                  <button
                    type="submit"
                    disabled={sendingEmail}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-50"
                  >
                    {sendingEmail ? 'Enviando...' : 'Enviar Correo'}
                  </button>
                </div>
              </form>
            )}

            {contactEmails.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Historial reciente ({contactEmails.length})
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {contactEmails.map((em) => (
                    <div
                      key={em.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/70 dark:border-slate-800 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{em.subject}</div>
                        <div className="text-[10px] text-slate-500">
                          {new Date(em.sentAt).toLocaleString('es-VE')} • {em.user?.name || 'Sistema'}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          em.status === 'SENT'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {em.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Rápido para Agendar Seguimiento desde el Chat */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                ⏰ Agendar Seguimiento
              </h3>
              <button
                type="button"
                onClick={() => setShowTaskModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateQuickTask} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Título de la tarea *
                </label>
                <input
                  type="text"
                  required
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Tipo
                  </label>
                  <select
                    value={taskForm.type}
                    onChange={(e) => setTaskForm({ ...taskForm, type: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                  >
                    <option value="FOLLOW_UP">🔄 Seguimiento</option>
                    <option value="CALL">📞 Llamada</option>
                    <option value="MEETING">🤝 Reunión</option>
                    <option value="WHATSAPP">💬 WhatsApp</option>
                    <option value="EMAIL">✉️ Correo</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                  >
                    <option value="LOW">Baja</option>
                    <option value="MEDIUM">Media</option>
                    <option value="HIGH">Alta</option>
                    <option value="URGENT">Urgente</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Fecha y Hora *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={taskForm.dueDate}
                  onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Notas (opcional)
                </label>
                <textarea
                  rows={2}
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  placeholder="Ej. Confirmar comprobante de pago..."
                  className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowTaskModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingTask}
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {savingTask ? 'Agendando...' : 'Agendar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
