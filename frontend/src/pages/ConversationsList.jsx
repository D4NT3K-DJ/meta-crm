import { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';

const STATUS_COLORS = {
  OPEN: 'bg-green-900/30 text-green-400 border border-green-800/40',
  PENDING: 'bg-yellow-900/30 text-yellow-400 border border-yellow-800/40',
  RESOLVED: 'bg-blue-900/30 text-blue-400 border border-blue-800/40',
  CLOSED: 'bg-slate-700/70 text-slate-300 border border-slate-600/40',
  SPAM: 'bg-red-900/30 text-red-400 border border-red-800/40',
};

const CHANNEL_ICONS = {
  WHATSAPP: '💚',
  INSTAGRAM: '📷',
  FACEBOOK: '📘',
  EMAIL: '✉️',
  PHONE: '📞',
  CHAT: '💬',
};

const PRIORITY_COLORS = {
  LOW: 'bg-gray-900/30 text-gray-400',
  NORMAL: 'bg-slate-700 text-slate-300',
  HIGH: 'bg-orange-900/30 text-orange-400',
  URGENT: 'bg-red-900/30 text-red-400',
};

const STATUS_TABS = [
  { value: '', label: 'Todas' },
  { value: 'OPEN', label: 'Abiertas' },
  { value: 'PENDING', label: 'Pendientes' },
  { value: 'RESOLVED', label: 'Resueltas' },
  { value: 'CLOSED', label: 'Cerradas' },
];

export function Conversations() {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [filters, setFilters] = useState({ status: '', page: 1 });
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    loadConversations();
  }, [filters]);

  const loadConversations = async () => {
    setLoading(true);
    try {
      const res = await api.getConversations(filters);
      setConversations(res.data || []);
      setMeta(res.meta || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((conv) => {
      const fullName = `${conv.contact?.firstName || ''} ${conv.contact?.lastName || ''}`.toLowerCase();
      const phone = (conv.contact?.phone || '').toLowerCase();
      const lastMsg = (conv.messages?.[0]?.content || '').toLowerCase();
      return fullName.includes(q) || phone.includes(q) || lastMsg.includes(q);
    });
  }, [conversations, searchTerm]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Bandeja de Entrada (Inbox)</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Toca un chat para responder en tiempo real por WhatsApp o Instagram
          </p>
        </div>
      </div>

      {/* Filters & Mobile-Friendly Search */}
      <div className="bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar contacto, teléfono o mensaje..."
            className="flex-1 px-3.5 py-2.5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:ring-2 focus:ring-sky-500 focus:border-transparent outline-none"
          />
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
            className="hidden sm:block px-4 py-2 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-sky-500 focus:border-transparent outline-none w-48"
          >
            <option value="">Todos los estados</option>
            <option value="OPEN">Abiertas</option>
            <option value="PENDING">Pendientes</option>
            <option value="RESOLVED">Resueltas</option>
            <option value="CLOSED">Cerradas</option>
            <option value="SPAM">Spam</option>
          </select>
        </div>

        {/* Scrollable Status Chips on Mobile */}
        <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {STATUS_TABS.map((tab) => {
            const active = filters.status === tab.value;
            return (
              <button
                key={tab.value || 'ALL'}
                type="button"
                onClick={() => setFilters({ ...filters, status: tab.value, page: 1 })}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${ active ? 'bg-sky-600 text-white shadow' : 'bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-700' }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile Native Inbox List (< 768px) */}
      <div className="md:hidden bg-slate-50 dark:bg-[#1E293B]/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden divide-y divide-slate-200/70 dark:divide-slate-700/70">
        {loading ? (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2 text-sm">
            <div className="animate-spin rounded-full h-5 w-5 border-2 border-sky-500 border-t-transparent"></div>
            Cargando chats...
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm">No hay conversaciones</div>
        ) : (
          filteredConversations.map((conv) => (
            <Link
              key={conv.id}
              to={`/conversations/${conv.id}`}
              className="flex items-center gap-3 p-3.5 active:bg-slate-700/70 transition-colors min-h-[72px]"
            >
              <div className="relative shrink-0">
                <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-800 dark:text-slate-200 text-base font-bold overflow-hidden">
                  {conv.contact?.avatarUrl ? (
                    <img src={conv.contact.avatarUrl} alt="" className="w-12 h-12 rounded-full object-cover" />
                  ) : (
                    conv.contact?.firstName?.charAt(0).toUpperCase() || '?'
                  )}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 text-xs bg-white dark:bg-[#111827] rounded-full w-5 h-5 flex items-center justify-center border border-slate-200 dark:border-slate-700">
                  {CHANNEL_ICONS[conv.channel] || '💬'}
                </span>
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-slate-900 dark:text-white text-sm truncate">
                    {conv.contact?.firstName} {conv.contact?.lastName || ''}
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {conv.lastMessageAt
                      ? new Date(conv.lastMessageAt).toLocaleTimeString('es-MX', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {conv.messages?.[0]?.content || 'Sin mensajes aún'}
                </p>
                <div className="flex items-center justify-between mt-1.5">
                  <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${STATUS_COLORS[conv.status] || 'bg-slate-700 text-slate-300'}`}>
                    {conv.status}
                  </span>
                  <span className="text-[11px] text-sky-400 font-semibold">Abrir chat ›</span>
                </div>
              </div>
            </Link>
          ))
        )}
      </div>

      {/* Desktop Table (>= 768px) */}
      <div className="hidden md:block bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 dark:bg-[#0F172A]/70 border-b border-slate-200 dark:border-slate-700">
              <tr className="text-left text-sm text-slate-500 dark:text-slate-400">
                <th className="p-4 font-medium">Contacto</th>
                <th className="p-4 font-medium">Canal</th>
                <th className="p-4 font-medium">Estado</th>
                <th className="p-4 font-medium hidden lg:table-cell">Prioridad</th>
                <th className="p-4 font-medium">Último mensaje</th>
                <th className="p-4 font-medium hidden lg:table-cell">Asignado</th>
                <th className="p-4 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500 dark:text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <div className="animate-spin rounded-full h-6 w-6 border-2 border-sky-500 border-t-transparent"></div>
                      Cargando...
                    </div>
                  </td>
                </tr>
              ) : filteredConversations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-500 dark:text-slate-400">No hay conversaciones</td>
                </tr>
              ) : (
                filteredConversations.map((conv) => (
                  <tr key={conv.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                    <td className="p-4">
                      <Link to={`/conversations/${conv.id}`} className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-300 text-sm font-bold shrink-0">
                          {conv.contact?.avatarUrl ? (
                            <img src={conv.contact.avatarUrl} alt="" className="w-10 h-10 rounded-full object-cover" />
                          ) : (
                            conv.contact?.firstName?.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-white truncate">
                            {conv.contact?.firstName} {conv.contact?.lastName || ''}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                            {conv.messages?.[0]?.content || 'Sin mensajes'}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="p-4">
                      <span className="text-xl">{CHANNEL_ICONS[conv.channel] || '💬'}</span>
                      <span className="ml-1.5 text-xs text-slate-500 dark:text-slate-400">{conv.channel}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 text-xs rounded-full ${STATUS_COLORS[conv.status] || 'bg-slate-700 text-slate-300'}`}>
                        {conv.status}
                      </span>
                    </td>
                    <td className="p-4 hidden lg:table-cell">
                      <span className={`px-2 py-0.5 text-xs rounded-full ${PRIORITY_COLORS[conv.priority] || 'bg-slate-700 text-slate-300'}`}>
                        {conv.priority}
                      </span>
                    </td>
                    <td className="p-4 text-sm text-slate-500 dark:text-slate-400">
                      {conv.lastMessageAt
                        ? new Date(conv.lastMessageAt).toLocaleString('es-MX', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Nunca'}
                    </td>
                    <td className="p-4 hidden lg:table-cell text-sm text-slate-500 dark:text-slate-400">
                      {conv.assignee?.name || 'Sin asignar'}
                    </td>
                    <td className="p-4">
                      <Link
                        to={`/conversations/${conv.id}`}
                        className="px-3 py-1.5 text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white rounded-lg transition-colors"
                      >
                        Abrir
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {meta.totalPages > 1 && (
        <div className="px-4 py-3 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between">
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Mostrando {(meta.page - 1) * meta.limit + 1} - {Math.min(meta.page * meta.limit, meta.total)} de {meta.total}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
              disabled={filters.page === 1}
              className="px-3 py-1.5 text-xs sm:text-sm bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              Anterior
            </button>
            <button
              onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
              disabled={filters.page >= meta.totalPages}
              className="px-3 py-1.5 text-xs sm:text-sm bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
