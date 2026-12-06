import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { api } from '../lib/api';
import { useOrganization } from '../context/OrganizationContext';

/**
 * Mensajes de bienvenida y sugerencias rápidas iniciales
 */
const DEFAULT_SUGGESTIONS = [
  '¿Cómo conecto WhatsApp Cloud API?',
  '¿Cómo configurar Pago Móvil o Cashea?',
  '¿Cómo mover prospectos en el Pipeline?',
  '¿Cómo personalizar el logo y colores?',
];

const INITIAL_MESSAGE = {
  id: 'init-1',
  sender: 'ai',
  text: '¡Hola! 👋 Soy tu copiloto de asistencia del CRM. Estoy aquí para guiarte en la configuración de canales de Meta, pasarelas de pago, embudos y contactos. ¿En qué puedo apoyarte hoy?',
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
};

export function AICompanion() {
  const { organization } = useOrganization();
  const primaryColor = organization?.primaryColor || '#0284c7';

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [hasUnread, setHasUnread] = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll al final del contenedor de mensajes
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
      setHasUnread(false);
      // Foco en el input al abrir
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen, messages, scrollToBottom]);

  // Manejador de envío memoizado para evitar re-renders innecesarios
  const handleSendMessage = useCallback(async (textToSend) => {
    const text = (typeof textToSend === 'string' ? textToSend : inputMessage).trim();
    if (!text || isLoading) return;

    const userMsgId = `user-${Date.now()}`;
    const userMessage = {
      id: userMsgId,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputMessage('');
    setIsLoading(true);

    try {
      // Historial para contexto multi-turno
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        content: m.text,
      }));

      const res = await api.sendAssistantMessage({
        message: text,
        history: historyPayload,
      });

      const aiReplyText = res.reply || res.message || 'He recibido tu consulta. ¿En qué más puedo orientarte?';

      const aiMessage = {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        text: aiReplyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, aiMessage]);
      if (!isOpen) {
        setHasUnread(true);
      }
    } catch (error) {
      console.warn('Fallback al asistente de soporte:', error);
      const fallbackMessage = {
        id: `ai-err-${Date.now()}`,
        sender: 'ai',
        text: 'Puedo asistirte con cualquiera de las secciones del CRM: Conexión de WhatsApp/Instagram, Tablero de Pipeline Kanban, Configuración de Marca Blanca o Registro de Pasarelas de Pago.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, fallbackMessage]);
    } finally {
      setIsLoading(false);
    }
  }, [inputMessage, isLoading, messages, isOpen]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleClearHistory = () => {
    setMessages([INITIAL_MESSAGE]);
  };

  // Renderizado optimizado
  return (
    <>
      {/* 1. VENTANA DE CHAT FLOTANTE */}
      <div
        className={`fixed bottom-24 right-6 z-50 w-[380px] sm:w-[410px] max-w-[calc(100vw-2rem)] h-[540px] max-h-[calc(100vh-8rem)] rounded-2xl shadow-2xl flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden transition-all duration-300 ease-out origin-bottom-right ${
          isOpen
            ? 'opacity-100 scale-100 pointer-events-auto translate-y-0'
            : 'opacity-0 scale-95 pointer-events-none translate-y-4'
        }`}
      >
        {/* Encabezado del Panel */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0 shadow-sm"
              style={{ backgroundColor: primaryColor }}
            >
              🤖
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  Copiloto CRM
                </h3>
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800/80">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>
                  En línea
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Asistencia y guía de plataforma
              </p>
            </div>
          </div>

          {/* Acciones del Encabezado */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleClearHistory}
              title="Limpiar conversación"
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors text-xs"
            >
              🗑️
            </button>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-white rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors text-sm font-bold"
              aria-label="Cerrar asistente"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Cuerpo de Mensajes con Scroll Automático */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50 dark:bg-slate-900/40">
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';
            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs shrink-0 mt-0.5"
                    style={{ backgroundColor: primaryColor }}
                  >
                    🤖
                  </div>
                )}

                <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} max-w-[82%]`}>
                  <div
                    className={`px-3.5 py-2.5 text-xs leading-relaxed rounded-2xl shadow-sm ${
                      isUser
                        ? 'bg-slate-900 text-white dark:bg-sky-600 dark:text-white rounded-tr-none font-medium'
                        : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700/80 rounded-tl-none'
                    }`}
                  >
                    {msg.text}
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 px-1">
                    {msg.timestamp}
                  </span>
                </div>
              </div>
            );
          })}

          {/* Typing Indicator */}
          {isLoading && (
            <div className="flex gap-2.5 items-end justify-start">
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs shrink-0"
                style={{ backgroundColor: primaryColor }}
              >
                🤖
              </div>
              <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl rounded-tl-none px-4 py-3 shadow-sm flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-500 animate-bounce"></span>
                <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-500 animate-bounce [animation-delay:0.2s]"></span>
                <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-500 animate-bounce [animation-delay:0.4s]"></span>
              </div>
            </div>
          )}

          {/* Sugerencias Rápidas Iniciales (Sólo si hay 1 mensaje) */}
          {messages.length === 1 && !isLoading && (
            <div className="pt-2">
              <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                Consultas Frecuentes
              </p>
              <div className="flex flex-col gap-1.5">
                {DEFAULT_SUGGESTIONS.map((sug, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendMessage(sug)}
                    className="text-left text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700/80 rounded-xl px-3 py-2 transition-all shadow-xs flex items-center justify-between group"
                  >
                    <span>{sug}</span>
                    <span className="text-slate-400 group-hover:translate-x-0.5 transition-transform">→</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Caja de Entrada de Mensajes */}
        <div className="p-3 bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Hazme una pregunta sobre el CRM..."
              disabled={isLoading}
              className="flex-1 px-3.5 py-2.5 text-xs bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isLoading || !inputMessage.trim()}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white disabled:opacity-40 transition-all shrink-0 shadow-md"
              style={{ backgroundColor: primaryColor }}
              title="Enviar mensaje"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </form>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 px-1">
            <span>Presiona Enter para enviar</span>
            <span>Meta CRM Copilot • IA</span>
          </div>
        </div>
      </div>

      {/* 2. BOTÓN FLOTANTE CIRCULAR ELEGANTE */}
      {/* Ubicación requerida: fixed bottom-6 right-6 z-50 */}
      <div className="fixed bottom-6 right-6 z-50">
        <button
          onClick={() => setIsOpen((prev) => !prev)}
          className="relative w-14 h-14 rounded-full shadow-2xl flex items-center justify-center text-white font-extrabold transition-all duration-300 hover:scale-105 active:scale-95 group focus:outline-none"
          style={{
            backgroundColor: primaryColor,
            boxShadow: `0 10px 25px -5px ${primaryColor}66`,
          }}
          title={isOpen ? 'Cerrar Asistente' : 'Abrir Copiloto de Soporte IA'}
          aria-expanded={isOpen}
        >
          {/* Indicador de mensaje no leído */}
          {hasUnread && !isOpen && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-white dark:border-slate-950"></span>
            </span>
          )}

          {/* Icono animado de apertura/cierre */}
          <div className="relative w-6 h-6 flex items-center justify-center transition-transform duration-300">
            {isOpen ? (
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <span className="text-2xl select-none group-hover:rotate-12 transition-transform">
                🤖
              </span>
            )}
          </div>
        </button>
      </div>
    </>
  );
}
