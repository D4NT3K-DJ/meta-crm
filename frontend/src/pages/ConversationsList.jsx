import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';

export function Conversations() {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [filters, setFilters] = useState({ status: '', page: 1 });

  useEffect(() => {
    loadConversations();
  }, [filters]);

  const loadConversations = async () => {
    setLoading(true);
    try {
      const res = await api.getConversations(filters);
      setConversations(res.data);
      setMeta(res.meta);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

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

  const priorityColors = {
    LOW: 'bg-gray-900/30 text-gray-400',
    NORMAL: 'bg-slate-700 text-slate-300',
    HIGH: 'bg-orange-900/30 text-orange-400',
    URGENT: 'bg-red-900/30 text-red-400',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Conversaciones</h1>
          <p className="text-slate-400">Gestiona tus conversaciones con clientes</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
            className="px-4 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none w-full sm:w-48"
          >
            <option value="">Todos los estados</option>
            <option value="OPEN">Abiertas</option>
            <option value="PENDING">Pendientes</option>
            <option value="RESOLVED">Resueltas</option>
            <option value="CLOSED">Cerradas</option>
            <option value="SPAM">Spam</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-900/50 border-b border-slate-700">
              <tr className="text-left text-sm text-slate-400">
                <th className="p-4 font-medium">Contacto</th>
                <th className="p-4 font-medium hidden md:table-cell">Canal</th>
                <th className="p-4 font-medium">Estado</th>
                <th className="p-4 font-medium hidden lg:table-cell">Prioridad</th>
                <th className="p-4 font-medium">Último mensaje</th>
                <th className="p-4 font-medium hidden lg:table-cell">Asignado</th>
                <th className="p-4 font-medium">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary-500 border-t-transparent"></div>
                      Cargando...
                    </div>
                  </td>
                </tr>
              ) : conversations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">No hay conversaciones</td>
                </tr>
              ) : (
                conversations.map((conv) => (
                  <tr key={conv.id} className="hover:bg-slate-700/50 transition-colors">
                    <td className="p-4">
                      <Link to={`/conversations/${conv.id}`} className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 text-sm font-medium">
                          {conv.contact?.avatarUrl ? (
                            <img src={conv.contact.avatarUrl} alt="" className="w-10 h-10 rounded-full" />
                          ) : (
                            conv.contact?.firstName?.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-white">
                            {conv.contact?.firstName} {conv.contact?.lastName || ''}
                          </p>
                          <p className="text-xs text-slate-400 truncate max-w-xs">
                            {conv.messages?.[0]?.content || 'Sin mensajes'}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="p-4 hidden md:table-cell text-center">
                      <span className="text-xl">{channelIcons[conv.channel] || '💬'}</span>
                      <span className="ml-1 text-xs text-slate-400 hidden sm:inline">{conv.channel}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 text-xs rounded-full ${statusColors[conv.status] || 'bg-slate-700 text-slate-300'}`}>
                        {conv.status}
                      </span>
                    </td>
                    <td className="p-4 hidden lg:table-cell">
                      <span className={`px-2 py-0.5 text-xs rounded-full ${priorityColors[conv.priority] || 'bg-slate-700 text-slate-300'}`}>
                        {conv.priority}
                      </span>
                    </td>
                    <td className="p-4 text-sm text-slate-400">
                      {conv.lastMessageAt ? new Date(conv.lastMessageAt).toLocaleString('es-MX', { 
                        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' 
                      }) : 'Nunca'}
                    </td>
                    <td className="p-4 hidden lg:table-cell text-sm text-slate-400">
                      {conv.assignee?.name || 'Sin asignar'}
                    </td>
                    <td className="p-4">
                      <Link
                        to={`/conversations/${conv.id}`}
                        className="px-3 py-1 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg transition-colors"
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

        {meta.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-700 flex items-center justify-between">
            <p className="text-sm text-slate-400">
              Mostrando {((meta.page - 1) * meta.limit) + 1} - {Math.min(meta.page * meta.limit, meta.total)} de {meta.total}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                disabled={filters.page === 1}
                className="px-3 py-1 text-sm bg-slate-900 border border-slate-600 rounded-lg hover:bg-slate-700 disabled:opacity-50"
              >
                Anterior
              </button>
              <button
                onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                disabled={filters.page >= meta.totalPages}
                className="px-3 py-1 text-sm bg-slate-900 border border-slate-600 rounded-lg hover:bg-slate-700 disabled:opacity-50"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}