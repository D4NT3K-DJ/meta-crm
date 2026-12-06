import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { NavLink, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { AICompanion } from './AICompanion';
import { InstallPWABanner } from './InstallPWABanner';

export function Layout({ children }) {
  const { user, logout, isAuthenticated } = useAuth();
  const { organization } = useOrganization();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  // Colapsar automáticamente la barra lateral en móviles al navegar entre rutas
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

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
    { path: '/pipeline', label: 'Pipeline', icon: '📈' },
    { path: '/activities', label: 'Actividades', icon: '📅' },
    { path: '/tags', label: 'Etiquetas', icon: '🏷️' },
    { path: '/analytics', label: 'Analíticas y Auditoría', icon: '📈' },
    { path: '/billing', label: 'Facturación / Planes', icon: '💳' },
    { path: '/settings', label: 'Configuración', icon: '⚙️' },
  ];

  if (!isAuthenticated) {
    return children || <Outlet />;
  }

  const isChatDetail = /^\/conversations\/.+/.test(location.pathname);
  const currentNav =
    navItems.find((n) => n.path === location.pathname) ||
    (isChatDetail ? { label: 'Chat en vivo' } : null);

  return (
    <div className="min-h-[100dvh] bg-slate-900 flex text-slate-100">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-950 border-r border-slate-800/80 transform transition-transform duration-300 lg:translate-x-0 pt-safe pb-safe ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Dynamic White-Label Brand Logo Header */}
          <div className="flex items-center justify-between h-16 px-5 border-b border-slate-800/80">
            {organization?.logoUrl ? (
              <img
                src={organization.logoUrl}
                alt={organization.name}
                className="h-8 max-w-[150px] object-contain"
                onError={(e) => {
                  e.target.style.display = 'none';
                }}
              />
            ) : (
              <div className="flex items-center gap-2.5">
                <div
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-black text-sm shadow-md"
                  style={{ backgroundColor: organization?.primaryColor || '#0284c7' }}
                >
                  {organization?.name?.charAt(0)?.toUpperCase() || 'M'}
                </div>
                <h1 className="text-base font-extrabold text-white tracking-tight truncate max-w-[140px]">
                  {organization?.name || 'Meta CRM Pro'}
                </h1>
              </div>
            )}

            <button
              type="button"
              aria-label="Cerrar menú"
              className="lg:hidden text-slate-400 hover:text-white p-2 -mr-1 min-w-[40px] min-h-[40px] flex items-center justify-center"
              onClick={() => setSidebarOpen(false)}
            >
              ✕
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto overscroll-contain">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all min-h-[42px] ${
                    isActive
                      ? 'bg-sky-600 text-white shadow-md shadow-sky-950'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                  }`
                }
                onClick={() => setSidebarOpen(false)}
              >
                <span className="text-base">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Banner Inteligente de Instalación PWA */}
          <InstallPWABanner variant="sidebar" />

          {/* User profile card & logout */}
          <div className="p-3 border-t border-slate-800/80 bg-slate-950/60">
            <div className="flex items-center gap-3 px-3 py-2">
              <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-white text-xs font-bold">
                {user?.name?.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-white truncate">{user?.name || 'Usuario'}</p>
                <p className="text-[10px] text-slate-400 capitalize">{user?.role?.toLowerCase()}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="w-full mt-2 px-3 py-2 text-xs font-bold text-slate-400 hover:text-red-400 hover:bg-red-950/20 rounded-xl transition-all flex items-center justify-center gap-2 border border-transparent hover:border-red-900/40 min-h-[40px]"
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
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main content */}
      <main className="flex-1 lg:ml-64 min-h-[100dvh] flex flex-col min-w-0">
        {/* Top Navbar with iOS Safe Area Top */}
        <header className="sticky top-0 z-30 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 pt-safe">
          <div className="flex items-center justify-between h-14 sm:h-16 px-3 sm:px-4 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                aria-label="Abrir menú"
                className="lg:hidden text-slate-300 hover:text-white p-2 -ml-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl active:bg-slate-800"
                onClick={() => setSidebarOpen(true)}
              >
                ☰
              </button>
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {currentNav?.label || 'CRM'}
              </h2>
            </div>
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <InstallPWABanner variant="header" />
              <span className="text-xs font-bold text-slate-400 hidden sm:block bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-700/60">
                {organization?.name}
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
      <div className={isChatDetail ? 'hidden md:block' : ''}>
        <AICompanion />
      </div>
    </div>
  );
}
