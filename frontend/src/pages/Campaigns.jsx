import { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../lib/api';
import { useOrganization } from '../context/OrganizationContext';

export function Campaigns() {
  const { organization } = useOrganization();
  const primaryColor = organization?.primaryColor || '#0284c7';

  // Navegación de pestañas
  const [activeTab, setActiveTab] = useState('campaigns'); // 'campaigns' | 'templates'

  // Estados de datos
  const [campaigns, setCampaigns] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncingMeta, setSyncingMeta] = useState(false);
  const [notification, setNotification] = useState(null);

  // Estados de Modal Nueva Campaña
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [campaignName, setCampaignName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [audienceSource, setAudienceSource] = useState('ALL'); // 'ALL' | 'TAGS'
  const [selectedTagIds, setSelectedTagIds] = useState([]);
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const [audiencePreview, setAudiencePreview] = useState({ totalCount: 0, sample: [] });
  const [previewLoading, setPreviewLoading] = useState(false);

  // Estados de Modal Detalle de Campaña
  const [viewingCampaign, setViewingCampaign] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Estados del Constructor de Plantillas
  const [showTemplateBuilder, setShowTemplateBuilder] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState('MARKETING');
  const [tplLanguage, setTplLanguage] = useState('es');
  const [tplHeaderType, setTplHeaderType] = useState('NONE');
  const [tplHeaderText, setTplHeaderText] = useState('');
  const [tplBodyText, setTplBodyText] = useState(
    'Hola {{1}}, tenemos una propuesta exclusiva para tu empresa {{2}}. ¡Aprovecha hoy nuestras promociones!'
  );
  const [tplFooterText, setTplFooterText] = useState('Responde STOP para darte de baja.');
  const [tplButtons, setTplButtons] = useState([
    { type: 'QUICK_REPLY', text: 'Me interesa saber más' },
    { type: 'URL', text: 'Ver Catálogo', url: 'https://miempresa.com/ofertas' },
  ]);
  const [creatingTemplate, setCreatingTemplate] = useState(false);

  // Notificación flotante de feedback
  const showNotice = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  };

  // Cargar datos iniciales
  const loadInitialData = useCallback(async () => {
    setLoading(true);
    try {
      const [cList, tList, tagsList] = await Promise.all([
        api.getCampaigns().catch(() => []),
        api.getTemplates().catch(() => []),
        api.getTags().catch(() => []),
      ]);
      setCampaigns(cList);
      setTemplates(tList);
      setTags(tagsList);
    } catch (err) {
      console.error('[Campaigns] Error cargando datos:', err);
      showNotice('Error cargando información de campañas y plantillas', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  // Actualizar previsualización de audiencia en el modal de nueva campaña
  const updateAudiencePreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const res = await api.previewAudience({
        source: audienceSource,
        targetTagIds: audienceSource === 'TAGS' ? selectedTagIds : [],
      });
      setAudiencePreview(res);
    } catch (err) {
      console.error('[Campaigns] Error previsualizando audiencia:', err);
    } finally {
      setPreviewLoading(false);
    }
  }, [audienceSource, selectedTagIds]);

  useEffect(() => {
    if (showCampaignModal) {
      updateAudiencePreview();
    }
  }, [showCampaignModal, audienceSource, selectedTagIds, updateAudiencePreview]);

  // Sincronizar plantillas con Meta Graph API
  const handleSyncTemplates = async () => {
    setSyncingMeta(true);
    try {
      const res = await api.syncTemplates();
      showNotice(
        `Sincronización exitosa: ${res.metaCount || 0} plantillas en Meta, ${res.updatedCount || 0} actualizadas localmente.`
      );
      const tList = await api.getTemplates();
      setTemplates(tList);
    } catch (err) {
      showNotice(err.message || 'Error al sincronizar con Meta API', 'error');
    } finally {
      setSyncingMeta(false);
    }
  };

  // Lanzar campaña existente
  const handleLaunchCampaign = async (campaignId) => {
    try {
      await api.launchCampaign(campaignId);
      showNotice('¡Campaña iniciada con éxito! El motor de difusión está enviando mensajes.');
      const updated = await api.getCampaigns();
      setCampaigns(updated);
    } catch (err) {
      showNotice(err.message || 'Error al iniciar campaña', 'error');
    }
  };

  // Ver detalle de destinatarios de campaña
  const handleOpenDetail = async (campaignId) => {
    setDetailLoading(true);
    try {
      const data = await api.getCampaign(campaignId);
      setViewingCampaign(data);
    } catch (err) {
      showNotice('No se pudo cargar el detalle de la campaña', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  // Eliminar campaña
  const handleDeleteCampaign = async (campaignId) => {
    if (!window.confirm('¿Seguro que deseas eliminar esta campaña y sus registros de envío?')) return;
    try {
      await api.deleteCampaign(campaignId);
      setCampaigns((prev) => prev.filter((c) => c.id !== campaignId));
      showNotice('Campaña eliminada');
    } catch (err) {
      showNotice(err.message || 'Error al eliminar campaña', 'error');
    }
  };

  // Guardar nueva campaña
  const handleCreateCampaignSubmit = async (e) => {
    e.preventDefault();
    if (!campaignName.trim()) {
      showNotice('El nombre de la campaña es obligatorio', 'error');
      return;
    }
    if (!selectedTemplateId) {
      showNotice('Debes seleccionar una plantilla oficial para enviar', 'error');
      return;
    }

    setCreatingCampaign(true);
    try {
      await api.createCampaign({
        name: campaignName.trim(),
        templateId: selectedTemplateId,
        targetTagIds: audienceSource === 'TAGS' ? selectedTagIds : [],
        autoLaunch,
      });

      showNotice(
        autoLaunch
          ? '¡Campaña creada y enviando en segundo plano!'
          : 'Campaña guardada en borrador exitosamente.'
      );
      setShowCampaignModal(false);
      setCampaignName('');
      setSelectedTemplateId('');
      setSelectedTagIds([]);
      const updated = await api.getCampaigns();
      setCampaigns(updated);
    } catch (err) {
      showNotice(err.message || 'Error al crear la campaña', 'error');
    } finally {
      setCreatingCampaign(false);
    }
  };

  // Guardar y enviar plantilla a Meta
  const handleCreateTemplateSubmit = async (e) => {
    e.preventDefault();
    const cleanName = tplName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
    if (!cleanName) {
      showNotice('Ingresa un nombre válido para la plantilla (ej: promo_navidad)', 'error');
      return;
    }
    if (!tplBodyText.trim()) {
      showNotice('El cuerpo del mensaje no puede estar vacío', 'error');
      return;
    }

    setCreatingTemplate(true);
    try {
      await api.createTemplate({
        name: cleanName,
        category: tplCategory,
        language: tplLanguage,
        headerType: tplHeaderType,
        headerText: tplHeaderType === 'TEXT' ? tplHeaderText : null,
        bodyText: tplBodyText,
        footerText: tplFooterText.trim() || null,
        buttons: tplButtons.filter((b) => b.text.trim()),
      });

      showNotice('¡Plantilla enviada exitosamente a Meta Graph API para aprobación!');
      setShowTemplateBuilder(false);
      setTplName('');
      setTplHeaderText('');
      const tList = await api.getTemplates();
      setTemplates(tList);
    } catch (err) {
      showNotice(err.message || 'Error al crear la plantilla en Meta', 'error');
    } finally {
      setCreatingTemplate(false);
    }
  };

  // Eliminar plantilla
  const handleDeleteTemplate = async (templateId) => {
    if (!window.confirm('¿Seguro que deseas eliminar esta plantilla de Meta y de tu sistema?')) return;
    try {
      await api.deleteTemplate(templateId);
      setTemplates((prev) => prev.filter((t) => t.id !== templateId));
      showNotice('Plantilla eliminada exitosamente');
    } catch (err) {
      showNotice(err.message || 'Error al eliminar plantilla', 'error');
    }
  };

  // Manejo de botones dinámicos en el constructor
  const handleAddButton = () => {
    if (tplButtons.length >= 3) {
      showNotice('Meta permite un máximo de 3 botones interactivos por plantilla', 'error');
      return;
    }
    setTplButtons((prev) => [...prev, { type: 'QUICK_REPLY', text: `Opción ${prev.length + 1}` }]);
  };

  const handleRemoveButton = (idx) => {
    setTplButtons((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateButton = (idx, field, value) => {
    setTplButtons((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      return next;
    });
  };

  // Inserción de variable en el cuerpo
  const handleInsertVariable = (varNum) => {
    setTplBodyText((prev) => `${prev} {{${varNum}}}`);
  };

  // Métricas agregadas de campañas
  const stats = useMemo(() => {
    const totalCampaigns = campaigns.length;
    const totalRecipients = campaigns.reduce((acc, c) => acc + (c.totalRecipients || 0), 0);
    const totalSent = campaigns.reduce((acc, c) => acc + (c.sentCount || 0), 0);
    const totalDelivered = campaigns.reduce((acc, c) => acc + (c.deliveredCount || 0), 0);
    const totalRead = campaigns.reduce((acc, c) => acc + (c.readCount || 0), 0);

    const deliveryRate = totalSent > 0 ? ((totalDelivered / totalSent) * 100).toFixed(1) : '0.0';
    const readRate = totalDelivered > 0 ? ((totalRead / totalDelivered) * 100).toFixed(1) : '0.0';

    return { totalCampaigns, totalRecipients, totalSent, totalDelivered, totalRead, deliveryRate, readRate };
  }, [campaigns]);

  // Lista de plantillas aprobadas o utilizables
  const approvedTemplates = useMemo(() => {
    return templates.filter((t) => t.status === 'APPROVED' || t.status === 'PENDING');
  }, [templates]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Notificación flotante */}
      {notification && (
        <div
          className={`fixed top-5 right-5 z-50 px-5 py-3 rounded-xl shadow-2xl text-sm font-semibold flex items-center gap-3 animate-fade-in transition-all ${ notification.type === 'error' ? 'bg-rose-500/95 text-white border border-rose-400' : 'bg-emerald-500/95 text-white border border-emerald-400' }`}
        >
          <span>{notification.type === 'error' ? '⚠️' : '✅'}</span>
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header Principal con Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-3">
            <span>📣</span>
            <span>Campañas y Plantillas de WhatsApp</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Envía difusiones oficiales masivas autorizadas por Meta con alta tasa de apertura y sin riesgo de baneo.
          </p>
        </div>

        {/* Botones de acción según pestaña activa */}
        <div className="flex items-center gap-3">
          {activeTab === 'campaigns' ? (
            <button
              onClick={() => setShowCampaignModal(true)}
              className="px-4 py-2.5 rounded-xl font-bold text-sm text-white shadow-lg transition-transform hover:scale-105 active:scale-95 flex items-center gap-2"
              style={{ backgroundColor: primaryColor }}
            >
              <span>🚀</span>
              <span>Nueva Campaña</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={handleSyncTemplates}
                disabled={syncingMeta}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition flex items-center gap-2"
              >
                <span className={syncingMeta ? 'animate-spin' : ''}>🔄</span>
                <span>{syncingMeta ? 'Sincronizando...' : 'Sincronizar Meta'}</span>
              </button>
              <button
                onClick={() => setShowTemplateBuilder((prev) => !prev)}
                className="px-4 py-2.5 rounded-xl font-bold text-sm text-white shadow-lg transition-transform hover:scale-105 active:scale-95 flex items-center gap-2"
                style={{ backgroundColor: primaryColor }}
              >
                <span>{showTemplateBuilder ? '✕ Cerrar Editor' : '✨ Crear Plantilla Oficial'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Selector de Pestañas */}
      <div className="flex gap-2 border-b border-slate-200/80 dark:border-slate-800">
        <button
          onClick={() => setActiveTab('campaigns')}
          className={`pb-3 px-4 text-sm font-extrabold transition-all border-b-2 flex items-center gap-2 ${ activeTab === 'campaigns' ? 'border-sky-500 text-sky-400' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-200' }`}
        >
          <span>📣</span>
          <span>Campañas de Difusión ({campaigns.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('templates')}
          className={`pb-3 px-4 text-sm font-extrabold transition-all border-b-2 flex items-center gap-2 ${ activeTab === 'templates' ? 'border-sky-500 text-sky-400' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-200' }`}
        >
          <span>📄</span>
          <span>Plantillas Oficiales Meta ({templates.length})</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* PESTAÑA 1: CAMPAÑAS DE DIFUSIÓN MASIVAS                       */}
      {/* ============================================================== */}
      {activeTab === 'campaigns' && (
        <div className="space-y-6">
          {/* Fila de Métricas Principales (KPI Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Total Campañas</span>
                <span className="text-xl">📊</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white">{stats.totalCampaigns}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Registradas en el CRM</div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Mensajes Enviados</span>
                <span className="text-xl">📨</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white">
                {stats.totalSent} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/ {stats.totalRecipients}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Despachados vía Meta API</div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-emerald-400 text-xs font-bold uppercase tracking-wider">
                <span>Tasa de Entrega</span>
                <span className="text-xl">✅</span>
              </div>
              <div className="mt-3 text-2xl font-black text-emerald-400">{stats.deliveryRate}%</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{stats.totalDelivered} mensajes confirmados</div>
            </div>

            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-sky-400 text-xs font-bold uppercase tracking-wider">
                <span>Tasa de Lectura</span>
                <span className="text-xl">👁️</span>
              </div>
              <div className="mt-3 text-2xl font-black text-sky-400">{stats.readRate}%</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{stats.totalRead} vistos por clientes</div>
            </div>
          </div>

          {/* Tabla de Campañas */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📜</span>
                <span>Historial de Difusiones Masivas</span>
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {campaigns.length} {campaigns.length === 1 ? 'campaña registrada' : 'campañas registradas'}
              </span>
            </div>

            {loading ? (
              <div className="p-12 text-center text-slate-500 dark:text-slate-400">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-sky-500 border-t-transparent mx-auto mb-3"></div>
                <p className="text-sm">Cargando campañas de difusión...</p>
              </div>
            ) : campaigns.length === 0 ? (
              <div className="p-12 text-center text-slate-500 dark:text-slate-400">
                <div className="text-4xl mb-3">📣</div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">No has creado ninguna campaña aún</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  Crea tu primera campaña masiva para comunicarte con tus leads y clientes en WhatsApp de forma segmentada.
                </p>
                <button
                  onClick={() => setShowCampaignModal(true)}
                  className="mt-4 px-4 py-2 rounded-xl text-xs font-bold text-white shadow"
                  style={{ backgroundColor: primaryColor }}
                >
                  + Crear Primera Campaña
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                  <thead className="bg-slate-50 dark:bg-[#111827] text-slate-500 dark:text-slate-400 uppercase text-[10px] font-extrabold tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="px-6 py-3.5">Campaña / Plantilla</th>
                      <th className="px-6 py-3.5">Estado</th>
                      <th className="px-6 py-3.5">Progreso de Envío</th>
                      <th className="px-6 py-3.5 text-center">Enviados</th>
                      <th className="px-6 py-3.5 text-center">Entregados</th>
                      <th className="px-6 py-3.5 text-center">Leídos</th>
                      <th className="px-6 py-3.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                    {campaigns.map((c) => {
                      const percent =
                        c.totalRecipients > 0 ? Math.min(100, Math.round((c.sentCount / c.totalRecipients) * 100)) : 0;

                      return (
                        <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition">
                          <td className="px-6 py-4">
                            <div className="font-extrabold text-slate-900 dark:text-white text-sm">{c.name}</div>
                            <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="bg-white dark:bg-[#1E293B] text-sky-400 px-2 py-0.5 rounded font-mono">
                                {c.template?.name || 'Plantilla'}
                              </span>
                              <span>•</span>
                              <span>{new Date(c.createdAt).toLocaleDateString('es-ES', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            {c.status === 'COMPLETED' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                <span>●</span> Finalizada
                              </span>
                            )}
                            {c.status === 'SENDING' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-500/10 text-sky-400 border border-sky-500/20 animate-pulse">
                                <span>🔄</span> Enviando...
                              </span>
                            )}
                            {c.status === 'QUEUED' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                <span>⏳</span> En Cola
                              </span>
                            )}
                            {c.status === 'DRAFT' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white dark:bg-[#1E293B] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                                <span>📝</span> Borrador
                              </span>
                            )}
                            {c.status === 'FAILED' && (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                                <span>❌</span> Fallida
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 min-w-[160px]">
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <span className="font-semibold text-slate-700 dark:text-slate-300">{percent}% completado</span>
                              <span className="text-slate-500 dark:text-slate-400">{c.sentCount} / {c.totalRecipients}</span>
                            </div>
                            <div className="w-full bg-white dark:bg-[#1E293B] rounded-full h-2 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${percent}%`,
                                  backgroundColor: c.status === 'COMPLETED' ? '#10B981' : primaryColor,
                                }}
                              />
                            </div>
                          </td>
                          <td className="px-6 py-4 text-center font-bold text-slate-800 dark:text-slate-200">
                            {c.sentCount}
                          </td>
                          <td className="px-6 py-4 text-center font-bold text-emerald-400">
                            {c.deliveredCount}
                          </td>
                          <td className="px-6 py-4 text-center font-bold text-sky-400">
                            {c.readCount}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {c.status === 'DRAFT' && (
                                <button
                                  onClick={() => handleLaunchCampaign(c.id)}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center gap-1 shadow"
                                  title="Iniciar Envío"
                                >
                                  <span>🚀</span> Enviar
                                </button>
                              )}
                              <button
                                onClick={() => handleOpenDetail(c.id)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition"
                                title="Ver Destinatarios y Logs"
                              >
                                👁️ Detalle
                              </button>
                              <button
                                onClick={() => handleDeleteCampaign(c.id)}
                                className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                                title="Eliminar Campaña"
                              >
                                🗑️
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* PESTAÑA 2: GESTOR DE PLANTILLAS Y PHONE MOCKUP                */}
      {/* ============================================================== */}
      {activeTab === 'templates' && (
        <div className="space-y-6">
          {/* Constructor Interactivo de Plantillas (Toggle) */}
          {showTemplateBuilder && (
            <div className="bg-white dark:bg-[#0F172A] border border-sky-500/40 rounded-3xl p-6 shadow-2xl animate-fade-in">
              <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-200/80 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>✨</span>
                    <span>Constructor Visual de Plantilla WhatsApp</span>
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Diseña la plantilla y previsualiza en tiempo real cómo la recibirá el usuario en su teléfono.
                  </p>
                </div>
                <button
                  onClick={() => setShowTemplateBuilder(false)}
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg text-lg"
                >
                  ✕
                </button>
              </div>

              {/* Grid 2 Columnas: Formulario a la Izquierda, Celular a la Derecha */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Columna Izquierda: Formulario de Plantilla */}
                <form onSubmit={handleCreateTemplateSubmit} className="lg:col-span-7 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Nombre de la Plantilla (snake_case) *
                      </label>
                      <input
                        type="text"
                        required
                        value={tplName}
                        onChange={(e) =>
                          setTplName(
                            e.target.value
                              .toLowerCase()
                              .replace(/\s+/g, '_')
                              .replace(/[^a-z0-9_]/g, '')
                          )
                        }
                        placeholder="ej: promo_lanzamiento_2026"
                        className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                      <span className="text-[10px] text-slate-500 mt-0.5 block">
                        Solo minúsculas, números y guiones bajos (Requisito Meta).
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Categoría Oficial *</label>
                      <select
                        value={tplCategory}
                        onChange={(e) => setTplCategory(e.target.value)}
                        className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      >
                        <option value="MARKETING">MARKETING (Ofertas, promociones, bienvenida)</option>
                        <option value="UTILITY">UTILITY (Confirmaciones de orden, avisos de cuenta)</option>
                        <option value="AUTHENTICATION">AUTHENTICATION (Códigos OTP de seguridad)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Idioma *</label>
                      <select
                        value={tplLanguage}
                        onChange={(e) => setTplLanguage(e.target.value)}
                        className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      >
                        <option value="es">Español (es)</option>
                        <option value="es_MX">Español México (es_MX)</option>
                        <option value="en_US">Inglés USA (en_US)</option>
                        <option value="pt_BR">Portugués Brasil (pt_BR)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Tipo de Encabezado (Header)</label>
                      <select
                        value={tplHeaderType}
                        onChange={(e) => setTplHeaderType(e.target.value)}
                        className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      >
                        <option value="NONE">Sin Encabezado</option>
                        <option value="TEXT">Texto Destacado (Negrita)</option>
                        <option value="IMAGE">Imagen Multimedia</option>
                        <option value="DOCUMENT">Documento PDF</option>
                      </select>
                    </div>
                  </div>

                  {tplHeaderType === 'TEXT' && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Texto del Encabezado</label>
                      <input
                        type="text"
                        maxLength={60}
                        value={tplHeaderText}
                        onChange={(e) => setTplHeaderText(e.target.value)}
                        placeholder="Ej: 🔥 Gran Oportunidad de Temporada"
                        className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  )}

                  {/* Cuerpo del Mensaje */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Cuerpo del Mensaje (Body) *
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleInsertVariable(1)}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-sky-400 border border-slate-200 dark:border-slate-700"
                          title="Inserta nombre del contacto"
                        >
                          + Nombre {'{{1}}'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInsertVariable(2)}
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-sky-400 border border-slate-200 dark:border-slate-700"
                          title="Inserta empresa o apellido"
                        >
                          + Empresa {'{{2}}'}
                        </button>
                      </div>
                    </div>
                    <textarea
                      required
                      rows={5}
                      maxLength={1024}
                      value={tplBodyText}
                      onChange={(e) => setTplBodyText(e.target.value)}
                      placeholder="Escribe el mensaje con variables..."
                      className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 leading-relaxed font-sans"
                    />
                    <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
                      <span>Usa {'{{1}}'} para Nombre y {'{{2}}'} para Empresa o Apellido.</span>
                      <span>{tplBodyText.length} / 1024</span>
                    </div>
                  </div>

                  {/* Pie de Página */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Pie de Página (Footer Opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={tplFooterText}
                      onChange={(e) => setTplFooterText(e.target.value)}
                      placeholder="Ej: Responde STOP para desuscribirte"
                      className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  {/* Botones Interactivos */}
                  <div className="border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3.5 bg-slate-50 dark:bg-[#0F172A]/70 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>🔘</span>
                        <span>Botones Interactivos ({tplButtons.length}/3)</span>
                      </label>
                      {tplButtons.length < 3 && (
                        <button
                          type="button"
                          onClick={handleAddButton}
                          className="text-[11px] font-bold text-sky-400 hover:text-sky-300"
                        >
                          + Agregar Botón
                        </button>
                      )}
                    </div>

                    {tplButtons.map((btn, idx) => (
                      <div key={idx} className="flex items-center gap-2 bg-white dark:bg-[#111827] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800">
                        <select
                          value={btn.type}
                          onChange={(e) => handleUpdateButton(idx, 'type', e.target.value)}
                          className="bg-white dark:bg-[#1E293B] text-[11px] text-slate-900 dark:text-white rounded-lg px-2 py-1.5 border border-slate-200 dark:border-slate-700"
                        >
                          <option value="QUICK_REPLY">Respuesta Rápida</option>
                          <option value="URL">Enlace Web (URL)</option>
                          <option value="PHONE_NUMBER">Llamar Teléfono</option>
                        </select>

                        <input
                          type="text"
                          maxLength={25}
                          value={btn.text}
                          onChange={(e) => handleUpdateButton(idx, 'text', e.target.value)}
                          placeholder="Texto del botón"
                          className="flex-1 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                        />

                        {btn.type === 'URL' && (
                          <input
                            type="url"
                            value={btn.url || ''}
                            onChange={(e) => handleUpdateButton(idx, 'url', e.target.value)}
                            placeholder="https://..."
                            className="flex-1 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                          />
                        )}

                        {btn.type === 'PHONE_NUMBER' && (
                          <input
                            type="tel"
                            value={btn.phoneNumber || ''}
                            onChange={(e) => handleUpdateButton(idx, 'phoneNumber', e.target.value)}
                            placeholder="+58412..."
                            className="flex-1 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                          />
                        )}

                        <button
                          type="button"
                          onClick={() => handleRemoveButton(idx)}
                          className="text-slate-500 dark:text-slate-400 hover:text-rose-400 p-1"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Botón de Enviar */}
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={creatingTemplate}
                      className="w-full py-3 rounded-xl font-bold text-sm text-white shadow-xl transition-transform hover:scale-[1.01] active:scale-[0.99] flex items-center justify-center gap-2"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {creatingTemplate ? (
                        <>
                          <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                          <span>Registrando en Meta Graph API...</span>
                        </>
                      ) : (
                        <>
                          <span>🚀</span>
                          <span>Enviar a Aprobación Oficial de Meta</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Columna Derecha: Mockup Interactivo de WhatsApp en Smartphone */}
                <div className="lg:col-span-5 flex justify-center">
                  <div className="w-[320px] sm:w-[340px] bg-white dark:bg-[#111827] border-4 border-slate-200/80 dark:border-slate-800 rounded-[40px] overflow-hidden shadow-2xl p-2.5 relative">
                    {/* Isla o Notch */}
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 w-28 h-4 bg-white dark:bg-[#0F172A] rounded-full z-20 flex items-center justify-center">
                      <div className="w-2.5 h-2.5 bg-white dark:bg-[#1E293B] rounded-full mr-2" />
                      <div className="w-1.5 h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full" />
                    </div>

                    {/* Pantalla del Teléfono */}
                    <div className="bg-[#0b141a] rounded-[32px] overflow-hidden flex flex-col h-[520px] border border-slate-200/80 dark:border-slate-800">
                      {/* Top Bar de WhatsApp */}
                      <div className="bg-[#202c33] px-3 pt-6 pb-2.5 flex items-center justify-between text-slate-900 dark:text-white border-b border-[#2a3942]">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 dark:text-slate-400">‹</span>
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-black"
                            style={{ backgroundColor: primaryColor }}
                          >
                            {organization?.name?.charAt(0) || 'M'}
                          </div>
                          <div>
                            <div className="text-xs font-bold flex items-center gap-1">
                              <span>{organization?.name || 'Mi Negocio'}</span>
                              <span className="text-emerald-400 text-[10px]">✓</span>
                            </div>
                            <div className="text-[9px] text-emerald-400">Cuenta de empresa oficial</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs">
                          <span>📞</span>
                          <span>⋮</span>
                        </div>
                      </div>

                      {/* Área de Chat con Fondo Estilizado */}
                      <div className="flex-1 p-3 overflow-y-auto space-y-2 flex flex-col justify-end bg-gradient-to-b from-[#0b141a] to-[#081015]">
                        <div className="text-center my-1">
                          <span className="bg-[#182229] text-[#8696a0] text-[9px] px-2 py-0.5 rounded-md">
                            HOY
                          </span>
                        </div>

                        {/* Mensaje Oficial de WhatsApp (Burbuja) */}
                        <div className="max-w-[92%] bg-[#005c4b] text-[#e9edef] rounded-2xl rounded-tl-sm p-3 shadow-md space-y-2 border border-[#006e59]/40">
                          {/* Encabezado Mockup */}
                          {tplHeaderType === 'TEXT' && tplHeaderText && (
                            <div className="font-extrabold text-xs text-slate-900 dark:text-white pb-1 border-b border-[#007b64]/60">
                              {tplHeaderText}
                            </div>
                          )}

                          {tplHeaderType === 'IMAGE' && (
                            <div className="w-full h-28 bg-[#1f3c36] rounded-xl flex flex-col items-center justify-center text-slate-700 dark:text-slate-300 border border-[#007b64]/50">
                              <span className="text-2xl mb-1">🖼️</span>
                              <span className="text-[10px] text-emerald-200 font-medium">Imagen Promocional</span>
                            </div>
                          )}

                          {tplHeaderType === 'DOCUMENT' && (
                            <div className="flex items-center gap-2 p-2 bg-[#1f3c36] rounded-xl border border-[#007b64]/50">
                              <span className="text-xl">📄</span>
                              <div className="text-[10px]">
                                <div className="font-bold text-slate-900 dark:text-white">Documento_Informativo.pdf</div>
                                <div className="text-[9px] text-emerald-200">1.2 MB</div>
                              </div>
                            </div>
                          )}

                          {/* Cuerpo con Variables Interpoladas y Resaltadas */}
                          <div className="text-[11px] leading-relaxed whitespace-pre-wrap font-sans">
                            {tplBodyText
                              .split(/(\{\{\d+\}\})/)
                              .map((chunk, idx) => {
                                if (chunk === '{{1}}') {
                                  return (
                                    <span
                                      key={idx}
                                      className="bg-emerald-300 text-emerald-950 font-bold px-1 rounded mx-0.5"
                                    >
                                      Juan Pérez
                                    </span>
                                  );
                                }
                                if (chunk === '{{2}}') {
                                  return (
                                    <span
                                      key={idx}
                                      className="bg-sky-300 text-sky-950 font-bold px-1 rounded mx-0.5"
                                    >
                                      Acme Corp
                                    </span>
                                  );
                                }
                                return chunk;
                              })}
                          </div>

                          {/* Footer Mockup */}
                          {tplFooterText && (
                            <div className="text-[9px] text-[#8696a0] pt-1">
                              {tplFooterText}
                            </div>
                          )}

                          {/* Timestamp y Checks */}
                          <div className="flex items-center justify-end gap-1 text-[9px] text-[#8696a0] -mt-1">
                            <span>10:45 AM</span>
                            <span className="text-sky-400">✓✓</span>
                          </div>
                        </div>

                        {/* Botones Interactivos debajo de la burbuja */}
                        {tplButtons.length > 0 && (
                          <div className="max-w-[92%] space-y-1">
                            {tplButtons.map((b, i) => (
                              <div
                                key={i}
                                className="bg-[#202c33] hover:bg-[#2a3942] text-[#00a884] font-bold text-[11px] py-2 px-3 rounded-xl text-center shadow flex items-center justify-center gap-1.5 border border-[#2a3942] transition"
                              >
                                {b.type === 'URL' && <span>🔗</span>}
                                {b.type === 'PHONE_NUMBER' && <span>📞</span>}
                                {b.type === 'QUICK_REPLY' && <span>💬</span>}
                                <span>{b.text || `Botón ${i + 1}`}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Barra Inferior Simulada */}
                      <div className="bg-[#202c33] p-2 flex items-center gap-2 border-t border-[#2a3942]">
                        <div className="flex-1 bg-[#2a3942] h-7 rounded-full px-3 flex items-center text-[10px] text-slate-500 dark:text-slate-400">
                          Escribe un mensaje...
                        </div>
                        <div className="w-7 h-7 bg-[#00a884] rounded-full flex items-center justify-center text-white text-xs">
                          🎙️
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tabla de Plantillas Oficiales Existentes */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>📋</span>
                  <span>Plantillas Aprobadas y en Revisión de Meta</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Solo las plantillas con estado <strong>APPROVED</strong> pueden enviarse masivamente en campañas.
                </p>
              </div>
              <button
                onClick={handleSyncTemplates}
                disabled={syncingMeta}
                className="text-xs font-semibold text-sky-400 hover:text-sky-300 flex items-center gap-1"
              >
                <span className={syncingMeta ? 'animate-spin' : ''}>🔄</span>
                <span>Refrescar Estados</span>
              </button>
            </div>

            {loading ? (
              <div className="p-12 text-center text-slate-500 dark:text-slate-400">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-sky-500 border-t-transparent mx-auto mb-3"></div>
                <p className="text-sm">Consultando plantillas...</p>
              </div>
            ) : templates.length === 0 ? (
              <div className="p-12 text-center text-slate-500 dark:text-slate-400">
                <div className="text-4xl mb-3">📄</div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">No tienes plantillas creadas</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  Para realizar envíos masivos oficiales en WhatsApp necesitas registrar tus plantillas y aprobarlas en Meta.
                </p>
                <button
                  onClick={() => setShowTemplateBuilder(true)}
                  className="mt-4 px-4 py-2 rounded-xl text-xs font-bold text-white shadow"
                  style={{ backgroundColor: primaryColor }}
                >
                  + Crear Primera Plantilla
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                  <thead className="bg-slate-50 dark:bg-[#111827] text-slate-500 dark:text-slate-400 uppercase text-[10px] font-extrabold tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="px-6 py-3.5">Nombre de la Plantilla</th>
                      <th className="px-6 py-3.5">Categoría</th>
                      <th className="px-6 py-3.5">Idioma</th>
                      <th className="px-6 py-3.5">Estado en Meta</th>
                      <th className="px-6 py-3.5">Vista Previa</th>
                      <th className="px-6 py-3.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                    {templates.map((tpl) => (
                      <tr key={tpl.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition">
                        <td className="px-6 py-4">
                          <div className="font-mono font-bold text-slate-900 dark:text-white text-xs">{tpl.name}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            ID Meta: {tpl.metaTemplateId || 'Pendiente'}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-300">
                            {tpl.category}
                          </span>
                        </td>
                        <td className="px-6 py-4 font-mono text-slate-700 dark:text-slate-300 uppercase">
                          {tpl.language}
                        </td>
                        <td className="px-6 py-4">
                          {tpl.status === 'APPROVED' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              <span>✓</span> Aprobada
                            </span>
                          )}
                          {tpl.status === 'PENDING' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              <span>⏳</span> En Revisión
                            </span>
                          )}
                          {tpl.status === 'REJECTED' && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20"
                              title={tpl.rejectionReason || 'Rechazada por incumplir políticas de Meta'}
                            >
                              <span>✕</span> Rechazada
                            </span>
                          )}
                          {tpl.status === 'PAUSED' && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-white dark:bg-[#1E293B] text-slate-500 dark:text-slate-400">
                              <span>⏸</span> Pausada
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 max-w-xs truncate text-slate-500 dark:text-slate-400 text-[11px]">
                          {tpl.bodyText}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => {
                                setTplName(tpl.name);
                                setTplCategory(tpl.category);
                                setTplLanguage(tpl.language);
                                setTplHeaderType(tpl.headerType);
                                setTplHeaderText(tpl.headerText || '');
                                setTplBodyText(tpl.bodyText);
                                setTplFooterText(tpl.footerText || '');
                                setTplButtons(tpl.buttons || []);
                                setShowTemplateBuilder(true);
                              }}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition"
                            >
                              👁️ Cargar en Celular
                            </button>
                            <button
                              onClick={() => handleDeleteTemplate(tpl.id)}
                              className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                              title="Eliminar Plantilla"
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: CREAR NUEVA CAMPAÑA DE DIFUSIÓN                        */}
      {/* ============================================================== */}
      {showCampaignModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl relative my-8 animate-fade-in">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>🚀</span>
                  <span>Lanzar Nueva Campaña de Difusión</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Envía una plantilla aprobada por Meta a tu audiencia seleccionada.
                </p>
              </div>
              <button
                onClick={() => setShowCampaignModal(false)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCampaignSubmit} className="space-y-4">
              {/* Nombre de Campaña */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nombre de la Campaña *
                </label>
                <input
                  type="text"
                  required
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  placeholder="Ej: Promo CyberMonday 2026 - Clientes VIP"
                  className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              {/* Selector de Plantilla Oficial */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Plantilla Oficial de WhatsApp (Meta) *
                </label>
                {approvedTemplates.length === 0 ? (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs">
                    ⚠️ No tienes plantillas aprobadas. Ve a la pestaña &ldquo;Plantillas Oficiales&rdquo; para crear una
                    o sincronizar con Meta.
                  </div>
                ) : (
                  <select
                    required
                    value={selectedTemplateId}
                    onChange={(e) => setSelectedTemplateId(e.target.value)}
                    className="w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  >
                    <option value="">-- Selecciona una plantilla aprobada --</option>
                    {approvedTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.category} - {t.language}) [{t.status}]
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Segmentación de Audiencia */}
              <div className="border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 bg-slate-50 dark:bg-[#0F172A]/70 space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Segmentación de Audiencia
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAudienceSource('ALL')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${ audienceSource === 'ALL' ? 'bg-sky-600/20 border-sky-500 text-sky-400' : 'bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-200' }`}
                  >
                    Todos los Contactos
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudienceSource('TAGS')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${ audienceSource === 'TAGS' ? 'bg-sky-600/20 border-sky-500 text-sky-400' : 'bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-200' }`}
                  >
                    Filtrar por Etiquetas (Tags)
                  </button>
                </div>

                {/* Si la opción es por Etiquetas */}
                {audienceSource === 'TAGS' && (
                  <div className="space-y-2 pt-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Selecciona las etiquetas objetivo:
                    </span>
                    <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-1">
                      {tags.map((tag) => {
                        const isSelected = selectedTagIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => {
                              setSelectedTagIds((prev) =>
                                isSelected ? prev.filter((id) => id !== tag.id) : [...prev, tag.id]
                              );
                            }}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition border flex items-center gap-1.5 ${ isSelected ? 'bg-sky-600 text-white border-sky-400 shadow' : 'bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-700' }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: tag.color || '#6366F1' }}
                            />
                            <span>{tag.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Resumen de Conteo de Destinatarios */}
                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Destinatarios con WhatsApp válido:</span>
                  <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                    {previewLoading ? (
                      <span className="text-sky-400 animate-pulse">Calculando...</span>
                    ) : (
                      `${audiencePreview.totalCount} contactos`
                    )}
                  </span>
                </div>
              </div>

              {/* Switch de Auto-Lanzamiento */}
              <div className="flex items-center justify-between p-3 bg-slate-50/90 dark:bg-[#0F172A]/80 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">Iniciar envío masivo al guardar</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                    El worker despachará los mensajes automáticamente con rate-limiting.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoLaunch}
                  onChange={(e) => setAutoLaunch(e.target.checked)}
                  className="w-4 h-4 text-sky-600 rounded bg-white dark:bg-[#1E293B] border-slate-200 dark:border-slate-700 focus:ring-sky-500 cursor-pointer"
                />
              </div>

              {/* Botones de Acción */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCampaignModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingCampaign || audiencePreview.totalCount === 0}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:opacity-50"
                  style={{ backgroundColor: primaryColor }}
                >
                  {creatingCampaign ? 'Creando campaña...' : 'Confirmar y Lanzar Campaña'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: DETALLE Y LOGS DE DESTINATARIOS DE CAMPAÑA             */}
      {/* ============================================================== */}
      {viewingCampaign && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-3xl max-w-3xl w-full p-6 shadow-2xl relative my-8 animate-fade-in max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>📊</span>
                  <span>Detalle de Campaña: {viewingCampaign.name}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Plantilla: <strong className="text-sky-400">{viewingCampaign.template?.name}</strong> • Total destinatarios:{' '}
                  <strong>{viewingCampaign.totalRecipients}</strong>
                </p>
              </div>
              <button
                onClick={() => setViewingCampaign(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg text-lg"
              >
                ✕
              </button>
            </div>

            {/* Métricas de entrega de esta campaña */}
            <div className="grid grid-cols-4 gap-2 my-4">
              <div className="bg-white dark:bg-[#111827] p-2.5 rounded-xl text-center border border-slate-200/80 dark:border-slate-800">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold">Enviados</div>
                <div className="text-base font-black text-slate-900 dark:text-white">{viewingCampaign.sentCount}</div>
              </div>
              <div className="bg-white dark:bg-[#111827] p-2.5 rounded-xl text-center border border-slate-200/80 dark:border-slate-800">
                <div className="text-[10px] text-emerald-400 uppercase font-bold">Entregados</div>
                <div className="text-base font-black text-emerald-400">{viewingCampaign.deliveredCount}</div>
              </div>
              <div className="bg-white dark:bg-[#111827] p-2.5 rounded-xl text-center border border-slate-200/80 dark:border-slate-800">
                <div className="text-[10px] text-sky-400 uppercase font-bold">Leídos</div>
                <div className="text-base font-black text-sky-400">{viewingCampaign.readCount}</div>
              </div>
              <div className="bg-white dark:bg-[#111827] p-2.5 rounded-xl text-center border border-slate-200/80 dark:border-slate-800">
                <div className="text-[10px] text-rose-400 uppercase font-bold">Fallidos</div>
                <div className="text-base font-black text-rose-400">{viewingCampaign.failedCount}</div>
              </div>
            </div>

            {/* Lista de Destinatarios */}
            <div className="flex-1 overflow-y-auto border border-slate-200/80 dark:border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
                <thead className="bg-white dark:bg-[#111827] text-slate-500 dark:text-slate-400 uppercase text-[9px] font-extrabold sticky top-0 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-2.5">Contacto</th>
                    <th className="px-4 py-2.5">Teléfono</th>
                    <th className="px-4 py-2.5">Estado</th>
                    <th className="px-4 py-2.5">Detalle / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                  {viewingCampaign.recipients?.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                      <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                        {r.contact?.firstName} {r.contact?.lastName || ''}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400 text-[11px]">
                        {r.contact?.phone || r.contact?.whatsappId || 'Sin número'}
                      </td>
                      <td className="px-4 py-2.5">
                        {r.status === 'READ' && (
                          <span className="text-sky-400 font-bold text-[10px] flex items-center gap-1">
                            <span>✓✓</span> Leído
                          </span>
                        )}
                        {r.status === 'DELIVERED' && (
                          <span className="text-emerald-400 font-bold text-[10px] flex items-center gap-1">
                            <span>✓✓</span> Entregado
                          </span>
                        )}
                        {r.status === 'SENT' && (
                          <span className="text-slate-500 dark:text-slate-400 font-semibold text-[10px] flex items-center gap-1">
                            <span>✓</span> Enviado
                          </span>
                        )}
                        {r.status === 'PENDING' && (
                          <span className="text-amber-400 font-semibold text-[10px]">⏳ Pendiente</span>
                        )}
                        {r.status === 'FAILED' && (
                          <span className="text-rose-400 font-bold text-[10px]">✕ Fallido</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400 text-[10px] truncate max-w-xs">
                        {r.errorMessage || (r.metaMessageId ? `Meta ID: ${r.metaMessageId.slice(0, 15)}...` : '-')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-4 flex justify-end">
              <button
                onClick={() => setViewingCampaign(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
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

export default Campaigns;
