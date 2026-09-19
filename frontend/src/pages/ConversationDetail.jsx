import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';

export function ConversationDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    loadConversation();
  }, [id]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const loadConversation = async () => {
    setLoading(true);
    try {
      const conv = await api.getConversation(id);
      setConversation(conv);
      setMessages(conv.messages || []);
    } catch (e) {
      console.error(e);
      navigate('/conversations');
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || sending) return;

    const text = newMessage.trim();
    setNewMessage('');
    setSending(true);

    try {
      const channel = conversation.channel;
      if (channel === 'WHATSAPP') {
        await api.sendMessage({
          to: conversation.contact.whatsappId?.replace('+', ''),
          text,
          contactId: conversation.contactId,
          conversationId: conversation.id,
        });
      } else if (channel === 'INSTAGRAM') {
        await api.sendInstagramMessage({
          to: conversation.contact.instagramId,
          text,
          contactId: conversation.contactId,
          conversationId: conversation.id,
        });
      }
      // Messages will appear via webhook or we can add optimistically
      loadConversation();
    } catch (e) {
      alert(e.message || 'Error al enviar mensaje');
      setNewMessage(text);
    } finally {
      setSending(false);
    }
  };

  const handleClose = async () => {
    if (!confirm('¿Cerrar esta conversación?')) return;
    try {
      await api.closeConversation(id);
      loadConversation();
    } catch (e) {
      alert(e.message);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent"></div>
      </div>
    );
  }

  if (!conversation) return null;

  const statusColors = {
    OPEN: 'bg-green-900/30 text-green-400',
    PENDING: 'bg-yellow-900/30 text-yellow-400',
    RESOLVED: 'bg-blue-900/30 text-blue-400',
    CLOSED: 'bg-slate-700 text-slate-400',
    SPAM: 'bg-red-900/30 text-red-400',
  };

  const channelIcons = {
    WHATSAPP: '💚',
    INSTAGRAM: '📷',
    FACEBOOK: '📘',
    EMAIL: '✉️',
    PHONE: '📞',
    CHAT: '💬',
  };

  return (
    <div className="flex flex-col h-[calc(100vh-200px)] min-h-[500px] bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-4 p-4 border-b border-slate-700 bg-slate-900/50">
        <div className="w-12 h-12 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 text-lg font-medium">
          {conversation.contact?.avatarUrl ? (
            <img src={conversation.contact.avatarUrl} alt="" className="w-12 h-12 rounded-full" />
          ) : (
            conversation.contact?.firstName?.charAt(0).toUpperCase()
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold text-white truncate">
              {conversation.contact?.firstName} {conversation.contact?.lastName || ''}
            </h2>
            <span className={`px-2 py-0.5 text-xs rounded-full ${statusColors[conversation.status]}`}>
              {conversation.status}
            </span>
            <span className={`px-2 py-0.5 text-xs rounded-full ${priorityColors[conversation.priority]}`}>
              {conversation.priority}
            </span>
            <span className="text-xl">{channelIcons[conversation.channel] || '💬'}</span>
          </div>
          <p className="text-xs text-slate-400 truncate">
            {conversation.contact?.email || conversation.contact?.phone || 'Sin contacto'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {conversation.status !== 'CLOSED' && (
            <button
              onClick={handleClose}
              className="px-3 py-1.5 text-sm bg-red-900/30 text-red-400 hover:bg-red-900/50 border border-red-700 rounded-lg transition-colors"
            >
              Cerrar
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4" ref={messagesEndRef}>
        {messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-slate-500">
            <p>No hay mensajes en esta conversación</p>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.direction === 'OUTBOUND' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[70%] px-4 py-2 rounded-2xl ${
                  msg.direction === 'OUTBOUND'
                    ? 'bg-primary-600 text-white rounded-tr-none'
                    : 'bg-slate-700 text-white rounded-tl-none'
                }`}
              >
                <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                <div className="flex items-center gap-2 mt-1 text-xs opacity-70">
                  <span>{new Date(msg.sentAt || msg.createdAt).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</span>
                  {msg.direction === 'OUTBOUND' && (
                    <span className={`flex items-center gap-1 ${
                      msg.status === 'READ' ? 'text-green-300' :
                      msg.status === 'DELIVERED' ? 'text-blue-300' :
                      'text-slate-400'
                    }`}>
                      {msg.status === 'READ' ? '✓✓' : msg.status === 'DELIVERED' ? '✓' : '⏳'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      {conversation.status !== 'CLOSED' && (
        <form onSubmit={handleSend} className="p-4 border-t border-slate-700 bg-slate-900/50">
          <div className="flex gap-2">
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Escribe un mensaje..."
              disabled={sending}
              className="flex-1 px-4 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
            />
            <button
              type="submit"
              disabled={sending || !newMessage.trim()}
              className="px-6 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg font-medium transition-colors"
            >
              {sending ? 'Enviando...' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

const priorityColors = {
  LOW: 'bg-gray-900/30 text-gray-400',
  NORMAL: 'bg-slate-700 text-slate-300',
  HIGH: 'bg-orange-900/30 text-orange-400',
  URGENT: 'bg-red-900/30 text-red-400',
};