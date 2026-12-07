import { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../lib/api';
import { useOrganization } from '../context/OrganizationContext';

export function FormsBuilder() {
  const { organization } = useOrganization();
  const orgPrimaryColor = organization?.primaryColor || '#0284c7';

  // Estados de datos
  const [forms, setForms] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [agents, setAgents] = useState([]);
  const [loading, setLoading] = useState(true);

  // Estados del Editor Split-Screen
  const [isEditing, setIsEditing] = useState(false);
  const [editingFormId, setEditingFormId] = useState(null);

  // Formulario en edición
  const [formData, setFormData] = useState({
    title: '',
    slug: '',
    description: '',
    bannerUrl: '',
    accentColor: '#0284c7',
    fields: [
      { id: 'f_name', label: 'Nombre Completo', type: 'TEXT', placeholder: 'Ej: Juan Pérez', required: true },
      { id: 'f_phone', label: 'Número de WhatsApp', type: 'PHONE', placeholder: '+584121234567', required: true },
      { id: 'f_email', label: 'Correo Electrónico', type: 'EMAIL', placeholder: 'juan@ejemplo.com', required: false },
    ],
    targetStageId: '',
    autoAssignTag: 'Lead-Web',
    assignedAgentId: '',
    successMessage: '¡Gracias por registrarte! Nos pondremos en contacto contigo pronto.',
    whatsappRedirectUrl: '',
    isActive: true,
  });
  const [savingForm, setSavingForm] = useState(false);

  // Modales adicionales
  const [qrModal, setQrModal] = useState({ open: false, form: null });
  const [iframeModal, setIframeModal] = useState({ open: false, form: null });
  const [submissionsModal, setSubmissionsModal] = useState({ open: false, form: null, list: [], loading: false });

  // Notificación flotante
  const [notification, setNotification] = useState(null);

  const showNotice = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4500);
  };

  // Cargar datos iniciales
  const loadInitialData = useCallback(async () => {
    setLoading(true);
    try {
      const [fList, pList, aData] = await Promise.all([
        api.getForms().catch(() => []),
        api.getPipelines().catch(() => []),
        api.getAgentAnalytics().catch(() => ({ agents: [] })),
      ]);
      setForms(fList);
      setPipelines(pList);
      setAgents(aData?.agents || []);
    } catch (err) {
      console.error('[FormsBuilder] Error cargando datos:', err);
      showNotice('Error cargando formularios y configuraciones', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // URL base pública para los enlaces
  const publicOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const getPublicUrl = (slug) => `${publicOrigin}/f/${slug}`;

  // Métricas agregadas
  const stats = useMemo(() => {
    const totalForms = forms.length;
    const activeForms = forms.filter((f) => f.isActive).length;
    const totalViews = forms.reduce((sum, f) => sum + (f.viewsCount || 0), 0);
    const totalSubmissions = forms.reduce((sum, f) => sum + (f.submissionsCount || 0), 0);
    const avgConversion =
      totalViews > 0 ? ((totalSubmissions / totalViews) * 100).toFixed(1) : '0.0';

    return { totalForms, activeForms, totalViews, totalSubmissions, avgConversion };
  }, [forms]);

  // Abrir editor para crear formulario nuevo
  const handleOpenCreate = () => {
    setEditingFormId(null);
    setFormData({
      title: '',
      slug: '',
      description: 'Completa los siguientes datos para recibir información exclusiva y atención personalizada.',
      bannerUrl: '',
      accentColor: orgPrimaryColor,
      fields: [
        { id: 'f_name', label: 'Nombre Completo', type: 'TEXT', placeholder: 'Ej: Carlos Gómez', required: true },
        { id: 'f_phone', label: 'WhatsApp', type: 'PHONE', placeholder: '+584121234567', required: true },
        { id: 'f_email', label: 'Correo Electrónico', type: 'EMAIL', placeholder: 'carlos@empresa.com', required: false },
      ],
      targetStageId: '',
      autoAssignTag: 'Lead-Web',
      assignedAgentId: '',
      successMessage: '¡Gracias por registrarte! Nos pondremos en contacto contigo pronto.',
      whatsappRedirectUrl: '',
      isActive: true,
    });
    setIsEditing(true);
  };

  // Abrir editor para modificar formulario existente
  const handleOpenEdit = (form) => {
    setEditingFormId(form.id);
    setFormData({
      title: form.title || '',
      slug: form.slug || '',
      description: form.description || '',
      bannerUrl: form.bannerUrl || '',
      accentColor: form.accentColor || orgPrimaryColor,
      fields: Array.isArray(form.fields) && form.fields.length > 0 ? form.fields : [],
      targetStageId: form.targetStageId || '',
      autoAssignTag: form.autoAssignTag || '',
      assignedAgentId: form.assignedAgentId || '',
      successMessage: form.successMessage || '¡Gracias por registrarte!',
      whatsappRedirectUrl: form.whatsappRedirectUrl || '',
      isActive: form.isActive !== undefined ? form.isActive : true,
    });
    setIsEditing(true);
  };

  // Copiar enlace al portapapeles
  const handleCopyLink = (slug) => {
    const url = getPublicUrl(slug);
    navigator.clipboard.writeText(url);
    showNotice(`¡Enlace copiado al portapapeles! 📋 ${url}`);
  };

  // Eliminar formulario
  const handleDeleteForm = async (formId) => {
    if (!window.confirm('¿Estás seguro de eliminar este formulario y todo su historial de visitas y respuestas?')) return;
    try {
      await api.deleteForm(formId);
      setForms((prev) => prev.filter((f) => f.id !== formId));
      showNotice('Formulario eliminado exitosamente');
    } catch (err) {
      showNotice(err.message || 'Error al eliminar formulario', 'error');
    }
  };

  // Abrir modal de respuestas (Submissions)
  const handleOpenSubmissions = async (form) => {
    setSubmissionsModal({ open: true, form, list: [], loading: true });
    try {
      const res = await api.getFormSubmissions(form.id);
      setSubmissionsModal({ open: true, form, list: res?.submissions || [], loading: false });
    } catch (err) {
      showNotice('Error cargando respuestas del formulario', 'error');
      setSubmissionsModal((prev) => ({ ...prev, loading: false }));
    }
  };

  // Generador de slug automático a partir del título
  const handleTitleChange = (val) => {
    setFormData((prev) => {
      const isAutoSlug =
        !editingFormId && (!prev.slug || prev.slug === prev.title.toLowerCase().replace(/[^a-z0-9]/g, '-'));
      const newSlug = isAutoSlug
        ? val
            .toLowerCase()
            .trim()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9_-]/g, '-')
            .replace(/-+/g, '-')
        : prev.slug;

      return {
        ...prev,
        title: val,
        slug: newSlug,
      };
    });
  };

  // Agregar nuevo campo personalizado
  const handleAddField = () => {
    const newId = `field_${Date.now()}`;
    setFormData((prev) => ({
      ...prev,
      fields: [
        ...prev.fields,
        {
          id: newId,
          label: `Pregunta ${prev.fields.length + 1}`,
          type: 'TEXT',
          placeholder: '',
          required: false,
          options: [],
        },
      ],
    }));
  };

  // Modificar campo
  const handleFieldChange = (index, key, val) => {
    setFormData((prev) => {
      const updated = [...prev.fields];
      updated[index] = { ...updated[index], [key]: val };
      return { ...prev, fields: updated };
    });
  };

  // Eliminar campo
  const handleRemoveField = (index) => {
    if (formData.fields.length <= 1) {
      showNotice('El formulario debe tener al menos un campo', 'error');
      return;
    }
    setFormData((prev) => ({
      ...prev,
      fields: prev.fields.filter((_, i) => i !== index),
    }));
  };

  // Reordenar campos (subir / bajar)
  const handleMoveField = (index, direction) => {
    setFormData((prev) => {
      const updated = [...prev.fields];
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= updated.length) return prev;
      const temp = updated[index];
      updated[index] = updated[target];
      updated[target] = temp;
      return { ...prev, fields: updated };
    });
  };

  // Guardar Formulario (Crear o Actualizar)
  const handleSaveForm = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      showNotice('Ingresa un título para el formulario', 'error');
      return;
    }
    if (!formData.slug.trim()) {
      showNotice('El slug o enlace URL es obligatorio', 'error');
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        ...formData,
        slug: formData.slug
          .toLowerCase()
          .trim()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9_-]/g, '-')
          .replace(/-+/g, '-'),
        targetStageId: formData.targetStageId ? parseInt(formData.targetStageId, 10) : null,
        assignedAgentId: formData.assignedAgentId || null,
      };

      if (editingFormId) {
        await api.updateForm(editingFormId, payload);
        showNotice('¡Formulario actualizado exitosamente!');
      } else {
        await api.createForm(payload);
        showNotice('¡Formulario creado y publicado exitosamente!');
      }

      setIsEditing(false);
      loadInitialData();
    } catch (err) {
      showNotice(err.message || 'Error al guardar formulario', 'error');
    } finally {
      setSavingForm(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 text-slate-900 dark:text-slate-100">
      {/* Notificación Toast */}
      {notification && (
        <div
          className={`fixed top-5 right-5 z-50 px-5 py-3 rounded-2xl shadow-2xl text-sm font-semibold flex items-center gap-3 transition-all animate-fade-in ${ notification.type === 'error' ? 'bg-rose-500/95 text-white border border-rose-400' : 'bg-emerald-500/95 text-white border border-emerald-400' }`}
        >
          <span>{notification.type === 'error' ? '⚠️' : '✅'}</span>
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header Principal */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-3">
            <span>📝</span>
            <span>Constructor de Formularios y Mini-Landings</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Diseña páginas de captura públicas con enlace para Instagram/TikTok, códigos QR para tiendas físicas e inyección automática en el Pipeline.
          </p>
        </div>

        <div>
          {!isEditing && (
            <button
              onClick={handleOpenCreate}
              className="px-5 py-2.5 rounded-xl font-bold text-sm text-white shadow-xl transition transform hover:scale-105 active:scale-95 flex items-center gap-2"
              style={{ backgroundColor: orgPrimaryColor }}
            >
              <span>✨</span>
              <span>Nuevo Formulario Web</span>
            </button>
          )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* VISTA 1: EDITOR SPLIT-SCREEN (PANTALLA DIVIDIDA)          */}
      {/* ========================================================= */}
      {isEditing ? (
        <div className="space-y-6 animate-fade-in">
          <div className="flex items-center justify-between bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 rounded-2xl">
            <div className="flex items-center gap-3">
              <span className="text-xl">🛠️</span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {editingFormId ? 'Editar Formulario Web' : 'Crear Nuevo Formulario de Captura'}
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Edita la configuración a la izquierda y visualiza en tiempo real en el smartphone a la derecha.
                </span>
              </div>
            </div>
            <button
              onClick={() => setIsEditing(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
            >
              ✕ Cerrar Editor
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* COLUMNA IZQUIERDA: CONFIGURACIÓN Y CONSTRUCTOR DE CAMPOS */}
            <form onSubmit={handleSaveForm} className="lg:col-span-7 space-y-5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xl">
              <h3 className="text-sm font-bold text-sky-400 uppercase tracking-wider border-b border-slate-200/80 dark:border-slate-800 pb-2">
                1. Información de la Landing Page
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Título del Formulario *</label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="Ej: Registro Conferencia 2026"
                    className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Enlace / Slug Público *</label>
                  <div className="flex items-center bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-500 dark:text-slate-400 font-mono">
                    <span className="text-slate-500">/f/</span>
                    <input
                      type="text"
                      required
                      value={formData.slug}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          slug: e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9_-]/g, '-')
                            .replace(/-+/g, '-'),
                        }))
                      }
                      placeholder="mi-promo-exclusiva"
                      className="bg-transparent border-none text-slate-900 dark:text-white focus:outline-none flex-1 font-mono pl-1"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Descripción o Instrucciones</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Explica a los visitantes por qué deberían dejar sus datos..."
                  className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">URL de Portada / Banner (Opcional)</label>
                  <input
                    type="url"
                    value={formData.bannerUrl}
                    onChange={(e) => setFormData((prev) => ({ ...prev, bannerUrl: e.target.value }))}
                    placeholder="https://misitio.com/banner.jpg"
                    className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Color de Marca / Acento</label>
                  <div className="flex items-center gap-3 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5">
                    <input
                      type="color"
                      value={formData.accentColor}
                      onChange={(e) => setFormData((prev) => ({ ...prev, accentColor: e.target.value }))}
                      className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0"
                    />
                    <input
                      type="text"
                      value={formData.accentColor}
                      onChange={(e) => setFormData((prev) => ({ ...prev, accentColor: e.target.value }))}
                      className="bg-transparent border-0 text-xs font-mono text-slate-900 dark:text-white focus:outline-none flex-1"
                    />
                  </div>
                </div>
              </div>

              {/* CONSTRUCTOR DE CAMPOS DINÁMICOS */}
              <div className="pt-3">
                <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-2 mb-3">
                  <h3 className="text-sm font-bold text-sky-400 uppercase tracking-wider">
                    2. Campos del Formulario ({formData.fields.length})
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddField}
                    className="px-3 py-1 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white transition flex items-center gap-1 shadow"
                  >
                    + Agregar Campo
                  </button>
                </div>

                <div className="space-y-3">
                  {formData.fields.map((field, idx) => (
                    <div
                      key={field.id}
                      className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 relative group"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400">
                          Campo #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveField(idx, 'up')}
                            className="p-1 rounded text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                            title="Subir"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            disabled={idx === formData.fields.length - 1}
                            onClick={() => handleMoveField(idx, 'down')}
                            className="p-1 rounded text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-30"
                            title="Bajar"
                          >
                            ▼
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveField(idx)}
                            className="p-1 rounded text-slate-500 dark:text-slate-400 hover:text-rose-400 ml-2"
                            title="Eliminar campo"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">Etiqueta / Pregunta</label>
                          <input
                            type="text"
                            required
                            value={field.label}
                            onChange={(e) => handleFieldChange(idx, 'label', e.target.value)}
                            placeholder="Ej: Correo corporativo"
                            className="w-full bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">Tipo de Campo</label>
                          <select
                            value={field.type}
                            onChange={(e) => handleFieldChange(idx, 'type', e.target.value)}
                            className="w-full bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                          >
                            <option value="TEXT">Texto Corto</option>
                            <option value="PHONE">Teléfono / WhatsApp</option>
                            <option value="EMAIL">Correo Electrónico</option>
                            <option value="SELECT">Desplegable (Opciones)</option>
                            <option value="TEXTAREA">Texto Largo</option>
                          </select>
                        </div>

                        <div className="sm:col-span-3 flex items-center pt-5">
                          <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) => handleFieldChange(idx, 'required', e.target.checked)}
                              className="w-4 h-4 text-sky-600 rounded bg-white dark:bg-[#1E293B] border-slate-200 dark:border-slate-700 cursor-pointer"
                            />
                            <span className="font-semibold">Obligatorio</span>
                          </label>
                        </div>
                      </div>

                      {/* Si el campo es desplegable (SELECT), permitir agregar opciones */}
                      {field.type === 'SELECT' && (
                        <div className="bg-white dark:bg-[#0F172A] p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-2">
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            Opciones del menú desplegable (separadas por coma)
                          </label>
                          <input
                            type="text"
                            value={(field.options || []).join(', ')}
                            onChange={(e) =>
                              handleFieldChange(
                                idx,
                                'options',
                                e.target.value.split(',').map((o) => o.trim()).filter(Boolean)
                              )
                            }
                            placeholder="Ej: Mañana, Tarde, Noche"
                            className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* AUTOMATIZACIÓN DE PIPELINE Y WHATSAPP */}
              <div className="pt-3 space-y-4">
                <h3 className="text-sm font-bold text-sky-400 uppercase tracking-wider border-b border-slate-200/80 dark:border-slate-800 pb-2">
                  3. Automatización de Embudos y Redirección
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Etapa Destino del Pipeline */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Inyectar Lead en Etapa del Pipeline
                    </label>
                    <select
                      value={formData.targetStageId}
                      onChange={(e) => setFormData((prev) => ({ ...prev, targetStageId: e.target.value }))}
                      className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    >
                      <option value="">Primera etapa por defecto del Pipeline</option>
                      {pipelines.map((pipe) => (
                        <optgroup key={pipe.id} label={pipe.name}>
                          {(pipe.stages || []).map((stage) => (
                            <option key={stage.id} value={stage.id}>
                              {stage.name} (Orden {stage.order})
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>

                  {/* Etiqueta Automática */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Asignar Etiqueta Automática (Tag)
                    </label>
                    <input
                      type="text"
                      value={formData.autoAssignTag}
                      onChange={(e) => setFormData((prev) => ({ ...prev, autoAssignTag: e.target.value }))}
                      placeholder="Ej: Promo-Instagram, Bio-TikTok"
                      className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Asesor Asignado */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Asignar Automáticamente a Asesor
                    </label>
                    <select
                      value={formData.assignedAgentId}
                      onChange={(e) => setFormData((prev) => ({ ...prev, assignedAgentId: e.target.value }))}
                      className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    >
                      <option value="">Sin asesor específico (Rotativo / Admin)</option>
                      {agents.map((ag) => (
                        <option key={ag.id} value={ag.id}>
                          {ag.name} ({ag.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Redirección a WhatsApp */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Enlace de Redirección a WhatsApp (Opcional)
                    </label>
                    <input
                      type="url"
                      value={formData.whatsappRedirectUrl}
                      onChange={(e) => setFormData((prev) => ({ ...prev, whatsappRedirectUrl: e.target.value }))}
                      placeholder="https://wa.me/584121234567?text=Hola,%20me%20registre"
                      className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 font-mono"
                    />
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                      Al enviar, redirigirá automáticamente al usuario al chat de WhatsApp.
                    </span>
                  </div>
                </div>

                {/* Mensaje de Éxito */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Mensaje de Agradecimiento
                  </label>
                  <input
                    type="text"
                    value={formData.successMessage}
                    onChange={(e) => setFormData((prev) => ({ ...prev, successMessage: e.target.value }))}
                    placeholder="¡Gracias por registrarte! Nos pondremos en contacto contigo pronto."
                    className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Botón de Guardado */}
              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-6 py-2.5 rounded-xl font-bold text-sm text-white shadow-xl transition transform hover:scale-105 active:scale-95 disabled:opacity-50"
                  style={{ backgroundColor: formData.accentColor || orgPrimaryColor }}
                >
                  {savingForm ? 'Guardando...' : editingFormId ? 'Actualizar Formulario' : 'Publicar Formulario'}
                </button>
              </div>
            </form>

            {/* COLUMNA DERECHA: VISTA PREVIA MÓVIL EN TIEMPO REAL */}
            <div className="lg:col-span-5 flex flex-col items-center sticky top-6">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-2">
                <span>📱</span>
                <span>Vista Previa Móvil en Vivo</span>
              </span>

              {/* Marco de Smartphone */}
              <div className="w-[310px] sm:w-[330px] bg-white dark:bg-[#111827] border-4 border-slate-200/80 dark:border-slate-800 rounded-[44px] overflow-hidden shadow-2xl p-2.5 relative">
                {/* Notch / Isla */}
                <div className="absolute top-4 left-1/2 -translate-x-1/2 w-28 h-4 bg-white dark:bg-[#0F172A] rounded-full z-20 flex items-center justify-center">
                  <div className="w-2.5 h-2.5 bg-white dark:bg-[#1E293B] rounded-full mr-2" />
                  <div className="w-1.5 h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full" />
                </div>

                {/* Pantalla del Teléfono */}
                <div className="bg-white dark:bg-[#0F172A] rounded-[34px] overflow-hidden flex flex-col h-[550px] border border-slate-200/80 dark:border-slate-800 overflow-y-auto">
                  {/* Header de la landing simulada */}
                  <div className="pt-6 pb-2 px-4 text-center border-b border-slate-800/50 bg-slate-50/70 dark:bg-[#0F172A]/50">
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      {organization?.name || 'Portal de Registro'}
                    </span>
                  </div>

                  {/* Banner simulado */}
                  {formData.bannerUrl ? (
                    <div className="h-28 w-full overflow-hidden bg-white dark:bg-[#111827]">
                      <img src={formData.bannerUrl} alt="Banner" className="w-full h-full object-cover" />
                    </div>
                  ) : null}

                  {/* Contenido de la landing */}
                  <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                    <div>
                      <h4 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                        {formData.title || 'Título de tu Formulario'}
                      </h4>
                      {formData.description && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                          {formData.description}
                        </p>
                      )}

                      {/* Campos simulados */}
                      <div className="space-y-2.5 mt-4">
                        {formData.fields.map((f) => (
                          <div key={f.id} className="space-y-1">
                            <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 block">
                              {f.label} {f.required && <span className="text-rose-400">*</span>}
                            </label>
                            {f.type === 'SELECT' ? (
                              <div className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 rounded-xl px-2.5 py-2 text-[10px] text-slate-500 dark:text-slate-400">
                                -- Selecciona una opción --
                              </div>
                            ) : f.type === 'TEXTAREA' ? (
                              <div className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 rounded-xl px-2.5 py-2 text-[10px] text-slate-500 dark:text-slate-400 h-12">
                                {f.placeholder || 'Escribe tu respuesta...'}
                              </div>
                            ) : (
                              <div className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 rounded-xl px-2.5 py-2 text-[10px] text-slate-500 dark:text-slate-400">
                                {f.placeholder || `Tu ${f.label.toLowerCase()}`}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Botón de envío simulado */}
                    <div className="pt-3">
                      <div
                        className="w-full py-2.5 rounded-xl font-bold text-xs text-white text-center shadow-lg"
                        style={{ backgroundColor: formData.accentColor || orgPrimaryColor }}
                      >
                        Enviar Información 🚀
                      </div>
                      <span className="text-[8px] text-slate-500 dark:text-slate-400 block text-center mt-2">
                        Conexión Segura SSL
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ========================================================= */
        /* VISTA 2: LISTADO DE FORMULARIOS Y TARJETAS KPI            */
        /* ========================================================= */
        <div className="space-y-6">
          {/* Fila de Métricas Generales (KPIs) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Formularios Activos</span>
                <span className="text-xl">📄</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white">
                {stats.activeForms} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/ {stats.totalForms}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Páginas de captura creadas</div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Visitas Totales</span>
                <span className="text-xl">👁️</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white">{stats.totalViews}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Tráfico en mini-landings</div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-emerald-400 text-xs font-bold uppercase tracking-wider">
                <span>Leads Capturados</span>
                <span className="text-xl">🎯</span>
              </div>
              <div className="mt-3 text-2xl font-black text-emerald-400">{stats.totalSubmissions}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Contactos inyectados en CRM</div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-sky-400 text-xs font-bold uppercase tracking-wider">
                <span>Conversión Promedio</span>
                <span className="text-xl">📊</span>
              </div>
              <div className="mt-3 text-2xl font-black text-sky-400">{stats.avgConversion}%</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Efectividad de captura</div>
            </div>
          </div>

          {/* Grid de Tarjetas de Formularios */}
          {loading ? (
            <div className="p-16 text-center text-slate-500 dark:text-slate-400">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-sky-500 border-t-transparent mx-auto mb-3" />
              <p className="text-sm">Cargando formularios web...</p>
            </div>
          ) : forms.length === 0 ? (
            <div className="bg-slate-50 dark:bg-[#0F172A]/80 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-12 text-center text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
              <div className="text-5xl mb-4">📝</div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">No tienes formularios creados aún</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Crea tu primer formulario web para capturar clientes desde Instagram, TikTok, publicidad en Meta o códigos QR en tu negocio.
              </p>
              <button
                onClick={handleOpenCreate}
                className="mt-5 px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-lg"
                style={{ backgroundColor: orgPrimaryColor }}
              >
                + Crear Primer Formulario
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {forms.map((form) => (
                <div
                  key={form.id}
                  className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-sm flex flex-col justify-between hover:border-slate-700 transition"
                >
                  <div className="space-y-3">
                    {/* Header de la tarjeta */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">{form.title}</h3>
                        <a
                          href={getPublicUrl(form.slug)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-sky-400 hover:text-sky-300 font-mono flex items-center gap-1 mt-0.5"
                        >
                          <span>/f/{form.slug}</span>
                          <span className="text-[10px]">↗</span>
                        </a>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ form.isActive ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-slate-800 text-slate-400' }`}
                      >
                        {form.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>

                    {/* Métricas del formulario */}
                    <div className="grid grid-cols-3 gap-2 bg-slate-50/90 dark:bg-[#0F172A]/80 p-3 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 text-center">
                      <div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">Visitas</div>
                        <div className="text-sm font-black text-slate-900 dark:text-white">{form.viewsCount}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-emerald-400 uppercase font-semibold">Leads</div>
                        <div className="text-sm font-black text-emerald-400">{form.submissionsCount}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-sky-400 uppercase font-semibold">Conversión</div>
                        <div className="text-sm font-black text-sky-400">{form.conversionRate}%</div>
                      </div>
                    </div>

                    {/* Automatizaciones configuradas */}
                    <div className="space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      {form.autoAssignTag && (
                        <div className="flex items-center gap-1.5">
                          <span>🏷️ Etiqueta:</span>
                          <span className="bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-200 px-2 py-0.5 rounded font-medium">
                            {form.autoAssignTag}
                          </span>
                        </div>
                      )}
                      {form.targetStage && (
                        <div className="flex items-center gap-1.5">
                          <span>📈 Pipeline:</span>
                          <span className="text-slate-700 dark:text-slate-300 font-medium">
                            {form.targetStage.name} ({form.targetStage.pipeline?.name})
                          </span>
                        </div>
                      )}
                      {form.whatsappRedirectUrl && (
                        <div className="flex items-center gap-1.5 text-emerald-400">
                          <span>💬 Redirige a WhatsApp al enviar</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Barra de Acciones */}
                  <div className="pt-4 mt-4 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        onClick={() => handleCopyLink(form.slug)}
                        className="py-1.5 px-2 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl text-[11px] font-semibold text-slate-800 dark:text-slate-200 transition flex items-center justify-center gap-1"
                        title="Copiar enlace público"
                      >
                        <span>🔗</span> Enlace
                      </button>
                      <button
                        onClick={() => setQrModal({ open: true, form })}
                        className="py-1.5 px-2 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl text-[11px] font-semibold text-slate-800 dark:text-slate-200 transition flex items-center justify-center gap-1"
                        title="Generar código QR"
                      >
                        <span>📱</span> QR
                      </button>
                      <button
                        onClick={() => setIframeModal({ open: true, form })}
                        className="py-1.5 px-2 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl text-[11px] font-semibold text-slate-800 dark:text-slate-200 transition flex items-center justify-center gap-1"
                        title="Incrustar Iframe"
                      >
                        <span>💻</span> Iframe
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        onClick={() => handleOpenSubmissions(form)}
                        className="text-xs font-bold text-sky-400 hover:text-sky-300 flex items-center gap-1"
                      >
                        <span>📋</span> Ver Leads ({form.submissionsCount})
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleOpenEdit(form)}
                          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Editar Formulario"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={() => handleDeleteForm(form.id)}
                          className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                          title="Eliminar Formulario"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 1: CÓDIGO QR PARA TIENDAS Y MOSTRADORES             */}
      {/* ========================================================= */}
      {qrModal.open && qrModal.form && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl animate-fade-in">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200/80 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📱</span> Código QR de Formulario
              </h3>
              <button
                onClick={() => setQrModal({ open: false, form: null })}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                Imprime o comparte este código QR en tu tienda física, mesas, mostradores o volantes.
              </p>
              {/* Render de Código QR vía API de Alta Disponibilidad */}
              <div className="bg-white p-4 rounded-2xl inline-block shadow-lg mx-auto">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
                    getPublicUrl(qrModal.form.slug)
                  )}`}
                  alt="Código QR"
                  className="w-48 h-48 object-contain"
                />
              </div>
              <div className="mt-3 text-xs font-mono text-sky-400 truncate">
                {getPublicUrl(qrModal.form.slug)}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => handleCopyLink(qrModal.form.slug)}
                className="flex-1 py-2 px-3 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Copiar Enlace
              </button>
              <a
                href={`https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(
                  getPublicUrl(qrModal.form.slug)
                )}`}
                download={`QR_${qrModal.form.slug}.png`}
                target="_blank"
                rel="noreferrer"
                className="flex-1 py-2 px-3 rounded-xl text-xs font-bold text-white text-center shadow"
                style={{ backgroundColor: orgPrimaryColor }}
              >
                Descargar QR
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 2: CÓDIGO IFRAME PARA INCRUSTAR EN WEBS EXTERNAS    */}
      {/* ========================================================= */}
      {iframeModal.open && iframeModal.form && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-fade-in">
            <div className="flex justify-between items-center pb-2 border-b border-slate-200/80 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>💻</span> Código Iframe para tu Sitio Web
              </h3>
              <button
                onClick={() => setIframeModal({ open: false, form: null })}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Copia y pega este código HTML en cualquier página de WordPress, Shopify, Webflow o HTML plano para incrustar el formulario directamente.
            </p>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 text-xs font-mono text-slate-700 dark:text-slate-300 break-all select-all">
              {`<iframe src="${getPublicUrl(iframeModal.form.slug)}" width="100%" height="650" style="border:none;border-radius:16px;" allow="camera;microphone"></iframe>`}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  const code = `<iframe src="${getPublicUrl(iframeModal.form.slug)}" width="100%" height="650" style="border:none;border-radius:16px;" allow="camera;microphone"></iframe>`;
                  navigator.clipboard.writeText(code);
                  showNotice('¡Código Iframe copiado al portapapeles!');
                }}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow"
                style={{ backgroundColor: orgPrimaryColor }}
              >
                Copiar Código HTML
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 3: TABLA DE LEADS / RESPUESTAS CAPTURADAS           */}
      {/* ========================================================= */}
      {submissionsModal.open && submissionsModal.form && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-3xl max-w-4xl w-full p-6 shadow-2xl flex flex-col max-h-[85vh] animate-fade-in">
            <div className="flex justify-between items-center pb-4 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>📋</span>
                  <span>Leads Capturados: {submissionsModal.form.title}</span>
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  Total de envíos registrados: {submissionsModal.list.length}
                </span>
              </div>
              <button
                onClick={() => setSubmissionsModal({ open: false, form: null, list: [], loading: false })}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto my-4 border border-slate-200/80 dark:border-slate-800 rounded-2xl">
              {submissionsModal.loading ? (
                <div className="p-12 text-center text-slate-500 dark:text-slate-400">
                  <div className="animate-spin rounded-full h-8 w-8 border-2 border-sky-500 border-t-transparent mx-auto mb-2" />
                  <span className="text-xs">Cargando respuestas...</span>
                </div>
              ) : submissionsModal.list.length === 0 ? (
                <div className="p-12 text-center text-slate-500 dark:text-slate-400 text-xs">
                  Aún no se han recibido respuestas en este formulario.
                </div>
              ) : (
                <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                  <thead className="bg-white dark:bg-[#111827] text-slate-500 dark:text-slate-400 uppercase text-[10px] font-bold tracking-wider sticky top-0 border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Contacto</th>
                      <th className="px-4 py-3">Teléfono / Email</th>
                      <th className="px-4 py-3">Respuestas del Formulario</th>
                      <th className="px-4 py-3 text-right">Fecha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60 font-medium">
                    {submissionsModal.list.map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                          {sub.contact?.firstName} {sub.contact?.lastName || ''}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          <div>{sub.contact?.phone || '-'}</div>
                          <div className="text-[10px] text-slate-500">{sub.contact?.email || ''}</div>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-700 dark:text-slate-300">
                          <div className="max-w-md space-y-0.5">
                            {Object.entries(sub.payload || {}).map(([k, v]) => (
                              <div key={k} className="truncate">
                                <strong className="text-slate-500 dark:text-slate-400">{k}:</strong> {String(v)}
                              </div>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-500 dark:text-slate-400 text-[11px]">
                          {new Date(sub.createdAt).toLocaleDateString('es-ES', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSubmissionsModal({ open: false, form: null, list: [], loading: false })}
                className="px-4 py-2 bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-semibold"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default FormsBuilder;
