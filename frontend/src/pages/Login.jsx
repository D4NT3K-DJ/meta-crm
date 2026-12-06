import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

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
    <div className="min-h-screen bg-slate-900 flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-white mb-2">Meta CRM</h1>
          <p className="text-slate-400">Inicia sesión para continuar</p>
        </div>

        <div className="bg-slate-800 rounded-xl border border-slate-700 p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="bg-red-900/30 border border-red-700 text-red-300 px-4 py-3 rounded-lg text-sm">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-4 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                placeholder="admin@crm.local"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">Contraseña</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-4 py-2 bg-slate-900 border border-slate-600 rounded-lg text-white placeholder-slate-500 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none"
                placeholder="password123"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-medium rounded-lg transition-colors"
            >
              {loading ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            ¿Necesitas una cuenta? Pídele a un administrador que te dé de alta.
          </p>

          <div className="mt-6 p-3 bg-slate-900/50 rounded-lg text-xs text-slate-500">
            <p className="font-medium text-slate-400 mb-1">Usuarios de prueba:</p>
            <p>admin@crm.local / password123 (Admin)</p>
            <p>manager@crm.local / password123 (Manager)</p>
            <p>agent@crm.local / password123 (Agent)</p>
          </div>
        </div>

        <footer className="mt-6 text-center text-xs text-slate-500 space-y-2">
          <div className="flex items-center justify-center gap-4">
            <Link to="/privacidad" className="hover:text-slate-300 transition-colors">
              Política de Privacidad
            </Link>
            <span className="text-slate-700">•</span>
            <Link to="/terminos" className="hover:text-slate-300 transition-colors">
              Términos y Condiciones
            </Link>
          </div>
          <p className="text-[11px] text-slate-600">
            Operado por Massive Media • Meta CRM Pro
          </p>
        </footer>
      </div>
    </div>
  );
}