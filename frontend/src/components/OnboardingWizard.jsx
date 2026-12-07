import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { api } from '../lib/api';

const VERTICALS = [
  {
    id: 'ECOMMERCE',
    icon: '🛍️',
    title: 'Tienda Online / Retail',
    desc: 'Ideal para ventas por WhatsApp, envíos y pagos con Cashea o Pago Móvil.',
    stages: ['Nuevo Lead', 'Cotizado', 'Link de Pago / Cashea', 'Pagado', 'Enviado'],
  },
  {
    id: 'RESTAURANT',
    icon: '🍔',
    title: 'Restaurante / Delivery',
    desc: 'Gestiona pedidos entrantes, cocina y despacho en tiempo real.',
    stages: ['Nuevo Pedido', 'Confirmado', 'En Cocina', 'En Camino', 'Entregado'],
  },
  {
    id: 'EDUCATION',
    icon: '🎓',
    title: 'Universidad / Academia',
    desc: 'Seguimiento de aspirantes desde el primer contacto hasta su inscripción.',
    stages: ['Interesado', 'Documentos', 'Aranceles', 'Inscrito'],
  },
  {
    id: 'SERVICES',
    icon: '💼',
    title: 'Servicios Corporativos',
    desc: 'Embudo consultivo B2B para propuestas, diagnósticos y cierres.',
    stages: ['Nuevo Prospecto', 'Diagnóstico', 'Propuesta Enviada', 'Negociación', 'Cerrado Ganado'],
  },
];

const COLOR_PRESETS = ['#2563EB', '#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#E11D48', '#7C3AED'];

