import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../lib/api';

export function Activities() {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [filters, setFilters] = useState({ completed: false, page: 1 });
  const [showModal, setShowModal] = useState(false);
  const [editingActivity, setEditingActivity] = useState(null);
  const [formData, setFormData] = useState({
    type: 'TASK', subject: '', description: '', dueAt: '', contactId: '', conversationId: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [contacts, setContacts] = useState([]);

  useEffect(() => {
    loadActivities();
    loadContacts();
  }, [filters]);

  const loadActivities = async () => {
    setLoading(true);
    try {
      const res = await api.getActivities(filters);
      setActivities(res.data);
      setMeta(res.meta);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadContacts = async () => {
    try {
      const res = await api.getContacts({ limit: 100 });
      setContacts(res.data);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const data = { ...formData };
      if (data.dueAt) data.dueAt = new Date(data.dueAt).toISOString();
      if (editingActivity) {
        await api.updateActivity(editingActivity.id, data);
      } else {
        await api.createActivity(data);
      }
      setShowModal(false);
      resetForm();
      loadActivities();
    } catch (e) {
      alert(e.message || 'Error al guardar');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setEditingActivity(null);
    setFormData({ type: 'TASK', subject: '', description: '', dueAt: '', contactId: '', conversationId: '' });
  };

  const openCreateModal = () => {
    resetForm();
    setShowModal(true);
  };

  const openEditModal = (activity) => {
    setEditingActivity(activity);
    setFormData({
      type: activity.type,
      subject: activity.subject,
      description: activity.description || '',
      dueAt: activity.dueAt ? activity.dueAt.slice(0, 16) : '',
      contactId: activity.contactId || '',
      conversationId: activity.conversationId || '',
    });
    setShowModal(true);
  };

  const handleComplete = async (id) => {
    try {
      await api.completeActivity(id);
      loadActivities();
    } catch (e) {
      alert(e.message);
    }
  };

  const handleReopen = async (id) => {
    try {
      await api.reopenActivity(id);
      loadActivities();
    } catch (e) {
      alert(e.message);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('¿Eliminar esta actividad?')) return;
    try {
      await api.deleteActivity(id);
      loadActivities();
    } catch (e) {
      alert(e.message);
    }
  };

  const typeIcons = {
    CALL: '📞', MEETING: '📅', EMAIL: '✉️', TASK: '📋', NOTE: '📝',
    WHATSAPP_MESSAGE: '💚', INSTAGRAM_MESSAGE: '📷', STAGE_CHANGE: '📊',
    CONTACT_CREATED: '👤', CONTACT_UPDATED: '✏️',
  };

  const typeColors = {
    CALL: 'bg-green-900/30 text-green-400',
    MEETING: 'bg-blue-900/30 text-blue-400',
    EMAIL: 'bg-purple-900/30 text-purple-400',
    TASK: 'bg-orange-900/30 text-orange-400',
    NOTE: 'bg-slate-700 text-slate-300',
    WHATSAPP_MESSAGE: 'bg-green-900/30 text-green-400',
    INSTAGRAM_MESSAGE: 'bg-purple-900/30 text-purple-400',
    STAGE_CHANGE: 'bg-yellow-900/30 text-yellow-400',
    CONTACT_CREATED: 'bg-indigo-900/30 text-indigo-400',
    CONTACT_UPDATED: 'bg-pink-900/30 text-pink-400',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Actividades</h1>
          <p className="text-slate-400">Gestiona tus tareas, llamadas y reuniones</p>
        </div>
        <button onClick={openCreateModal} className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium">
          + Nueva Actividad
        </button>
      </div>

      {/* Filter */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={filters.completed}
            onChange={(e) => setFilters({ ...filters, completed: e.target.checked, page: 1 })}
            className="w-4 h-4 text-primary-600 border-slate-600 rounded focus:ring-primary-500"
          />
          <span className="text-sm text-slate-300">Mostrar completadas</span>
        </label>
      </div>

      {/* List */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
        <div className="divide-y divide-slate-700">
          {loading ? (
            <div className="p-8 text-center text-slate-400">
              <div className="flex items-center justify-center gap-2">
                <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary-500 border-t-transparent"></div>
                Cargando...
              </div>
            </div>
          ) : activities.length === 0 ? (
            <div className="p-8 text-center text-slate-400">No hay actividades</div>
          ) : (
            activities.map((activity) => (
              <div
                key={activity.id}
                className={`flex items-center gap-4 p-4 hover:bg-slate-700/50 transition-colors ${activity.completedAt ? 'opacity-60' : ''}`}
              >
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-lg ${typeColors[activity.type]}`}>
                  {typeIcons[activity.type] || '📋'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3">
                    <h3 className={`font-medium text-white ${activity.completedAt ? 'line-through text-slate-500' : ''}`}>
                      {activity.subject}
                    </h3>
                    {activity.completedAt && (
                      <span className="px-2 py-0.5 text-xs bg-green-900/30 text-green-400 rounded-full">Completada</span>
                    )}
                  </div>
                  <p className="text-sm text-slate-400 truncate mt-1">{activity.description || 'Sin descripción'}</p>
                  <div className="flex items-center gap-4 mt-1 text-xs text-slate-500">
                    {activity.contact && (
                      <span>👤 {activity.contact.firstName} {activity.contact.lastName || ''}</span>
                    )}
                    {activity.conversation && (
                      <span>💬 {activity.conversation.subject}</span>
                    )}
                    {activity.dueAt && (
                      <span className={`${new Date(activity.dueAt) < new Date() && !activity.completedAt ? 'text-red-400' : ''}`}>
                        📅 {new Date(activity.dueAt).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!activity.completedAt && (
                    <button
                      onClick={() => handleComplete(activity.id)}
                      className="p-2 text-slate-400 hover:text-green-400 hover:bg-slate-700 rounded-lg transition-colors"
                      title="Completar"
                    >
                      ✓
                    </button>
                  )}
                  {activity.completedAt && (
                    <button
                      onClick={() => handleReopen(activity.id)}
                      className="p-2 text-slate-400 hover:text-yellow-400 hover:bg-slate-700 rounded-lg transition-colors"
                      title="Reabrir"
                    >
                      ↺
                    </button>
                  )}
                  <button
                    onClick={() => openEditModal(activity)}
                    className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
                    title="Editar"
                  >
                    ✏️
                  </button>
                  <button
                    onClick={() => handleDelete(activity.id)}
                    className="p-2 text-slate-400 hover:text-red-400 hover:bg-slate-700 rounded-lg transition-colors"
                    title="Eliminar"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))
          )}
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

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setShowModal(false)}>
          <div className="bg-slate-800 border border-slate-700 rounded-xl w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-slate-700">
              <h2 className="text-lg font-semibold text-white">{editingActivity ? 'Editar Actividad' : 'Nueva Actividad'}</h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Tipo</label>
                <select
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                >
                  <option value="TASK">Tarea</option>
                  <option value="MEETING">Reunión</option>
                  <option value="CALL">Llamada</option>
                  <option value="EMAIL">Email</option>
                  <option value="NOTE">Nota</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Asunto *</label>
                <input
                  type="text"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  required
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Descripción</label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Fecha límite</label>
                <input
                  type="datetime-local"
                  value={formData.dueAt}
                  onChange={(e) => setFormData({ ...formData, dueAt: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Contacto</label>
                <select
                  value={formData.contactId}
                  onChange={(e) => setFormData({ ...formData, contactId: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                >
                  <option value="">Sin contacto</option>
                  {contacts.map(c => (
                    <option key={c.id} value={c.id}>{c.firstName} {c.lastName || ''} ({c.email || c.phone})</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg">
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="flex-1 px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg">
                  {submitting ? 'Guardando...' : (editingActivity ? 'Actualizar' : 'Crear')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}