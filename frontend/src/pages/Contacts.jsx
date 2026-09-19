import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api } from '../lib/api';

export function Contacts() {
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [filters, setFilters] = useState({ search: '', status: '', page: 1 });
  const [showModal, setShowModal] = useState(false);
  const [editingContact, setEditingContact] = useState(null);
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', phone: '', company: '', position: '',
    source: 'MANUAL', status: 'LEAD', tagIds: [], notes: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [tags, setTags] = useState([]);

  useEffect(() => {
    loadContacts();
    loadTags();
  }, [filters]);

  const loadContacts = async () => {
    setLoading(true);
    try {
      const res = await api.getContacts(filters);
      setContacts(res.data);
      setMeta(res.meta);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const loadTags = async () => {
    try {
      const res = await api.getTags();
      setTags(res);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingContact) {
        await api.updateContact(editingContact.id, formData);
      } else {
        await api.createContact(formData);
      }
      setShowModal(false);
      resetForm();
      loadContacts();
    } catch (e) {
      alert(e.message || 'Error al guardar');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setEditingContact(null);
    setFormData({ firstName: '', lastName: '', email: '', phone: '', company: '', position: '', source: 'MANUAL', status: 'LEAD', tagIds: [], notes: '' });
  };

  const openCreateModal = () => {
    resetForm();
    setShowModal(true);
  };

  const openEditModal = (contact) => {
    setEditingContact(contact);
    setFormData({
      firstName: contact.firstName,
      lastName: contact.lastName || '',
      email: contact.email || '',
      phone: contact.phone || '',
      company: contact.company || '',
      position: contact.position || '',
      source: contact.source,
      status: contact.status,
      tagIds: contact.tags?.map(t => t.id) || [],
      notes: contact.notes || '',
    });
    setShowModal(true);
  };

  const handleDelete = async (id) => {
    if (!confirm('¿Eliminar este contacto?')) return;
    try {
      await api.deleteContact(id);
      loadContacts();
    } catch (e) {
      alert(e.message);
    }
  };

  const statusColors = {
    LEAD: 'bg-gray-900/30 text-gray-400',
    QUALIFIED: 'bg-yellow-900/30 text-yellow-400',
    PROSPECT: 'bg-blue-900/30 text-blue-400',
    CUSTOMER: 'bg-green-900/30 text-green-400',
    CHURNED: 'bg-red-900/30 text-red-400',
    ARCHIVED: 'bg-slate-700 text-slate-400',
  };

  const sourceColors = {
    MANUAL: 'bg-slate-700 text-slate-300',
    WHATSAPP: 'bg-green-900/30 text-green-400',
    INSTAGRAM: 'bg-purple-900/30 text-purple-400',
    FACEBOOK: 'bg-blue-900/30 text-blue-400',
    WEBSITE: 'bg-indigo-900/30 text-indigo-400',
    REFERRAL: 'bg-orange-900/30 text-orange-400',
    IMPORT: 'bg-pink-900/30 text-pink-400',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Contactos</h1>
          <p className="text-slate-400">Gestiona tus contactos y leads</p>
        </div>
        <button onClick={openCreateModal} className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium transition-colors">
          + Nuevo Contacto
        </button>
      </div>

      {/* Filters */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Buscar por nombre, email, teléfono, empresa..."
              value={filters.search}
              onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
              className="w-full px-4 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
            />
          </div>
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}
            className="px-4 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
          >
            <option value="">Todos los estados</option>
            <option value="LEAD">Lead</option>
            <option value="QUALIFIED">Calificado</option>
            <option value="PROSPECT">Prospecto</option>
            <option value="CUSTOMER">Cliente</option>
            <option value="CHURNED">Perdido</option>
            <option value="ARCHIVED">Archivado</option>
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
                <th className="p-4 font-medium hidden md:table-cell">Empresa / Cargo</th>
                <th className="p-4 font-medium hidden lg:table-cell">Origen</th>
                <th className="p-4 font-medium">Estado</th>
                <th className="p-4 font-medium hidden lg:table-cell">Último contacto</th>
                <th className="p-4 font-medium text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    <div className="flex items-center justify-center gap-2">
                      <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary-500 border-t-transparent"></div>
                      Cargando...
                    </div>
                  </td>
                </tr>
              ) : contacts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">No hay contactos</td>
                </tr>
              ) : (
                contacts.map((contact) => (
                  <tr key={contact.id} className="hover:bg-slate-700/50 transition-colors">
                    <td className="p-4">
                      <Link to={`/contacts/${contact.id}`} className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-slate-400 text-sm font-medium">
                          {contact.avatarUrl ? (
                            <img src={contact.avatarUrl} alt="" className="w-10 h-10 rounded-full" />
                          ) : (
                            contact.firstName?.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-white">{contact.firstName} {contact.lastName || ''}</p>
                          <p className="text-xs text-slate-400">
                            {contact.email || contact.phone || 'Sin email/teléfono'}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="p-4 hidden md:table-cell text-sm text-slate-300">
                      {contact.company || '-'}
                      {contact.position && <span className="text-slate-500 ml-1">· {contact.position}</span>}
                    </td>
                    <td className="p-4 hidden lg:table-cell">
                      <span className={`px-2 py-0.5 text-xs rounded-full ${sourceColors[contact.source] || 'bg-slate-700 text-slate-300'}`}>
                        {contact.source}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 text-xs rounded-full ${statusColors[contact.status] || 'bg-slate-700 text-slate-300'}`}>
                        {contact.status}
                      </span>
                    </td>
                    <td className="p-4 hidden lg:table-cell text-sm text-slate-500">
                      {contact.lastContactAt ? new Date(contact.lastContactAt).toLocaleDateString('es-MX') : 'Nunca'}
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditModal(contact)}
                          className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
                          title="Editar"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => handleDelete(contact.id)}
                          className="p-2 text-slate-400 hover:text-red-400 hover:bg-slate-700 rounded-lg transition-colors"
                          title="Eliminar"
                        >
                          🗑️
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {meta.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-700 flex items-center justify-between">
            <p className="text-sm text-slate-400">
              Mostrando {((meta.page - 1) * meta.limit) + 1} - {Math.min(meta.page * meta.limit, meta.total)} de {meta.total}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
                disabled={filters.page === 1}
                className="px-3 py-1 text-sm bg-slate-900 border border-slate-600 rounded-lg hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Anterior
              </button>
              <button
                onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
                disabled={filters.page >= meta.totalPages}
                className="px-3 py-1 text-sm bg-slate-900 border border-slate-600 rounded-lg hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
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
              <h2 className="text-lg font-semibold text-white">{editingContact ? 'Editar Contacto' : 'Nuevo Contacto'}</h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Nombre *</label>
                  <input
                    type="text"
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    required
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Apellido</label>
                  <input
                    type="text"
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Teléfono</label>
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Empresa</label>
                  <input
                    type="text"
                    value={formData.company}
                    onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Cargo</label>
                  <input
                    type="text"
                    value={formData.position}
                    onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Origen</label>
                  <select
                    value={formData.source}
                    onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  >
                    <option value="MANUAL">Manual</option>
                    <option value="WHATSAPP">WhatsApp</option>
                    <option value="INSTAGRAM">Instagram</option>
                    <option value="FACEBOOK">Facebook</option>
                    <option value="WEBSITE">Web</option>
                    <option value="REFERRAL">Referido</option>
                    <option value="IMPORT">Importado</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Estado</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                  >
                    <option value="LEAD">Lead</option>
                    <option value="QUALIFIED">Calificado</option>
                    <option value="PROSPECT">Prospecto</option>
                    <option value="CUSTOMER">Cliente</option>
                    <option value="CHURNED">Perdido</option>
                    <option value="ARCHIVED">Archivado</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Etiquetas</label>
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <label key={tag.id} className="inline-flex items-center gap-1 px-3 py-1 bg-slate-700 rounded-lg text-sm cursor-pointer hover:bg-slate-600">
                      <input
                        type="checkbox"
                        checked={formData.tagIds.includes(tag.id)}
                        onChange={(e) => setFormData({
                          ...formData,
                          tagIds: e.target.checked
                            ? [...formData.tagIds, tag.id]
                            : formData.tagIds.filter(id => id !== tag.id)
                        })}
                        className="text-primary-600"
                      />
                      <span style={{ color: tag.color }} className="font-medium">{tag.name}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Notas</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={3}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                />
              </div>
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white rounded-lg font-medium"
                >
                  {submitting ? 'Guardando...' : (editingContact ? 'Actualizar' : 'Crear')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}