export function OnboardingWizard() {
  const { user, isAuthenticated } = useAuth();
  const { organization, loadOrganization } = useOrganization();
  const navigate = useNavigate();

  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [brandName, setBrandName] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#2563EB');
  const [logoUrl, setLogoUrl] = useState('');
  const [businessVertical, setBusinessVertical] = useState('ECOMMERCE');

  useEffect(() => {
    if (organization) {
      setBrandName(organization.brandName || organization.name || '');
      setPrimaryColor(organization.primaryColor || '#2563EB');
      setLogoUrl(organization.logoUrl || '');
      if (organization.businessVertical) {
        setBusinessVertical(organization.businessVertical);
      }
    }
  }, [organization]);

  const isAdmin = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const shouldShow =
    isAuthenticated &&
    isAdmin &&
    !dismissed &&
    organization &&
    organization.onboardingCompleted === false;

  if (!shouldShow) return null;

  const selectedVerticalObj = VERTICALS.find((v) => v.id === businessVertical) || VERTICALS[0];

  const handleLogoFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      setError('El logotipo no debe superar 1.5 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSkip = async () => {
    setSaving(true);
    try {
      await api.completeOnboarding({ skip: true });
      await loadOrganization();
      setDismissed(true);
    } catch {
      setDismissed(true);
    } finally {
      setSaving(false);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    setError('');
    try {
      await api.completeOnboarding({
        brandName: brandName.trim() || 'Mi Empresa',
        primaryColor,
        logoUrl: logoUrl || null,
        businessVertical,
      });
      await loadOrganization();
      setDismissed(true);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message || 'No se pudo completar la configuración inicial');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-3xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        {/* Top Progress Header */}
        <div className="px-6 sm:px-8 pt-6 pb-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              ✨ Asistente de Bienvenida • Paso {step} de 3
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              {step === 1 && 'Identidad de tu Marca'}
              {step === 2 && 'Plantilla de Negocio y Embudo'}
              {step === 3 && '¡Todo Listo para Vender!'}
            </h2>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSkip}
            className="text-xs font-medium text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors shrink-0"
          >
            Omitir por ahora →
          </button>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-3 h-1.5 bg-slate-100 dark:bg-slate-800">
          <div
            className="transition-all duration-300"
            style={{ backgroundColor: step >= 1 ? primaryColor : 'transparent' }}
          />
          <div
            className="transition-all duration-300"
            style={{ backgroundColor: step >= 2 ? primaryColor : 'transparent' }}
          />
          <div
            className="transition-all duration-300"
            style={{ backgroundColor: step >= 3 ? primaryColor : 'transparent' }}
          />
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* PASO 1: IDENTIDAD DE MARCA */}
          {step === 1 && (
            <div className="space-y-5">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Personaliza tu CRM con el nombre comercial, color corporativo y logotipo de tu empresa.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Nombre Comercial *
                    </label>
                    <input
                      type="text"
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      placeholder="Ej. Importadora Caracas / Academia Élite"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Color Principal de Marca
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {COLOR_PRESETS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPrimaryColor(c)}
                          className={`w-7 h-7 rounded-full border-2 transition-transform ${
                            primaryColor.toLowerCase() === c.toLowerCase()
                              ? 'scale-110 border-slate-900 dark:border-white'
                              : 'border-transparent'
                          }`}
                          style={{ backgroundColor: c }}
                          title={c}
                        />
                      ))}
                      <input
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                        title="Elegir color personalizado"
                      />
                    </div>
                  </div>
                </div>

                {/* Logo Upload */}
                <div className="flex flex-col items-center justify-center p-5 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-[#0F172A]/60 text-center">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Logo preview"
                      className="max-h-20 max-w-[160px] object-contain mb-3 rounded-lg"
                    />
                  ) : (
                    <div
                      className="w-14 h-14 rounded-2xl flex items-center justify-center text-white text-xl font-bold mb-3 shadow-sm"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {(brandName || 'M').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <label className="cursor-pointer px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
                    {logoUrl ? 'Cambiar Logotipo' : 'Subir Logotipo (PNG/SVG)'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleLogoFile}
                      className="hidden"
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl('')}
                      className="mt-2 text-[11px] text-rose-500 hover:underline"
                    >
                      Quitar logo
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PASO 2: PLANTILLA DE NEGOCIO */}
          {step === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Elige tu rubro para configurar automáticamente las etapas de tu Pipeline comercial:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {VERTICALS.map((v) => {
                  const selected = businessVertical === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setBusinessVertical(v.id)}
                      className={`text-left p-4 rounded-2xl border-2 transition-all ${
                        selected
                          ? 'bg-sky-50/70 dark:bg-sky-950/30 shadow-sm'
                          : 'bg-white dark:bg-[#0F172A] border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                      style={selected ? { borderColor: primaryColor } : undefined}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xl">{v.icon}</span>
                        {selected && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: primaryColor }}
                          >
                            Seleccionado
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-2">
                        {v.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {v.desc}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-1">
                        {v.stages.map((st, idx) => (
                          <span key={st} className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                              {st}
                            </span>
                            {idx < v.stages.length - 1 && <span className="text-slate-400">→</span>}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* PASO 3: LISTO PARA VENDER */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-50 to-sky-50 dark:from-emerald-950/30 dark:to-sky-950/30 border border-emerald-200/80 dark:border-emerald-800/50">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-500 text-white flex items-center justify-center text-xl shadow">
                    🎉
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Prueba Gratuita PRO de 7 Días Activada
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Acceso completo a WhatsApp, Pipeline, Cotizaciones PDF, Agenda y Respuestas Rápidas.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800">
                  <p className="text-slate-400 font-semibold uppercase text-[10px]">Marca Blanca</p>
                  <p className="font-bold text-slate-900 dark:text-white mt-1 truncate">
                    {brandName || 'Mi Empresa'}
                  </p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: primaryColor }} />
                    <span className="text-slate-500 dark:text-slate-400">{primaryColor}</span>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800">
                  <p className="text-slate-400 font-semibold uppercase text-[10px]">Embudo Inicial</p>
                  <p className="font-bold text-slate-900 dark:text-white mt-1">
                    {selectedVerticalObj.icon} {selectedVerticalObj.title}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-1">
                    {selectedVerticalObj.stages.length} etapas listas
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800">
                  <p className="text-slate-400 font-semibold uppercase text-[10px]">Atajos en Chat</p>
                  <p className="font-bold text-slate-900 dark:text-white mt-1">
                    ⚡ 3 Comandos (/)
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-1">
                    /pagomovil, /cashea, /saludo
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 dark:border-slate-800">
            <div>
              {step > 1 && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setStep((s) => s - 1)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  ← Atrás
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => s + 1)}
                  style={{ backgroundColor: primaryColor }}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-90 transition-opacity"
                >
                  Continuar →
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleFinish}
                  style={{ backgroundColor: primaryColor }}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  {saving ? 'Configurando CRM...' : 'Ir al Dashboard 🚀'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
