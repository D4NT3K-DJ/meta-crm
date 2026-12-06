import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { api, ApiError } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const login = useCallback(async (email, password) => {
    try {
      setError(null);
      const { user, token } = await api.login(email, password);
      localStorage.setItem('auth_token', token);
      setUser(user);
      return user;
    } catch (e) {
      setError(e.message || 'Error al iniciar sesión');
      throw e;
    }
  }, []);

  const register = useCallback(async (email, password, name) => {
    try {
      setError(null);
      const { user, token } = await api.register(email, password, name);
      localStorage.setItem('auth_token', token);
      setUser(user);
      return user;
    } catch (e) {
      setError(e.message || 'Error al registrar');
      throw e;
    }
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('auth_token');
    setUser(null);
  }, []);

  const loadUser = useCallback(async () => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const { user } = await api.me();
      setUser(user);
    } catch (e) {
      if (e.status === 401) {
        localStorage.removeItem('auth_token');
      }
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  // Memoize context value to prevent global re-render cascades
  const value = useMemo(() => ({
    user,
    loading,
    error,
    login,
    register,
    logout,
    isAuthenticated: !!user,
    isAdmin: user?.role === 'ADMIN',
    isManager: user?.role === 'MANAGER' || user?.role === 'ADMIN',
  }), [user, loading, error, login, register, logout]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}