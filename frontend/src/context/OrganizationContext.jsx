import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';

const OrganizationContext = createContext(null);

export const DEFAULT_BRANDING = {
  name: 'Meta CRM Pro',
  brandName: 'Meta CRM Pro',
  logoUrl: null,
  faviconUrl: null,
  primaryColor: '#2563EB',
  secondaryColor: '#4F46E5',
  accentColor: '#0EA5E9',
  onboardingCompleted: true,
  businessVertical: null,
};

export function OrganizationProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [organization, setOrganization] = useState(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);

  const loadOrganization = useCallback(async () => {
    try {
      if (!isAuthenticated) {
        const publicOrg = await api.getPublicBranding().catch(() => null);
        if (publicOrg && publicOrg.name) {
          setOrganization((prev) => ({ ...prev, ...publicOrg }));
        }
        setLoading(false);
        return;
      }

      const org = await api.getOrganization();
      if (org && org.name) {
        setOrganization((prev) => ({ ...prev, ...org }));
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

  const value = useMemo(
    () => ({
      organization,
      loading,
      updateBranding,
      loadOrganization,
    }),
    [organization, loading, updateBranding, loadOrganization]
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganization() {
  const context = useContext(OrganizationContext);
  if (!context) {
    throw new Error('useOrganization must be used within OrganizationProvider');
  }
  return context;
}
