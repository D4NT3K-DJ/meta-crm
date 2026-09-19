import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { Link } from 'react-router-dom';

export function Dashboard() {
  const [stats, setStats] = useState({
    contacts: 0,
    conversations: 0,
    openConversations: 0,
    pipelineValue: 0,
    upcomingActivities: 0,
  });
  const [recentContacts, setRecentContacts] = useState([]);
  const [recentConversations, setRecentConversations] = useState([]);
  const [upcomingActivities, setUpcomingActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadDashboard();
  }, []);

  const loadDashboard = async () => {
    try {
      const [contactsRes, convsRes, activitiesRes, pipelineRes] = await Promise.all([
        api.getContacts({ limit: 5, sortBy: 'createdAt', sortOrder: 'desc' }),
        api.getConversations({ limit: 5, sortBy: 'lastMessageAt', sortOrder: 'desc' }),
        api.getUpcomingActivities(),
        api.getEntries({ limit: 100 }),
      ]);

      // Calculate stats
      const contactsCount = contactsRes.meta?.total || 0;
      const conversationsCount = convsRes.meta?.total || 0;
      const openConvsCount = convsRes.data?.filter(c => c.status === 'OPEN').length || 0;
      
      const pipelineValue = pipelineRes.reduce((sum, entry) => sum + (entry.value || 0), 0);
      const upcomingCount = activitiesRes.length;

      setStats({
        contacts: contactsCount,
        conversations: conversationsCount,
        openConversations: openConvsCount,
        pipelineValue,
        upcomingActivities: upcomingCount,
      });

      setRecentContacts(contactsRes.data || []);
      setRecentConversations(convsRes.data || []);
      setUpcomingActivities(activitiesRes.slice(0, 5));
    } catch (e) {
      console.error('Error loading dashboard:', e);
    } finally {
      setLoading(false);
    }
  };

  const formatCurrency = (value) => {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value || 0);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    return new Date(dateStr).toLocaleDateString('es-MX', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const statCards = [
    { label: 'Contactos', value: stats.contacts, icon: '👥', color: 'bg-blue-500', path: '/contacts' },
    { label: 'Conversaciones', value: stats.conversations, icon: '💬', color: 'bg-green-500', path: '/conversations' },
    { label: 'Abiertas', value: stats.openConversations, icon: '🟢', color: 'bg-yellow-500', path: '/conversations?status=OPEN' },
    { label: 'Valor Pipeline', value: formatCurrency(stats.pipelineValue), icon: '💰', color: 'bg-purple-500', path: '/pipeline' },
    { label: 'Actividades', value: stats.upcomingActivities, icon: '📝', color: 'bg-pink-500', path: '/activities' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {statCards.map((stat) => (
          <Link
            key={stat.label}
            to={stat.path}
            className="bg-slate-800 border border-slate-700 rounded-xl p-5 hover:border-slate-600 transition-colors"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-slate-400">{stat.label}</p>
                <p className="text-2xl font-bold text-white mt-1">{stat.value}</p>
              </div>
              <div className={`p-3 rounded-xl ${stat.color}`}>
                <span className="text-2xl">{stat.icon}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Recent sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Contacts */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl">
          <div className="flex items-center justify-between p-4 border-b border-slate-700">
            <h3 className="text-lg font-semibold text-white">Contactos Recientes</h3>
            <Link to="/contacts" className="text-sm text-primary-400 hover:text-primary-300">Ver todos</Link>
          </div>
          <div className="divide-y divide-slate-700">
            {recentContacts.length === 0 ? (
              <div className="p-8 text-center text-slate-400">No hay contactos aún</div>
            ) : (
              recentContacts.map((contact) => (
                <Link
                  key={contact.id}
                  to={`/contacts/${contact.id}`}
                  className="flex items-center gap-3 p-4 hover:bg-slate-700/50 transition-colors"
                >
                  <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 text-sm font-medium">
                    {contact.avatarUrl ? (
                      <img src={contact.avatarUrl} alt="" className="w-10 h-10 rounded-full" />
                    ) : (
                      contact.firstName?.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {contact.firstName} {contact.lastName || ''}
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      {contact.company || contact.email || contact.phone || 'Sin info'}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 text-xs rounded-full ${
                    contact.status === 'CUSTOMER' ? 'bg-green-900/30 text-green-400' :
                    contact.status === 'PROSPECT' ? 'bg-blue-900/30 text-blue-400' :
                    contact.status === 'QUALIFIED' ? 'bg-yellow-900/30 text-yellow-400' :
                    'bg-slate-700 text-slate-300'
                  }`}>
                    {contact.status}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Recent Conversations */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl">
          <div className="flex items-center justify-between p-4 border-b border-slate-700">
            <h3 className="text-lg font-semibold text-white">Conversaciones Recientes</h3>
            <Link to="/conversations" className="text-sm text-primary-400 hover:text-primary-300">Ver todas</Link>
          </div>
          <div className="divide-y divide-slate-700">
            {recentConversations.length === 0 ? (
              <div className="p-8 text-center text-slate-400">No hay conversaciones</div>
            ) : (
              recentConversations.map((conv) => (
                <Link
                  key={conv.id}
                  to={`/conversations/${conv.id}`}
                  className="flex items-center gap-3 p-4 hover:bg-slate-700/50 transition-colors"
                >
                  <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 text-sm font-medium">
                    {conv.contact?.avatarUrl ? (
                      <img src={conv.contact.avatarUrl} alt="" className="w-10 h-10 rounded-full" />
                    ) : (
                      conv.contact?.firstName?.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {conv.contact?.firstName} {conv.contact?.lastName || ''}
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      {conv.messages?.[0]?.content || 'Sin mensajes'}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className={`px-2 py-0.5 text-xs rounded-full ${
                      conv.status === 'OPEN' ? 'bg-green-900/30 text-green-400' :
                      conv.status === 'PENDING' ? 'bg-yellow-900/30 text-yellow-400' :
                      'bg-slate-700 text-slate-300'
                    }`}>
                      {conv.status}
                    </span>
                    <p className="text-xs text-slate-500 mt-1">{formatDate(conv.lastMessageAt)}</p>
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Upcoming Activities */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl">
        <div className="flex items-center justify-between p-4 border-b border-slate-700">
          <h3 className="text-lg font-semibold text-white">Próximas Actividades</h3>
          <Link to="/activities" className="text-sm text-primary-400 hover:text-primary-300">Ver todas</Link>
        </div>
        <div className="divide-y divide-slate-700">
          {upcomingActivities.length === 0 ? (
            <div className="p-8 text-center text-slate-400">No hay actividades próximas</div>
          ) : (
            upcomingActivities.map((activity) => (
              <div key={activity.id} className="flex items-center gap-4 p-4">
                <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 text-sm">
                  {activity.type === 'MEETING' ? '📅' : activity.type === 'CALL' ? '📞' : '📋'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white">{activity.subject}</p>
                  <p className="text-xs text-slate-400">
                    {activity.contact?.firstName ? `${activity.contact.firstName} ${activity.contact.lastName || ''}` : 'Sin contacto'}
                  </p>
                </div>
                <span className="px-2 py-0.5 text-xs bg-slate-700 text-slate-300 rounded-full capitalize">
                  {activity.type.toLowerCase().replace('_', ' ')}
                </span>
                <span className="text-sm text-slate-400 whitespace-nowrap">
                  {formatDate(activity.dueAt)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}