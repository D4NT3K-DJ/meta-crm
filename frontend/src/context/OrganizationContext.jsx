import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';

const OrganizationContext = createContext(null);

export function OrganizationProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [organization, setOrganization] = useState({
    name: 'Meta CRM Pro',
    logoUrl: null,
    primaryColor: '#0284c7',
  });
  const [loading, setLoading] = useState(true);

  const loadOrganization = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    try {
      const org = await api.getOrganization();
      if (org && org.name) {
        setOrganization(org);
      }
    } catch (err) {
      console.warn('Could not load organization branding, using defaults:', err.message);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadOrganization();
  }, [loadOrganization]);

  const updateBranding = useCallback(async (data) => {
    const updated = await api.updateOrganization(data);
    setOrganization((prev) => ({ ...prev, ...updated }));
    return updated;
  }, []);

  const value = useMemo(() => ({
    organization,
    loading,
    updateBranding,
    loadOrganization,
  }), [organization, loading, updateBranding, loadOrganization]);

  return (
    <OrganizationContext.Provider value={value}>
      {children}
    </OrganizationContext.Provider>
  );
}

export function useOrganization() {
  const context = useContext(OrganizationContext);
  if (!context) {
    throw new Error('useOrganization must be used within OrganizationProvider');
  }
  return context;
}
