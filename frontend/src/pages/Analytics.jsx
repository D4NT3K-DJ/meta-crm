import { useState, useEffect, useMemo, useCallback } from 'react';
import { api } from '../lib/api';
import { useOrganization } from '../context/OrganizationContext';

export function Analytics() {
  const { organization } = useOrganization();
  const primaryColor = organization?.primaryColor || '#0284c7';

  // Control de Pestañas
  const [activeTab, setActiveTab] = useState('performance'); // 'performance' | 'audit'

  // Estados de Filtros Globales
  const [dateRangePreset, setDateRangePreset] = useState('month'); // 'today' | 'week' | 'month' | 'custom'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState('');

  // Estados de Datos
  const [loading, setLoading] = useState(true);
  const [leaderboardData, setLeaderboardData] = useState({ agents: [], summary: {} });

  // Estados de Auditoría
  const [auditConversations, setAuditConversations] = useState([]);
  const [auditPagination, setAuditPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [auditSearch, setAuditSearch] = useState('');
  const [auditChannel, setAuditChannel] = useState('');
  const [auditStatus, setAuditStatus] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);

  // Estados del Drawer Lateral de Transcripción y Calificación
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [transcriptData, setTranscriptData] = useState(null);
  const [transcriptLoading, setTranscriptLoading] = useState(false);
  const [auditScoreInput, setAuditScoreInput] = useState(5);
  const [auditNotesInput, setAuditNotesInput] = useState('');
  const [submittingAudit, setSubmittingAudit] = useState(false);

  // Notificación flotante
  const [notification, setNotification] = useState(null);

  const showNotice = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 4000);
  };

  // Calcular fechas de acuerdo al preset
  const calculatePresetDates = useCallback((preset) => {
    const today = new Date();
    const formatYMD = (d) => d.toISOString().split('T')[0];

    if (preset === 'today') {
      const ymd = formatYMD(today);
      return { start: ymd, end: ymd };
    }
    if (preset === 'week') {
      const past = new Date();
      past.setDate(today.getDate() - 7);
      return { start: formatYMD(past), end: formatYMD(today) };
    }
    if (preset === 'month') {
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      return { start: formatYMD(startOfMonth), end: formatYMD(today) };
    }
    return { start: '', end: '' };
  }, []);

  // Inicializar fechas al montar
  useEffect(() => {
    const { start, end } = calculatePresetDates('month');
    setStartDate(start);
    setEndDate(end);
  }, [calculatePresetDates]);

  // Manejar cambio de preset de fechas
  const handlePresetChange = (preset) => {
    setDateRangePreset(preset);
    if (preset !== 'custom') {
      const { start, end } = calculatePresetDates(preset);
      setStartDate(start);
      setEndDate(end);
    }
  };

  // Cargar datos del Leaderboard de Asesores
  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const res = await api.getAgentAnalytics(params);
      setLeaderboardData(res || { agents: [], summary: {} });
    } catch (err) {
      console.error('[Analytics] Error cargando analíticas de asesores:', err);
      showNotice(err.message || 'Error al cargar analíticas del equipo', 'error');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  // Cargar lista de conversaciones para auditoría
  const loadAuditConversations = useCallback(
    async (page = 1) => {
      setAuditLoading(true);
      try {
        const params = {
          page,
          limit: 15,
        };
        if (selectedAgentId) params.agentId = selectedAgentId;
        if (auditChannel) params.channel = auditChannel;
        if (auditStatus) params.status = auditStatus;
        if (auditSearch.trim()) params.search = auditSearch.trim();
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;

        const res = await api.getAuditConversations(params);
        setAuditConversations(res?.data || []);
        setAuditPagination(res?.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
      } catch (err) {
        console.error('[Analytics] Error cargando conversaciones de auditoría:', err);
      } finally {
        setAuditLoading(false);
      }
    },
    [selectedAgentId, auditChannel, auditStatus, auditSearch, startDate, endDate]
  );

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  useEffect(() => {
    if (activeTab === 'audit') {
      loadAuditConversations(1);
    }
  }, [activeTab, loadAuditConversations]);

  // Abrir Drawer de Transcripción
  const handleOpenDrawer = async (convId) => {
    setActiveConversationId(convId);
    setDrawerOpen(true);
    setTranscriptLoading(true);
    try {
      const res = await api.getConversationTranscript(convId);
      setTranscriptData(res);
      setAuditScoreInput(res.auditScore || 5);
      setAuditNotesInput(res.auditNotes || '');
    } catch (err) {
      showNotice('No se pudo cargar la transcripción del chat', 'error');
      setDrawerOpen(false);
    } finally {
      setTranscriptLoading(false);
    }
  };

  // Guardar Calificación de Calidad
  const handleSaveAudit = async (e) => {
    e.preventDefault();
    if (!activeConversationId) return;

    setSubmittingAudit(true);
    try {
      await api.auditConversation(activeConversationId, {
        auditScore: parseInt(auditScoreInput, 10),
        auditNotes: auditNotesInput.trim() || null,
      });

      showNotice('¡Calificación y retroalimentación guardadas con éxito!');

      // Actualizar datos locales en la tabla
      setAuditConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? { ...c, auditScore: parseInt(auditScoreInput, 10), auditNotes: auditNotesInput.trim() }
            : c
        )
      );

      // Actualizar datos del drawer
      if (transcriptData) {
        setTranscriptData({
          ...transcriptData,
          auditScore: parseInt(auditScoreInput, 10),
          auditNotes: auditNotesInput.trim(),
        });
      }

      // Refrescar Leaderboard para actualizar puntajes promedio
      loadLeaderboard();
    } catch (err) {
      showNotice(err.message || 'Error al guardar la auditoría', 'error');
    } finally {
      setSubmittingAudit(false);
    }
  };

  // Exportar Reporte a CSV
  const handleExportCSV = () => {
    if (!leaderboardData.agents || leaderboardData.agents.length === 0) {
      showNotice('No hay datos disponibles para exportar', 'error');
      return;
    }

    const headers = [
      'Asesor',
      'Email',
      'Rol',
      'Leads Asignados',
      'Conversaciones Atendidas',
      'Conversaciones Resueltas',
      'Tiempo Medio Primera Respuesta (min)',
      'Tiempo Formateado',
      'Tratos Ganados',
      'Tasa de Cierre (%)',
      'Calidad Auditoria (1-5)',
      'Total Auditadas',
    ];

    const rows = leaderboardData.agents.map((a) => [
      `"${a.name.replace(/"/g, '""')}"`,
      `"${a.email}"`,
      a.role,
      a.totalLeads,
      a.totalConversations,
      a.resolvedConversations,
      a.avgResponseMinutes !== null ? a.avgResponseMinutes : 'N/A',
      `"${a.avgResponseFormatted}"`,
      a.wonDeals,
      `${a.closingRate}%`,
      a.avgAuditScore !== null ? a.avgAuditScore : 'Sin calificar',
      a.auditedCount,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `reporte_asesores_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotice('Reporte CSV descargado con éxito');
  };

  // Asesores filtrados para selector
  const availableAgents = useMemo(() => {
    return leaderboardData.agents || [];
  }, [leaderboardData.agents]);

  // Lista de agentes filtrada si el usuario seleccionó uno
  const displayedAgents = useMemo(() => {
    if (!selectedAgentId) return leaderboardData.agents;
    return leaderboardData.agents.filter((a) => a.id === selectedAgentId);
  }, [leaderboardData.agents, selectedAgentId]);

  // Máximo valor para escalar gráfico de barras
  const maxActivityValue = useMemo(() => {
    const maxVal = Math.max(
      1,
      ...displayedAgents.map((a) => Math.max(a.totalLeads, a.totalConversations, a.wonDeals))
    );
    return maxVal;
  }, [displayedAgents]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B0F19] p-4 sm:p-6 lg:p-8 space-y-6 text-slate-800 dark:text-slate-100">
      {/* Notificación Toast */}
      {notification && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl text-sm font-semibold flex items-center gap-2.5 transition-all ${ notification.type === 'error' ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white' }`}
        >
          <span>{notification.type === 'error' ? '⚠️' : '✅'}</span>
          <span>{notification.message}</span>
        </div>
      )}

      {/* Header Principal Minimalista */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-lg">📈</span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Analíticas de Asesores y Auditoría
            </h1>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Supervisa el rendimiento comercial de tu equipo, tiempos de atención y calidad de servicio en tiempo real.
          </p>
        </div>

        {/* Botón de Exportar Reporte */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleExportCSV}
            className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-sm transition flex items-center gap-2"
          >
            <span>📥</span>
            <span>Exportar Reporte CSV</span>
          </button>
        </div>
      </div>

      {/* Barra Superior de Filtros */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        {/* Presets de Fecha */}
        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
          <button
            onClick={() => handlePresetChange('today')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${ dateRangePreset === 'today' ? 'bg-white text-slate-900 dark:text-white shadow-sm' : 'text-gray-600 hover:text-gray-900' }`}
          >
            Hoy
          </button>
          <button
            onClick={() => handlePresetChange('week')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${ dateRangePreset === 'week' ? 'bg-white text-slate-900 dark:text-white shadow-sm' : 'text-gray-600 hover:text-gray-900' }`}
          >
            Últimos 7 días
          </button>
          <button
            onClick={() => handlePresetChange('month')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${ dateRangePreset === 'month' ? 'bg-white text-slate-900 dark:text-white shadow-sm' : 'text-gray-600 hover:text-gray-900' }`}
          >
            Este mes
          </button>
          <button
            onClick={() => setDateRangePreset('custom')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${ dateRangePreset === 'custom' ? 'bg-white text-slate-900 dark:text-white shadow-sm' : 'text-gray-600 hover:text-gray-900' }`}
          >
            Personalizado
          </button>
        </div>

        {/* Entradas de Fechas Personalizadas (si está seleccionado) */}
        {dateRangePreset === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Desde:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
            <span className="text-slate-500 dark:text-slate-400">Hasta:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        )}

        {/* Filtro por Asesor */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">Asesor:</span>
          <select
            value={selectedAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            className="bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 font-medium focus:outline-none focus:border-sky-500"
          >
            <option value="">Todo el equipo ({availableAgents.length})</option>
            {availableAgents.map((ag) => (
              <option key={ag.id} value={ag.id}>
                {ag.name} ({ag.role})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Selector de Pestañas Principales */}
      <div className="flex border-b border-slate-200 dark:border-slate-700">
        <button
          onClick={() => setActiveTab('performance')}
          className={`pb-3 px-5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${ activeTab === 'performance' ? 'border-sky-600 text-sky-600' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-gray-800' }`}
        >
          <span>🏆</span>
          <span>Rendimiento del Equipo (Leaderboard)</span>
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`pb-3 px-5 text-sm font-bold border-b-2 transition-all flex items-center gap-2 ${ activeTab === 'audit' ? 'border-sky-600 text-sky-600' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-gray-800' }`}
        >
          <span>🔍</span>
          <span>Auditoría y Control de Calidad</span>
        </button>
      </div>

      {/* ========================================================= */}
      {/* PESTAÑA 1: RENDIMIENTO DEL EQUIPO (LEADERBOARD & KPIS)    */}
      {/* ========================================================= */}
      {activeTab === 'performance' && (
        <div className="space-y-6">
          {/* Tarjetas Resumen del Equipo (KPI Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* KPI 1: Tiempo Promedio de Respuesta */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Tiempo de 1ra Respuesta</span>
                <span className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 text-base">⚡</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white">
                {leaderboardData.summary?.teamAvgResponseFormatted || 'N/A'}
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-400 mt-1">Promedio global del equipo</div>
            </div>

            {/* KPI 2: Tasa de Cierre */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Tasa de Cierre</span>
                <span className="p-1.5 rounded-lg bg-sky-50 text-sky-600 text-base">🎯</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white">
                {leaderboardData.summary?.teamClosingRate ?? 0}%
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-400 mt-1">
                {leaderboardData.summary?.totalDealsWon || 0} tratos ganados
              </div>
            </div>

            {/* KPI 3: Conversaciones Resueltas */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Conversaciones Atendidas</span>
                <span className="p-1.5 rounded-lg bg-amber-50 text-amber-600 text-base">💬</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white">
                {leaderboardData.summary?.teamResolvedConversations || 0}
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-400 mt-1">
                Sobre {leaderboardData.summary?.totalLeadsAttended || 0} leads asignados
              </div>
            </div>

            {/* KPI 4: Calificación Promedio de Auditoría */}
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 dark:text-slate-400 text-xs font-bold uppercase tracking-wider">
                <span>Calidad Promedio</span>
                <span className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 text-base">⭐</span>
              </div>
              <div className="mt-3 text-2xl font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>{leaderboardData.summary?.teamAvgAuditScore ?? 'S/C'}</span>
                {leaderboardData.summary?.teamAvgAuditScore && (
                  <span className="text-amber-400 text-lg">★</span>
                )}
              </div>
              <div className="text-xs text-slate-400 dark:text-slate-400 mt-1">
                {leaderboardData.summary?.totalAuditedCount || 0} chats evaluados
              </div>
            </div>
          </div>

          {/* Gráfico Comparativo Limpio de Barras Horizontales */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>📊</span>
                  <span>Comparativa de Productividad por Asesor</span>
                </h2>
                <p className="text-xs text-slate-400 dark:text-slate-400 mt-0.5">
                  Relación directa entre Leads Asignados (azul) y Tratos Ganados / Cerrados (verde).
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-medium">
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-sky-500 inline-block" />
                  <span className="text-slate-600 dark:text-slate-300">Leads Asignados</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded bg-emerald-500 inline-block" />
                  <span className="text-slate-600 dark:text-slate-300">Tratos Cerrados</span>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-slate-400 dark:text-slate-400">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-sky-500 border-t-transparent mx-auto mb-2" />
                <span className="text-xs">Calculando métricas del equipo...</span>
              </div>
            ) : displayedAgents.length === 0 ? (
              <div className="py-8 text-center text-slate-400 dark:text-slate-400 text-xs">
                No hay asesores registrados en la organización.
              </div>
            ) : (
              <div className="space-y-4 pt-2">
                {displayedAgents.map((agent) => {
                  const leadsPct = Math.min(100, Math.round((agent.totalLeads / maxActivityValue) * 100));
                  const dealsPct = Math.min(100, Math.round((agent.wonDeals / maxActivityValue) * 100));

                  return (
                    <div key={agent.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold flex items-center justify-center">
                            {agent.name.charAt(0)}
                          </span>
                          <span>{agent.name}</span>
                        </span>
                        <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400 text-[11px]">
                          <span>
                            Leads: <strong className="text-sky-600">{agent.totalLeads}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Ganados: <strong className="text-emerald-600">{agent.wonDeals}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Cierre: <strong className="text-slate-800 dark:text-slate-100">{agent.closingRate}%</strong>
                          </span>
                        </div>
                      </div>

                      {/* Barras de comparación */}
                      <div className="space-y-1 bg-slate-50 dark:bg-slate-900/60 p-2 rounded-xl">
                        {/* Barra Leads */}
                        <div className="flex items-center gap-2">
                          <div className="w-full bg-slate-200/70 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-sky-500 transition-all duration-500"
                              style={{ width: `${leadsPct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-sky-700 w-8 text-right">
                            {agent.totalLeads}
                          </span>
                        </div>

                        {/* Barra Tratos Ganados */}
                        <div className="flex items-center gap-2">
                          <div className="w-full bg-slate-200/70 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                              style={{ width: `${dealsPct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-emerald-700 w-8 text-right">
                            {agent.wonDeals}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tabla Ejecutiva de Asesores */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Tabla de Rendimiento Comercial
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-400 mt-0.5">
                  Tiempos de respuesta certificados por webhook y calidad evaluada.
                </p>
              </div>
              <span className="text-xs text-slate-400 dark:text-slate-400 font-medium">
                {displayedAgents.length} {displayedAgents.length === 1 ? 'asesor' : 'asesores'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                <thead className="bg-slate-50 dark:bg-[#0F172A] text-slate-400 dark:text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="px-6 py-3.5">Asesor</th>
                    <th className="px-6 py-3.5 text-center">Leads Asignados</th>
                    <th className="px-6 py-3.5 text-center">Chats Atendidos</th>
                    <th className="px-6 py-3.5 text-center">1ra Respuesta</th>
                    <th className="px-6 py-3.5 text-center">Tratos Ganados</th>
                    <th className="px-6 py-3.5 text-center">Tasa Cierre</th>
                    <th className="px-6 py-3.5 text-center">Puntaje Calidad</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 font-medium">
                  {displayedAgents.map((ag) => (
                    <tr key={ag.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                      {/* Avatar y Nombre */}
                      <td className="px-6 py-4 flex items-center gap-3">
                        <div
                          className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs shadow-sm flex-shrink-0"
                          style={{ backgroundColor: primaryColor }}
                        >
                          {ag.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900 dark:text-white text-sm">{ag.name}</div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-400">{ag.email}</div>
                        </div>
                      </td>

                      {/* Leads Asignados */}
                      <td className="px-6 py-4 text-center font-bold text-slate-800 dark:text-slate-100">
                        {ag.totalLeads}
                      </td>

                      {/* Chats Atendidos */}
                      <td className="px-6 py-4 text-center text-slate-700 dark:text-slate-200">
                        {ag.totalConversations}
                      </td>

                      {/* Tiempo de 1ra Respuesta con Badge Dinámico */}
                      <td className="px-6 py-4 text-center">
                        {ag.avgResponseMinutes === null ? (
                          <span className="text-slate-400 dark:text-slate-400 text-[11px]">Sin registros</span>
                        ) : ag.responseBadgeColor === 'emerald' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <span>⚡</span> {ag.avgResponseFormatted}
                          </span>
                        ) : ag.responseBadgeColor === 'amber' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <span>⏱️</span> {ag.avgResponseFormatted}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                            <span>⚠️</span> {ag.avgResponseFormatted}
                          </span>
                        )}
                      </td>

                      {/* Tratos Ganados */}
                      <td className="px-6 py-4 text-center font-bold text-emerald-600">
                        {ag.wonDeals}
                      </td>

                      {/* Tasa de Cierre */}
                      <td className="px-6 py-4 text-center">
                        <span className="font-extrabold text-slate-900 dark:text-white">{ag.closingRate}%</span>
                      </td>

                      {/* Puntaje de Calidad */}
                      <td className="px-6 py-4 text-center">
                        {ag.avgAuditScore !== null ? (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 text-xs">
                            <span>★</span>
                            <span>{ag.avgAuditScore}</span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-400 font-normal">
                              ({ag.auditedCount})
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-400 text-xs">Sin calificar</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* PESTAÑA 2: AUDITORÍA Y CONTROL DE CALIDAD                 */}
      {/* ========================================================= */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          {/* Barra de Filtros Específica para Conversaciones */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            {/* Input de Búsqueda Rápida */}
            <div className="relative flex-1 min-w-[240px]">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 dark:text-slate-400 text-sm">
                🔍
              </span>
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Buscar por contacto, teléfono o asunto..."
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:border-sky-500"
              />
            </div>

            {/* Selector de Canal */}
            <select
              value={auditChannel}
              onChange={(e) => setAuditChannel(e.target.value)}
              className="bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500 font-medium"
            >
              <option value="">Todos los canales</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="INSTAGRAM">Instagram</option>
            </select>

            {/* Selector de Estado */}
            <select
              value={auditStatus}
              onChange={(e) => setAuditStatus(e.target.value)}
              className="bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500 font-medium"
            >
              <option value="">Todos los estados</option>
              <option value="OPEN">Abierta (OPEN)</option>
              <option value="RESOLVED">Resuelta (RESOLVED)</option>
              <option value="CLOSED">Cerrada (CLOSED)</option>
            </select>

            {/* Botón Refrescar */}
            <button
              onClick={() => loadAuditConversations(1)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
            >
              Filtrar
            </button>
          </div>

          {/* Tabla de Conversaciones Auditables */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Conversaciones para Control de Calidad
                </h3>
                <p className="text-xs text-slate-400 dark:text-slate-400 mt-0.5">
                  Haz clic en cualquier fila para auditar la conversación y calificar la atención.
                </p>
              </div>
              <span className="text-xs text-slate-400 dark:text-slate-400 font-medium">
                {auditPagination.total} conversaciones encontradas
              </span>
            </div>

            {auditLoading ? (
              <div className="py-12 text-center text-slate-400 dark:text-slate-400">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-sky-500 border-t-transparent mx-auto mb-2" />
                <span className="text-xs">Cargando conversaciones...</span>
              </div>
            ) : auditConversations.length === 0 ? (
              <div className="py-12 text-center text-slate-400 dark:text-slate-400">
                <span className="text-3xl block mb-2">💬</span>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No se encontraron conversaciones</p>
                <p className="text-xs text-slate-400 dark:text-slate-400 mt-0.5">
                  Prueba modificando los filtros de búsqueda o rango de fechas.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600 dark:text-slate-300">
                  <thead className="bg-slate-50 dark:bg-[#0F172A] text-slate-400 dark:text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="px-6 py-3.5">Contacto</th>
                      <th className="px-6 py-3.5">Canal</th>
                      <th className="px-6 py-3.5">Asesor Asignado</th>
                      <th className="px-6 py-3.5 text-center">1ra Respuesta</th>
                      <th className="px-6 py-3.5 text-center">Estado</th>
                      <th className="px-6 py-3.5 text-center">Calificación</th>
                      <th className="px-6 py-3.5 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 font-medium">
                    {auditConversations.map((conv) => (
                      <tr
                        key={conv.id}
                        onClick={() => handleOpenDrawer(conv.id)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition"
                      >
                        {/* Contacto */}
                        <td className="px-6 py-4">
                          <div className="font-bold text-slate-900 dark:text-white text-sm">
                            {conv.contact?.firstName} {conv.contact?.lastName || ''}
                          </div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-400 font-mono mt-0.5">
                            {conv.contact?.phone || conv.contact?.email || 'Sin teléfono'}
                          </div>
                        </td>

                        {/* Canal */}
                        <td className="px-6 py-4">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                            <span>{conv.channel === 'WHATSAPP' ? '🟢' : '🟣'}</span>
                            <span>{conv.channel}</span>
                          </span>
                        </td>

                        {/* Asesor Asignado */}
                        <td className="px-6 py-4">
                          {conv.advisor ? (
                            <span className="font-bold text-slate-800 dark:text-slate-100">{conv.advisor.name}</span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-400 italic">Sin asignar</span>
                          )}
                        </td>

                        {/* Tiempo de 1ra Respuesta */}
                        <td className="px-6 py-4 text-center">
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {conv.responseFormatted || 'N/A'}
                          </span>
                        </td>

                        {/* Estado */}
                        <td className="px-6 py-4 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ conv.status === 'RESOLVED' || conv.status === 'CLOSED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-sky-50 text-sky-700 border border-sky-200' }`}
                          >
                            {conv.status}
                          </span>
                        </td>

                        {/* Calificación de Calidad */}
                        <td className="px-6 py-4 text-center">
                          {conv.auditScore ? (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-500 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 text-xs">
                              <span>★</span>
                              <span>{conv.auditScore} / 5</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-400 text-xs italic">Pendiente</span>
                          )}
                        </td>

                        {/* Botón Auditar */}
                        <td className="px-6 py-4 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenDrawer(conv.id);
                            }}
                            className="px-3 py-1.5 rounded-xl text-xs font-bold text-white shadow-sm transition hover:scale-105"
                            style={{ backgroundColor: primaryColor }}
                          >
                            Auditar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Paginación */}
            {auditPagination.totalPages > 1 && (
              <div className="px-6 py-3 bg-slate-50 dark:bg-[#0F172A] border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  Página {auditPagination.page} de {auditPagination.totalPages}
                </span>
                <div className="flex gap-1.5">
                  <button
                    disabled={auditPagination.page <= 1}
                    onClick={() => loadAuditConversations(auditPagination.page - 1)}
                    className="px-3 py-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
                  >
                    Anterior
                  </button>
                  <button
                    disabled={auditPagination.page >= auditPagination.totalPages}
                    onClick={() => loadAuditConversations(auditPagination.page + 1)}
                    className="px-3 py-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* PANEL LATERAL DESLIZANTE (DRAWER DE AUDITORÍA)            */}
      {/* ========================================================= */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 backdrop-blur-sm flex justify-end animate-fade-in">
          <div className="w-full max-w-xl bg-white dark:bg-[#111827] h-full shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-700 transform transition-transform">
            {/* Header del Drawer */}
            <div className="p-5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/50">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>📑</span>
                  <span>
                    Auditoría de Chat:{' '}
                    {transcriptData?.contact?.firstName} {transcriptData?.contact?.lastName || ''}
                  </span>
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
                  <span>Asesor: <strong>{transcriptData?.advisor?.name || 'Sin asignar'}</strong></span>
                  <span>•</span>
                  <span>1ra Resp: <strong>{transcriptData?.responseFormatted || 'N/A'}</strong></span>
                </div>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="p-1 rounded-lg text-slate-400 dark:text-slate-400 hover:text-gray-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-lg"
              >
                ✕
              </button>
            </div>

            {/* Contenido Principal con Scroll: Transcripción + Formulario */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {transcriptLoading ? (
                <div className="py-20 text-center text-slate-400 dark:text-slate-400">
                  <div className="animate-spin rounded-full h-8 w-8 border-2 border-sky-500 border-t-transparent mx-auto mb-2" />
                  <span className="text-xs">Cargando transcripción y mensajes...</span>
                </div>
              ) : (
                <>
                  {/* Área de Transcripción de Mensajes */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                      Transcripción Completa del Chat ({transcriptData?.messages?.length || 0} mensajes)
                    </h4>

                    <div className="bg-[#F8FAFC] dark:bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 max-h-80 overflow-y-auto">
                      {transcriptData?.messages?.length === 0 ? (
                        <div className="text-center text-xs text-slate-400 dark:text-slate-400 py-6">
                          No hay mensajes registrados en esta conversación.
                        </div>
                      ) : (
                        transcriptData?.messages?.map((msg) => {
                          const isAgent = msg.direction === 'OUTBOUND';
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isAgent ? 'items-end' : 'items-start'}`}
                            >
                              <div className="text-[10px] text-slate-400 dark:text-slate-400 mb-0.5 px-1 font-medium">
                                {isAgent
                                  ? msg.sender?.name || 'Asesor'
                                  : `${transcriptData.contact?.firstName} (Cliente)`}
                              </div>
                              <div
                                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-sm ${ isAgent ? 'bg-sky-600 text-white rounded-tr-none' : 'bg-white text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-tl-none' }`}
                              >
                                <div>{msg.content}</div>
                                <div
                                  className={`text-[9px] mt-1 text-right ${ isAgent ? 'text-sky-100' : 'text-gray-400' }`}
                                >
                                  {new Date(msg.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Línea de Tiempo de Auditoría (AuditLogs) */}
                  {transcriptData?.auditLogs?.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
                        Historial de Acciones y Cambios (Audit Trail)
                      </h4>
                      <div className="border border-slate-200/80 dark:border-slate-800 rounded-xl bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-2 text-xs">
                        {transcriptData.auditLogs.map((log) => (
                          <div key={log.id} className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                            <span className="text-sky-600 font-bold">•</span>
                            <div>
                              <span className="font-bold text-slate-800 dark:text-slate-100">{log.action}: </span>
                              <span>{log.user?.name || 'Sistema'} </span>
                              <span className="text-slate-400 dark:text-slate-400">
                                ({new Date(log.createdAt).toLocaleDateString('es-ES', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })})
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Formulario de Calificación y Retroalimentación */}
                  <form
                    onSubmit={handleSaveAudit}
                    className="border-t border-slate-200/80 dark:border-slate-800 pt-4 space-y-4 bg-white dark:bg-[#111827]"
                  >
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>⭐</span>
                      <span>Evaluación de Calidad del Asesor</span>
                    </h4>

                    {/* Selector de Estrellas (1 al 5) */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Puntaje de Atención (1 a 5 Estrellas)
                      </label>
                      <div className="flex items-center gap-2">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setAuditScoreInput(star)}
                            className="text-2xl transition transform hover:scale-125 focus:outline-none"
                          >
                            <span
                              className={
                                star <= auditScoreInput ? 'text-amber-400' : 'text-gray-200'
                              }
                            >
                              ★
                            </span>
                          </button>
                        ))}
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 ml-2">
                          {auditScoreInput} de 5
                        </span>
                      </div>
                    </div>

                    {/* Observaciones de Calidad */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                        Notas y Retroalimentación para el Asesor
                      </label>
                      <textarea
                        rows={3}
                        value={auditNotesInput}
                        onChange={(e) => setAuditNotesInput(e.target.value)}
                        placeholder="Escribe comentarios sobre la empatía, claridad, rapidez o apego al protocolo..."
                        className="w-full bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs text-slate-800 dark:text-slate-100 placeholder-gray-400 focus:outline-none focus:border-sky-500 font-sans"
                      />
                    </div>

                    {/* Botón Guardar */}
                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setDrawerOpen(false)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        Cerrar
                      </button>
                      <button
                        type="submit"
                        disabled={submittingAudit}
                        className="px-5 py-2 rounded-xl text-xs font-bold text-white shadow-md transition hover:scale-105 disabled:opacity-50"
                        style={{ backgroundColor: primaryColor }}
                      >
                        {submittingAudit ? 'Guardando...' : 'Guardar Calificación'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Analytics;
