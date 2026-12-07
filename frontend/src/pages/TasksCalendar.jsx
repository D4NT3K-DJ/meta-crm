import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const TASK_TYPES = {
  CALL: { label: 'Llamada', icon: '📞', pill: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300 border-blue-200 dark:border-blue-500/30' },
  MEETING: { label: 'Reunión', icon: '🤝', pill: 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300 border-purple-200 dark:border-purple-500/30' },
  FOLLOW_UP: { label: 'Seguimiento', icon: '🔄', pill: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border-amber-200 dark:border-amber-500/30' },
  WHATSAPP: { label: 'WhatsApp', icon: '💬', pill: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' },
  EMAIL: { label: 'Correo', icon: '✉️', pill: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30' },
};

const PRIORITY_BADGES = {
  LOW: { label: 'Baja', cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
  MEDIUM: { label: 'Media', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' },
  HIGH: { label: 'Alta', cls: 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300' },
  URGENT: { label: 'Urgente', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300 font-semibold' },
};

function toLocalInputValue(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatGCalDate(date) {
  return new Date(date).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function buildGoogleCalendarUrl(task) {
  const start = new Date(task.dueDate);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  const detailsParts = [];
  if (task.description) detailsParts.push(task.description);
  if (task.contact?.name) detailsParts.push(`Cliente: ${task.contact.name} (${task.contact.phone || task.contact.email || ''})`);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${TASK_TYPES[task.type]?.icon || '📅'} ${task.title}`,
    dates: `${formatGCalDate(start)}/${formatGCalDate(end)}`,
    details: detailsParts.join('\n'),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function downloadIcsFile(task) {
  const start = new Date(task.dueDate);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  const escapeIcs = (str) => String(str || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MetaCRM//TasksAgenda//ES',
    'BEGIN:VEVENT',
    `UID:${task.id}@metacrm.local`,
    `DTSTAMP:${formatGCalDate(new Date())}`,
    `DTSTART:${formatGCalDate(start)}`,
    `DTEND:${formatGCalDate(end)}`,
    `SUMMARY:${escapeIcs(task.title)}`,
    `DESCRIPTION:${escapeIcs([task.description, task.contact?.name ? `Contacto: ${task.contact.name}` : ''].filter(Boolean).join(' - '))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tarea-${task.id.slice(0, 8)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function TasksCalendar() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [tasks, setTasks] = useState([]);
  const [summary, setSummary] = useState({ todayCount: 0, overdueCount: 0, weekCount: 0, completedMonthCount: 0 });
  const [advisors, setAdvisors] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'calendar'
  const [filters, setFilters] = useState({
    status: 'ALL',
    type: 'ALL',
    priority: 'ALL',
    assignedToId: 'ALL',
    search: '',
  });

  // Calendar state
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Create / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    type: 'CALL',
    priority: 'MEDIUM',
    dueDate: toLocalInputValue(new Date(Date.now() + 60 * 60 * 1000)),
    reminderAt: '',
    assignedToId: '',
    contactId: '',
  });

  // Complete Modal
  const [completingTask, setCompletingTask] = useState(null);
  const [outcomeNotes, setOutcomeNotes] = useState('');

  const loadTasks = async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (filters.status !== 'ALL') params.status = filters.status;
      if (filters.type !== 'ALL') params.type = filters.type;
      if (filters.priority !== 'ALL') params.priority = filters.priority;
      if (filters.assignedToId !== 'ALL') params.assignedToId = filters.assignedToId;
      if (filters.search.trim()) params.search = filters.search.trim();

      const res = await api.getTasks(params);
      setTasks(res.data || []);
      setSummary(res.summary || { todayCount: 0, overdueCount: 0, weekCount: 0, completedMonthCount: 0 });
      setAdvisors(res.advisors || []);
    } catch (err) {
      setError(err.message || 'Error al cargar la agenda de tareas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, [filters.status, filters.type, filters.priority, filters.assignedToId]);

  useEffect(() => {
    if (typeof api.getContacts === 'function') {
      api.getContacts({ limit: 100 })
        .then((res) => setContacts(res.data || res.contacts || []))
        .catch(() => {});
    }
  }, []);

  const openCreateModal = (prefillDate = null) => {
    setEditingTask(null);
    const targetDate = prefillDate
      ? new Date(prefillDate.getFullYear(), prefillDate.getMonth(), prefillDate.getDate(), 9, 0)
      : new Date(Date.now() + 60 * 60 * 1000);
    setForm({
      title: '',
      description: '',
      type: 'CALL',
      priority: 'MEDIUM',
      dueDate: toLocalInputValue(targetDate),
      reminderAt: '',
      assignedToId: user?.id || advisors[0]?.id || '',
      contactId: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (task) => {
    setEditingTask(task);
    setForm({
      title: task.title || '',
      description: task.description || '',
      type: task.type || 'CALL',
      priority: task.priority || 'MEDIUM',
      dueDate: toLocalInputValue(task.dueDate),
      reminderAt: task.reminderAt ? toLocalInputValue(task.reminderAt) : '',
      assignedToId: task.assignedToId || '',
      contactId: task.contactId || '',
    });
    setModalOpen(true);
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.dueDate) return;
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        type: form.type,
        priority: form.priority,
        dueDate: new Date(form.dueDate).toISOString(),
        reminderAt: form.reminderAt ? new Date(form.reminderAt).toISOString() : null,
        assignedToId: form.assignedToId || undefined,
        contactId: form.contactId || null,
      };
      if (editingTask) {
        await api.updateTask(editingTask.id, payload);
      } else {
        await api.createTask(payload);
      }
      setModalOpen(false);
      await loadTasks();
    } catch (err) {
      setError(err.message || 'No se pudo guardar la tarea');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmComplete = async (e) => {
    e.preventDefault();
    if (!completingTask) return;
    setSaving(true);
    try {
      await api.completeTask(completingTask.id, outcomeNotes.trim() || null);
      setCompletingTask(null);
      setOutcomeNotes('');
      await loadTasks();
    } catch (err) {
      setError(err.message || 'No se pudo completar la tarea');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTask = async (taskId) => {
    if (!window.confirm('¿Eliminar esta tarea de la agenda?')) return;
    try {
      await api.deleteTask(taskId);
      await loadTasks();
    } catch (err) {
      setError(err.message || 'No se pudo eliminar la tarea');
    }
  };

  // Grouping for Executive List
  const groupedTasks = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const groups = { overdue: [], today: [], upcoming: [], completed: [] };
    for (const t of tasks) {
      if (t.status === 'COMPLETED' || t.status === 'CANCELLED') {
        groups.completed.push(t);
        continue;
      }
      const due = new Date(t.dueDate);
      if (due < startOfToday) {
        groups.overdue.push(t);
      } else if (due <= endOfToday) {
        groups.today.push(t);
      } else {
        groups.upcoming.push(t);
      }
    }
    return groups;
  }, [tasks]);

  // Monthly Calendar Grid computation (Monday-first)
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const cells = [];

    for (let i = 0; i < startOffset; i++) {
      const d = new Date(year, month, 1 - (startOffset - i));
      cells.push({ date: d, inMonth: false });
    }
    for (let d = 1; d <= lastDay.getDate(); d++) {
      cells.push({ date: new Date(year, month, d), inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const nextIdx = cells.length - startOffset - lastDay.getDate() + 1;
      cells.push({ date: new Date(year, month + 1, nextIdx), inMonth: false });
    }
    return cells;
  }, [currentMonth]);

  const tasksByDateKey = useMemo(() => {
    const map = {};
    for (const t of tasks) {
      const d = new Date(t.dueDate);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!map[key]) map[key] = [];
      map[key].push(t);
    }
    return map;
  }, [tasks]);

  const renderTaskCard = (task, isOverdue = false) => {
    const typeInfo = TASK_TYPES[task.type] || TASK_TYPES.FOLLOW_UP;
    const prioInfo = PRIORITY_BADGES[task.priority] || PRIORITY_BADGES.MEDIUM;
    const isDone = task.status === 'COMPLETED' || task.status === 'CANCELLED';

    return (
      <div
        key={task.id}
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border transition-colors ${
          isOverdue
            ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30'
            : 'bg-white dark:bg-[#111827] border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            disabled={isDone}
            onClick={() => { setCompletingTask(task); setOutcomeNotes(''); }}
            title={isDone ? 'Completada' : 'Marcar como completada'}
            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
              isDone
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'border-slate-300 dark:border-slate-600 hover:border-[var(--brand-primary)]'
            }`}
          >
            {isDone && <span className="text-xs">✓</span>}
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border ${typeInfo.pill}`}>
                <span>{typeInfo.icon}</span>
                <span>{typeInfo.label}</span>
              </span>
              <span className={`px-2 py-0.5 rounded-full text-xs ${prioInfo.cls}`}>
                {prioInfo.label}
              </span>
              {isOverdue && (
                <span className="px-2 py-0.5 rounded-full text-xs bg-rose-600 text-white font-semibold">
                  Vencida
                </span>
              )}
              <span className="text-xs text-slate-500 dark:text-slate-400">
                🕒 {new Date(task.dueDate).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            </div>

            <h4 className={`mt-1.5 text-sm font-semibold ${isDone ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100'}`}>
              {task.title}
            </h4>

            {task.description && (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                {task.description}
              </p>
            )}

            {task.outcomeNotes && (
              <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-1 rounded">
                Resultado: {task.outcomeNotes}
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              {task.assignedTo && (
                <span>👤 {task.assignedTo.name || task.assignedTo.email}</span>
              )}
              {task.contact && (
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  📇 {task.contact.name || task.contact.phone}
                </span>
              )}
              {task.conversationId && (
                <button
                  type="button"
                  onClick={() => navigate(`/conversations/${task.conversationId}`)}
                  className="text-[var(--brand-primary)] hover:underline font-medium"
                >
                  💬 Abrir chat
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <a
            href={buildGoogleCalendarUrl(task)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            title="Agregar a Google Calendar"
          >
            🗓️ Google
          </a>
          <button
            type="button"
            onClick={() => downloadIcsFile(task)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            title="Descargar archivo .ics"
          >
            📥 .ics
          </button>
          <button
            type="button"
            onClick={() => openEditModal(task)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            ✏️
          </button>
          <button
            type="button"
            onClick={() => handleDeleteTask(task.id)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
          >
            🗑️
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            📅 Agenda y Tareas Comerciales
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Programa llamadas, reuniones y seguimientos vinculados a tus clientes y tratos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateModal()}
          style={{ backgroundColor: 'var(--brand-primary)' }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white shadow-sm hover:opacity-90 transition-opacity"
        >
          <span>+ Nueva Tarea / Cita</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tareas para Hoy</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{summary.todayCount}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-rose-200/80 dark:border-rose-500/30 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">Vencidas</p>
            {summary.overdueCount > 0 && (
              <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-rose-600 text-white">
                Atención
              </span>
            )}
          </div>
          <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">{summary.overdueCount}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Próximas esta Semana</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{summary.weekCount}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Completadas este Mes</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{summary.completedMonthCount}</p>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Estado: Todos</option>
            <option value="PENDING">Pendientes</option>
            <option value="IN_PROGRESS">En progreso</option>
            <option value="OVERDUE">Vencidas</option>
            <option value="COMPLETED">Completadas</option>
          </select>

          <select
            value={filters.type}
            onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Tipo: Todos</option>
            {Object.entries(TASK_TYPES).map(([k, v]) => (
              <option key={k} value={k}>{v.icon} {v.label}</option>
            ))}
          </select>

          <select
            value={filters.priority}
            onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value }))}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Prioridad: Todas</option>
            {Object.entries(PRIORITY_BADGES).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>

          {advisors.length > 0 && (
            <select
              value={filters.assignedToId}
              onChange={(e) => setFilters((f) => ({ ...f, assignedToId: e.target.value }))}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Asesor: Todos</option>
              {advisors.map((a) => (
                <option key={a.id} value={a.id}>{a.name || a.email}</option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1">
            <input
              type="text"
              placeholder="Buscar tarea o cliente..."
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              onKeyDown={(e) => e.key === 'Enter' && loadTasks()}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 w-44"
            />
            <button
              type="button"
              onClick={loadTasks}
              className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              🔍
            </button>
          </div>
        </div>

        <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 self-start">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              viewMode === 'list'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            📋 Lista Ejecutiva
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              viewMode === 'calendar'
                ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            📅 Calendario
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
          Cargando agenda comercial...
        </div>
      ) : viewMode === 'list' ? (
        <div className="space-y-6">
          {[
            { key: 'overdue', title: '🚨 Vencidas', list: groupedTasks.overdue, overdue: true },
            { key: 'today', title: '☀️ Hoy', list: groupedTasks.today, overdue: false },
            { key: 'upcoming', title: '🗓️ Próximos días', list: groupedTasks.upcoming, overdue: false },
            { key: 'completed', title: '✅ Completadas / Cerradas', list: groupedTasks.completed, overdue: false },
          ].map((sec) =>
            sec.list.length > 0 ? (
              <div key={sec.key} className="space-y-2.5">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                  <span>{sec.title}</span>
                  <span className="px-2 py-0.5 text-xs rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    {sec.list.length}
                  </span>
                </h2>
                <div className="space-y-2.5">
                  {sec.list.map((t) => renderTaskCard(t, sec.overdue))}
                </div>
              </div>
            ) : null
          )}

          {tasks.length === 0 && (
            <div className="py-14 text-center rounded-2xl bg-white dark:bg-[#111827] border border-dashed border-slate-300 dark:border-slate-700">
              <p className="text-base font-medium text-slate-700 dark:text-slate-300">No hay tareas programadas</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Crea una llamada, reunión o seguimiento para mantener tu pipeline al día.
              </p>
            </div>
          )}
        </div>
      ) : (
        /* Calendar View */
        <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white capitalize">
              {currentMonth.toLocaleDateString('es-VE', { month: 'long', year: 'numeric' })}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                ← Anterior
              </button>
              <button
                type="button"
                onClick={() => {
                  const n = new Date();
                  setCurrentMonth(new Date(n.getFullYear(), n.getMonth(), 1));
                }}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => setCurrentMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Siguiente →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500 dark:text-slate-400 pb-2">
            {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map(({ date, inMonth }, idx) => {
              const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
              const dayTasks = tasksByDateKey[key] || [];
              const now = new Date();
              const isToday =
                date.getDate() === now.getDate() &&
                date.getMonth() === now.getMonth() &&
                date.getFullYear() === now.getFullYear();

              return (
                <div
                  key={idx}
                  onClick={() => openCreateModal(date)}
                  className={`min-h-[96px] p-1.5 rounded-xl border cursor-pointer transition-colors ${
                    inMonth
                      ? 'bg-slate-50/50 dark:bg-slate-900/40 border-slate-200/70 dark:border-slate-800 hover:border-[var(--brand-primary)]'
                      : 'bg-slate-100/40 dark:bg-slate-900/10 border-slate-100 dark:border-slate-800/40 opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-xs font-semibold w-6 h-6 flex items-center justify-center rounded-full ${
                        isToday
                          ? 'text-white'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                      style={isToday ? { backgroundColor: 'var(--brand-primary)' } : undefined}
                    >
                      {date.getDate()}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {dayTasks.slice(0, 3).map((t) => {
                      const typeInfo = TASK_TYPES[t.type] || TASK_TYPES.FOLLOW_UP;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(t);
                          }}
                          className={`w-full text-left px-1.5 py-0.5 rounded text-[11px] truncate border ${typeInfo.pill} ${
                            t.status === 'COMPLETED' ? 'line-through opacity-60' : ''
                          }`}
                          title={t.title}
                        >
                          {typeInfo.icon} {t.title}
                        </button>
                      );
                    })}
                    {dayTasks.length > 3 && (
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 pl-1">
                        +{dayTasks.length - 3} más
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl p-6">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-4">
              {editingTask ? '✏️ Editar Tarea / Cita' : '📅 Nueva Tarea / Cita'}
            </h3>
            <form onSubmit={handleSaveTask} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Título *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ej. Llamar para confirmar pago Cashea"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Tipo
                  </label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {Object.entries(TASK_TYPES).map(([k, v]) => (
                      <option key={k} value={k}>{v.icon} {v.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {Object.entries(PRIORITY_BADGES).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Fecha y Hora *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Recordatorio (opcional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.reminderAt}
                    onChange={(e) => setForm({ ...form, reminderAt: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Asignar a Asesor
                  </label>
                  <select
                    value={form.assignedToId}
                    onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {advisors.map((a) => (
                      <option key={a.id} value={a.id}>{a.name || a.email}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Cliente Vinculado
                  </label>
                  <select
                    value={form.contactId}
                    onChange={(e) => setForm({ ...form, contactId: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">-- Ninguno --</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>{c.name || c.phone || c.email}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Notas / Descripción
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Detalles del seguimiento..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                  className="px-4 py-2 text-sm font-semibold rounded-xl text-white hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : 'Guardar Tarea'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Complete Task Modal */}
      {completingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl p-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-2">
              ✅ Completar Tarea
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {completingTask.title}
            </p>
            <form onSubmit={handleConfirmComplete} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Resultado / Notas de cierre (opcional)
                </label>
                <textarea
                  rows={3}
                  value={outcomeNotes}
                  onChange={(e) => setOutcomeNotes(e.target.value)}
                  placeholder="Ej. Cliente confirmó depósito para mañana..."
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompletingTask(null)}
                  className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-semibold rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? 'Guardando...' : 'Confirmar Cierre'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
