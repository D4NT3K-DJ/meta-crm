import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { useTheme } from '../context/ThemeContext';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const { organization } = useOrganization();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const brandTitle = organization?.brandName || organization?.name || 'Meta CRM Pro';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (e) {
      setError(e.message || 'Credenciales inválidas');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFC] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 flex items-center justify-center px-4 py-8 relative transition-colors duration-200">
      {/* Botón discreto de tema en esquina superior derecha */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        className="fixed top-4 right-4 p-2.5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 shadow-sm hover:scale-105 transition-all text-sm"
      >
        {isDark ? '☀️' : '🌙'}
      </button>

      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-3">
            {organization?.logoUrl ? (
              <img
                src={organization.logoUrl}
                alt={brandTitle}
                className="h-11 max-w-[200px] object-contain"
              />
            ) : (
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-white font-black text-xl shadow-lg"
                style={{ backgroundColor: 'var(--brand-primary)' }}
              >
                {brandTitle.charAt(0).toUpperCase()}
              </div>
            )}
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {brandTitle}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Inicia sesión para continuar en tu espacio comercial
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm dark:shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 px-4 py-3 rounded-xl text-xs font-semibold">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Correo Electrónico
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-brand-primary focus:border-transparent outline-none transition-colors"
                placeholder="admin@crm.local"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Contraseña
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-brand-primary focus:border-transparent outline-none transition-colors"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: 'var(--brand-primary)' }}
              className="w-full py-3 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md hover:opacity-95 active:scale-[0.99] transition-all"
            >
              {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
            ¿Necesitas una cuenta? Pídele a un administrador que te dé de alta.
          </p>

          <div className="mt-5 p-3.5 bg-slate-50 dark:bg-[#0F172A]/80 border border-slate-200/70 dark:border-slate-800 rounded-xl text-xs text-slate-500 dark:text-slate-400">
            <p className="font-bold text-slate-700 dark:text-slate-300 mb-1">Usuarios de prueba:</p>
            <p>admin@crm.local / password123 (Admin)</p>
            <p>manager@crm.local / password123 (Manager)</p>
            <p>agent@crm.local / password123 (Agent)</p>
          </div>
        </div>

        <footer className="mt-6 text-center text-xs text-slate-500 dark:text-slate-500 space-y-2">
          <div className="flex items-center justify-center gap-4">
            <Link to="/privacidad" className="hover:text-slate-800 dark:hover:text-slate-300 transition-colors">
              Política de Privacidad
            </Link>
            <span className="text-slate-300 dark:text-slate-700">•</span>
            <Link to="/terminos" className="hover:text-slate-800 dark:hover:text-slate-300 transition-colors">
              Términos y Condiciones
            </Link>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-600">
            Operado por Massive Media • {brandTitle}
          </p>
        </footer>
      </div>
    </div>
  );
}
