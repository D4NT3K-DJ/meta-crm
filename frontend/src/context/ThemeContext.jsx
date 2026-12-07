import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useOrganization } from './OrganizationContext';

const ThemeContext = createContext(null);

function hexToRgbString(hex) {
  if (!hex || typeof hex !== 'string') return '37, 99, 235';
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `${r}, ${g}, ${b}`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  }
  return '37, 99, 235';
}

export function ThemeProvider({ children }) {
  const { organization } = useOrganization();

  const [theme, setThemeState] = useState(() => {
    try {
      const saved = localStorage.getItem('crm_theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // noop
    }
    return 'dark';
  });

  // Aplicar clase .dark al <html> y actualizar meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('crm_theme', theme);
    } catch {
      // noop
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0B0F19' : '#F8FAFC');
    }
  }, [theme]);

  // Inyectar CSS Variables dinámicas de Marca Blanca en :root + título y favicon
  useEffect(() => {
    const root = document.documentElement;
    const primary = organization?.primaryColor || '#2563EB';
    const secondary = organization?.secondaryColor || '#4F46E5';
    const accent = organization?.accentColor || '#0EA5E9';

    root.style.setProperty('--brand-primary', primary);
    root.style.setProperty('--brand-secondary', secondary);
    root.style.setProperty('--brand-accent', accent);
    root.style.setProperty('--brand-primary-soft', `rgba(${hexToRgbString(primary)}, 0.12)`);

    const brandTitle = organization?.brandName || organization?.name || 'Meta CRM Pro';
    document.title = `${brandTitle} — CRM Omnicanal`;

    if (organization?.faviconUrl) {
      const link = document.getElementById('app-favicon') || document.querySelector("link[rel~='icon']");
      if (link) {
        link.href = organization.faviconUrl;
      }
    }
  }, [organization]);

  const setTheme = useCallback((nextTheme) => {
    if (nextTheme === 'light' || nextTheme === 'dark') {
      setThemeState(nextTheme);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
