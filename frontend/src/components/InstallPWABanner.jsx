import { useState, useEffect, useCallback } from 'react';
import { useOrganization } from '../context/OrganizationContext';

/**
 * Detecta si la app ya está ejecutándose en modo PWA instalada (standalone)
 */
function checkIsStandalone() {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = window.navigator?.standalone === true;
  return Boolean(mediaStandalone || iosStandalone);
}

/**
 * Detecta si el dispositivo es iPhone, iPad o iPod (Safari iOS)
 */
function checkIsIOS() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isAppleMobile = /iphone|ipad|ipod/i.test(ua);
  // iPadOS 13+ se identifica como MacIntel pero con soporte táctil
  const isIPadOS = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return isAppleMobile || isIPadOS;
}

/**
 * Componente Inteligente de Instalación PWA:
 * - Android / Chrome / Desktop: captura beforeinstallprompt y muestra botón de 1 clic.
 * - iOS Safari: muestra guía visual de 2 pasos ("Compartir" -> "Agregar a inicio").
 * - Modo standalone: se oculta automáticamente.
 */
export function InstallPWABanner({ variant = 'sidebar' }) {
  const { organization } = useOrganization();
  const primaryColor = organization?.primaryColor || '#0284c7';

  const [isStandalone, setIsStandalone] = useState(checkIsStandalone);
  const [isIOS, setIsIOS] = useState(checkIsIOS);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('pwa_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setIsStandalone(checkIsStandalone());
    setIsIOS(checkIsIOS());

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = (e) => {
      setIsStandalone(Boolean(e.matches || window.navigator?.standalone === true));
    };

    if (mediaQuery?.addEventListener) {
      mediaQuery.addEventListener('change', handleDisplayChange);
    }

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowIOSModal(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      if (mediaQuery?.removeEventListener) {
        mediaQuery.removeEventListener('change', handleDisplayChange);
      }
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = useCallback(async () => {
    if (isIOS && !deferredPrompt) {
      setShowIOSModal(true);
      return;
    }

    if (!deferredPrompt) return;

    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } catch (err) {
      console.warn('[PWA] Error al lanzar prompt de instalación:', err);
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt, isIOS]);

  const handleDismiss = (e) => {
    e.stopPropagation();
    setDismissed(true);
    try {
      sessionStorage.setItem('pwa_banner_dismissed', '1');
    } catch {
      // noop
    }
  };

  // Si ya está instalada en modo standalone, o si el navegador no soporta prompt ni es iOS, ocultar
  const canInstall = Boolean(deferredPrompt) || isIOS;
  if (isStandalone || !canInstall) {
    return null;
  }

  // En modo cabecera móvil puede descartarse temporalmente; en sidebar permanece accesible
  if (variant === 'header' && dismissed) {
    return null;
  }

  return (
    <>
      {variant === 'header' ? (
        <div className="flex items-center gap-1.5 lg:hidden">
          <button
            type="button"
            onClick={handleInstallClick}
            disabled={installing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-white shadow-md transition-transform active:scale-95"
            style={{ backgroundColor: primaryColor }}
          >
            <span>📲</span>
            <span>{installing ? 'Instalando...' : 'Instalar App'}</span>
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Ocultar aviso de instalación"
            className="text-slate-400 hover:text-slate-200 p-1 text-xs"
          >
            ✕
          </button>
        </div>
      ) : (
        <div className="mx-3 mb-2 p-3 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-inner">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <p className="text-xs font-extrabold text-white leading-tight">
                {organization?.name ? `${organization.name} App` : 'Instalar App Móvil'}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                Acceso directo en pantalla de inicio a pantalla completa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            disabled={installing}
            className="w-full py-2 px-3 rounded-xl text-xs font-bold text-white shadow-md transition-transform hover:scale-[1.01] active:scale-[0.98] flex items-center justify-center gap-1.5"
            style={{ backgroundColor: primaryColor }}
          >
            <span>📲</span>
            <span>{installing ? 'Abriendo instalador...' : 'Instalar App'}</span>
          </button>
        </div>
      )}

      {/* Modal de Instrucciones Visuales de 2 Pasos para Safari iOS */}
      {showIOSModal && (
        <div
          className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowIOSModal(false)}
        >
          <div
            className="bg-slate-950 border border-slate-800 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-5 text-slate-100 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/icons/apple-touch-icon.png"
                  alt="Icono App"
                  className="w-9 h-9 rounded-xl shadow"
                />
                <div>
                  <h3 className="text-sm font-black text-white">Instalar en iPhone / iPad</h3>
                  <p className="text-[11px] text-slate-400">2 pasos rápidos en Safari</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                className="text-slate-400 hover:text-white p-1 text-base"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              {/* Paso 1 */}
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-black flex-shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  1
                </div>
                <div className="flex-1 text-xs text-slate-300 leading-relaxed">
                  Toca el ícono <strong className="text-white">Compartir</strong> en la barra inferior de Safari:
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-sky-400 font-semibold text-[11px]">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0-12l-4 4m4-4l4 4" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
                    </svg>
                    <span>Compartir</span>
                  </div>
                </div>
              </div>

              {/* Paso 2 */}
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-900 border border-slate-800">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-black flex-shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  2
                </div>
                <div className="flex-1 text-xs text-slate-300 leading-relaxed">
                  Desliza hacia abajo en el menú y selecciona <strong className="text-white">&ldquo;Agregar a inicio&rdquo;</strong>:
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-white font-semibold text-[11px]">
                    <span className="w-4 h-4 rounded border border-slate-400 flex items-center justify-center text-xs leading-none">+</span>
                    <span>Agregar a inicio</span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full py-2.5 rounded-xl text-xs font-bold text-white shadow-lg"
              style={{ backgroundColor: primaryColor }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default InstallPWABanner;
