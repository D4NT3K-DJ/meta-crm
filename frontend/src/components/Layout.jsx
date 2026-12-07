import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { useTheme } from '../context/ThemeContext';
import { NavLink, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { AICompanion } from './AICompanion';
import { InstallPWABanner } from './InstallPWABanner';
import { OnboardingWizard } from './OnboardingWizard';
import { api } from '../lib/api';

export function Layout({ children }) {
  const { user, logout, isAuthenticated } = useAuth();
  const { organization } = useOrganization();
  const { isDark, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [taskAlerts, setTaskAlerts] = useState({ count: 0, overdueCount: 0, upcomingCount: 0, tasks: [] });
  const [alertsOpen, setAlertsOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Colapsar automáticamente la barra lateral en móviles al navegar entre rutas
  useEffect(() => {
    setSidebarOpen(false);
    setAlertsOpen(false);
  }, [location.pathname]);

  const fetchTaskAlerts = async () => {
    if (!isAuthenticated) return;
    try {
      const data = await api.getUpcomingTaskAlerts();
      if (data) setTaskAlerts(data);
    } catch {
      // Silenciar errores de red en polling de alertas
    }
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchTaskAlerts();
    const timer = setInterval(fetchTaskAlerts, 60000);
    return () => clearInterval(timer);
  }, [isAuthenticated, location.pathname]);

  const handleQuickCompleteAlert = async (taskId) => {
    try {
      await api.completeTask(taskId, 'Completada desde recordatorios');
      await fetchTaskAlerts();
    } catch {
      // Ignorar si falla
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: '📊' },
    { path: '/contacts', label: 'Contactos', icon: '👥' },
    { path: '/conversations', label: 'Conversaciones', icon: '💬' },
    { path: '/campaigns', label: 'Campañas Masivas', icon: '📣' },
    { path: '/forms', label: 'Formularios Web', icon: '📝' },
    { path: '/quotes', label: 'Cotizaciones PDF', icon: '📄' },
    { path: '/tasks', label: 'Agenda y Tareas', icon: '📅' },
    { path: '/pipeline', label: 'Pipeline', icon: '📈' },
    { path: '/activities', label: 'Actividades', icon: '📅' },
    { path: '/tags', label: 'Etiquetas', icon: '🏷️' },
    { path: '/analytics', label: 'Analíticas y Auditoría', icon: '📉' },
    { path: '/billing', label: 'Facturación / Planes', icon: '💳' },
    { path: '/settings', label: 'Configuración', icon: '⚙️' },
  ];

  if (!isAuthenticated) {
    return children || <Outlet />;
  }

  const brandTitle = organization?.brandName || organization?.name || 'Meta CRM Pro';
  const isChatDetail = /^\/conversations\/.+/.test(location.pathname);
  const currentNav =
    navItems.find((n) => n.path === location.pathname) ||
    (isChatDetail ? { label: 'Chat en vivo' } : null);

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFC] text-slate-900 dark:bg-[#0B0F19] dark:text-slate-100 flex transition-colors duration-200">
      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-[#0F172A] border-r border-slate-200/80 dark:border-slate-800 transform transition-all duration-300 lg:translate-x-0 pt-safe pb-safe shadow-sm lg:shadow-none ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Dynamic White-Label Brand Logo Header */}
          <div className="flex items-center justify-between h-16 px-5 border-b border-slate-200/80 dark:border-slate-800/80">
            <div className="flex items-center gap-2.5 min-w-0">
              {organization?.logoUrl ? (
                <img
                  src={organization.logoUrl}
                  alt={brandTitle}
                  className="h-8 max-w-[155px] object-contain"
                  onError={(e) => {
                    e.target.style.display = 'none';
                  }}
                />
              ) : (
                <>
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-black text-sm shadow-sm shrink-0"
                    style={{ backgroundColor: 'var(--brand-primary)' }}
                  >
                    {brandTitle.charAt(0).toUpperCase()}
                  </div>
                  <h1 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate max-w-[140px]">
                    {brandTitle}
                  </h1>
                </>
              )}
            </div>

            <button
              type="button"
              aria-label="Cerrar menú"
              className="lg:hidden text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white p-2 -mr-1 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg"
              onClick={() => setSidebarOpen(false)}
            >
              ✕
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto custom-scrollbar overscroll-contain">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                style={({ isActive }) =>
                  isActive ? { backgroundColor: 'var(--brand-primary)' } : undefined
                }
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all duration-150 min-h-[42px] ${
                    isActive
                      ? 'text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`
                }
                onClick={() => setSidebarOpen(false)}
              >
                <span className="text-base">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Banner Inteligente de Instalación PWA */}
          <InstallPWABanner variant="sidebar" />

          {/* Theme Switcher in Sidebar + User profile card & logout */}
          <div className="p-3 border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/80 dark:bg-[#0B0F19]/60 space-y-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-full px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-between"
            >
              <span className="flex items-center gap-2">
                <span>{isDark ? '🌙' : '☀️'}</span>
                <span>{isDark ? 'Modo Oscuro' : 'Modo Claro'}</span>
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                Cambiar
              </span>
            </button>

            <div className="flex items-center gap-3 px-2.5 py-1.5">
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm"
                style={{ backgroundColor: 'var(--brand-secondary)' }}
              >
                {user?.name?.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {user?.name || 'Usuario'}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 capitalize">
                  {user?.role?.toLowerCase()}
                </p>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="w-full px-3 py-2 text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-xl transition-all flex items-center justify-center gap-2 border border-transparent hover:border-rose-200 dark:hover:border-rose-900/40 min-h-[38px]"
            >
              <span>🚪</span>
              Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      {/* Overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main content */}
      <main className="flex-1 lg:ml-64 min-h-[100dvh] flex flex-col min-w-0">
        {/* Top Navbar with iOS Safe Area Top */}
        <header className="no-print sticky top-0 z-30 bg-white/90 dark:bg-[#0F172A]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 pt-safe transition-colors duration-200">
          <div className="flex items-center justify-between h-14 sm:h-16 px-3 sm:px-4 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                aria-label="Abrir menú"
                className="lg:hidden text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white p-2 -ml-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl active:bg-slate-100 dark:active:bg-slate-800"
                onClick={() => setSidebarOpen(true)}
              >
                ☰
              </button>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                {currentNav?.label || 'CRM'}
              </h2>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <InstallPWABanner variant="header" />

              {/* Campana de Recordatorios de Tareas en Tiempo Real */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAlertsOpen((o) => !o)}
                  aria-label="Recordatorios de tareas"
                  title="Recordatorios de tareas"
                  className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 transition-colors min-w-[38px] min-h-[38px] flex items-center justify-center text-sm"
                >
                  <span>🔔</span>
                  {taskAlerts.count > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow">
                      {taskAlerts.count > 99 ? '99+' : taskAlerts.count}
                    </span>
                  )}
                </button>

                {alertsOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl z-50 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200/80 dark:border-slate-800">
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          Recordatorios y Tareas
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {taskAlerts.overdueCount} vencidas • {taskAlerts.upcomingCount} próximas
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAlertsOpen(false);
                          navigate('/tasks');
                        }}
                        className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                      >
                        Ver agenda →
                      </button>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {taskAlerts.tasks && taskAlerts.tasks.length > 0 ? (
                        taskAlerts.tasks.map((t) => {
                          const isOverdue = new Date(t.dueDate) < new Date();
                          return (
                            <div key={t.id} className="p-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    {isOverdue && (
                                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                        Vencida
                                      </span>
                                    )}
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {new Date(t.dueDate).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                                    {t.title}
                                  </p>
                                  {t.contact && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                      📇 {t.contact.name || t.contact.phone}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  {t.conversationId && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAlertsOpen(false);
                                        navigate(`/conversations/${t.conversationId}`);
                                      }}
                                      className="px-2 py-1 text-[11px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                                      title="Abrir chat"
                                    >
                                      💬
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleQuickCompleteAlert(t.id)}
                                    className="px-2 py-1 text-[11px] rounded-lg bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/30 font-semibold"
                                    title="Completar tarea"
                                  >
                                    ✓
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          No tienes tareas vencidas ni próximas 🎉
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Interruptor elegante Dark/Light en cabecera */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700/70 transition-colors min-w-[38px] min-h-[38px] flex items-center justify-center text-sm"
              >
                {isDark ? '☀️' : '🌙'}
              </button>

              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 hidden sm:inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800/90 px-3 py-1.5 rounded-lg border border-slate-200/80 dark:border-slate-700/60">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: 'var(--brand-primary)' }}
                />
                {brandTitle}
              </span>
            </div>
          </div>
        </header>

        {/* Page content */}
        <div
          className={`flex-1 ${
            isChatDetail
              ? 'p-0 sm:p-4 lg:p-6 pb-safe'
              : 'p-3 sm:p-4 lg:p-8 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-8'
          }`}
        >
          {children || <Outlet />}
        </div>
      </main>

      {/* Copiloto de Soporte con IA (en chats móviles se oculta para no cubrir el botón Enviar) */}
      <div className={`no-print ${isChatDetail ? 'hidden md:block' : ''}`}>
        <AICompanion />
      </div>

      {/* Asistente de Bienvenida (3 pasos) */}
      <OnboardingWizard />
    </div>
  );
}
