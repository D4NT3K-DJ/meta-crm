import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../lib/api';

export function PublicLeadForm() {
  const { slug } = useParams();

  const [formConfig, setFormConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Estado de las respuestas del usuario
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitResult, setSubmitResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  // Cargar configuración pública del formulario
  useEffect(() => {
    let isMounted = true;
    async function loadForm() {
      setLoading(true);
      try {
        const data = await api.getPublicForm(slug);
        if (isMounted) {
          setFormConfig(data);
          // Inicializar respuestas vacías
          const initial = {};
          (data.fields || []).forEach((f) => {
            initial[f.id] = '';
          });
          setAnswers(initial);
        }
      } catch (err) {
        if (isMounted) setNotFound(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadForm();
    return () => {
      isMounted = false;
    };
  }, [slug]);

  // Manejar cambio en inputs
  const handleInputChange = (fieldId, value) => {
    setAnswers((prev) => ({
      ...prev,
      [fieldId]: value,
    }));
  };

  // Enviar formulario
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    // Validar campos requeridos
    const missing = (formConfig.fields || []).filter(
      (f) => f.required && (!answers[f.id] || String(answers[f.id]).trim() === '')
    );

    if (missing.length > 0) {
      setErrorMessage(`Por favor completa todos los campos requeridos: ${missing.map((m) => m.label).join(', ')}`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitPublicForm(slug, answers);
      setSubmitResult(res);
      setSubmitted(true);

      // Si existe whatsappRedirectUrl, redirigir automáticamente tras 2.5 segundos
      if (res.whatsappRedirectUrl) {
        setTimeout(() => {
          window.location.href = res.whatsappRedirectUrl;
        }, 2500);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Ocurrió un error al enviar tus datos. Inténtalo de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  const accentColor = formConfig?.accentColor || '#0284c7';

  // 1. Estado de carga inicial
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-sky-500 border-t-transparent mx-auto mb-4" />
          <p className="text-sm font-semibold text-slate-300">Cargando formulario...</p>
        </div>
      </div>
    );
  }

  // 2. Estado de formulario no encontrado o inactivo
  if (notFound || !formConfig) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 text-slate-100">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full text-center shadow-2xl">
          <div className="text-5xl mb-4">🔍</div>
          <h2 className="text-xl font-black text-white">Formulario No Disponible</h2>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            El enlace al que intentas acceder no existe, ha caducado o está desactivado temporalmente por la organización.
          </p>
        </div>
      </div>
    );
  }

  // 3. Pantalla de Éxito tras Enviar
  if (submitted) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 text-slate-100">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full text-center shadow-2xl space-y-5 animate-fade-in">
          {/* Icono de Checkmark Animado */}
          <div
            className="w-20 h-20 rounded-full flex items-center justify-center mx-auto text-4xl shadow-xl"
            style={{ backgroundColor: `${accentColor}25`, color: accentColor }}
          >
            ✓
          </div>

          <div>
            <h2 className="text-2xl font-black text-white">¡Registro Exitoso!</h2>
            <p className="text-xs text-slate-300 mt-2 leading-relaxed whitespace-pre-line">
              {submitResult?.message || formConfig.successMessage || 'Hemos recibido tus datos correctamente.'}
            </p>
          </div>

          {/* Botón / Aviso de Redirección a WhatsApp */}
          {submitResult?.whatsappRedirectUrl && (
            <div className="pt-2 space-y-3">
              <a
                href={submitResult.whatsappRedirectUrl}
                className="w-full py-3.5 px-6 rounded-2xl font-bold text-sm text-white shadow-xl flex items-center justify-center gap-2 transition transform hover:scale-[1.02] active:scale-[0.98]"
                style={{ backgroundColor: '#25D366' }}
              >
                <span>💬 Continuar a WhatsApp</span>
              </a>
              <p className="text-[11px] text-slate-400 animate-pulse">
                Redirigiéndote automáticamente en unos segundos...
              </p>
            </div>
          )}

          <div className="pt-4 border-t border-slate-800/80 space-y-1.5">
            <span className="text-[10px] text-slate-400 uppercase tracking-widest font-bold block">
              {formConfig.organization?.name || 'Meta CRM Pro'}
            </span>
            <div className="flex items-center justify-center gap-3 text-[10px] text-slate-500">
              <Link to="/privacidad" className="hover:text-slate-300 underline">
                Privacidad
              </Link>
              <span>•</span>
              <Link to="/terminos" className="hover:text-slate-300 underline">
                Términos
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Formulario de Captura Activo (Mobile First)
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between py-6 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto space-y-5">
        {/* Cabecera / Branding de la Organización */}
        <div className="flex items-center justify-center gap-2.5 pt-2">
          {formConfig.organization?.logoUrl ? (
            <img
              src={formConfig.organization.logoUrl}
              alt={formConfig.organization.name}
              className="h-9 max-w-[160px] object-contain"
            />
          ) : (
            <div className="flex items-center gap-2">
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-black text-sm shadow-md"
                style={{ backgroundColor: accentColor }}
              >
                {formConfig.organization?.name?.charAt(0) || 'M'}
              </div>
              <span className="font-extrabold text-white text-base tracking-tight">
                {formConfig.organization?.name || 'Portal de Registro'}
              </span>
            </div>
          )}
        </div>

        {/* Tarjeta Principal del Formulario */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl">
          {/* Banner Opcional */}
          {formConfig.bannerUrl && (
            <div className="w-full h-36 sm:h-44 overflow-hidden relative border-b border-slate-800">
              <img
                src={formConfig.bannerUrl}
                alt={formConfig.title}
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.target.style.display = 'none';
                }}
              />
            </div>
          )}

          {/* Título y Descripción */}
          <div className="p-6 border-b border-slate-800/80">
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              {formConfig.title}
            </h1>
            {formConfig.description && (
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                {formConfig.description}
              </p>
            )}
          </div>

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {errorMessage && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-xs font-semibold">
                ⚠️ {errorMessage}
              </div>
            )}

            {(formConfig.fields || []).map((field) => (
              <div key={field.id} className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-300">
                  {field.label} {field.required && <span className="text-rose-400">*</span>}
                </label>

                {/* Input Tipo TEXT */}
                {field.type === 'TEXT' && (
                  <input
                    type="text"
                    required={field.required}
                    value={answers[field.id] || ''}
                    onChange={(e) => handleInputChange(field.id, e.target.value)}
                    placeholder={field.placeholder || `Ingresa tu ${field.label.toLowerCase()}`}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 transition shadow-inner"
                  />
                )}

                {/* Input Tipo PHONE */}
                {field.type === 'PHONE' && (
                  <input
                    type="tel"
                    required={field.required}
                    value={answers[field.id] || ''}
                    onChange={(e) => handleInputChange(field.id, e.target.value)}
                    placeholder={field.placeholder || '+584121234567'}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 transition shadow-inner font-mono"
                  />
                )}

                {/* Input Tipo EMAIL */}
                {field.type === 'EMAIL' && (
                  <input
                    type="email"
                    required={field.required}
                    value={answers[field.id] || ''}
                    onChange={(e) => handleInputChange(field.id, e.target.value)}
                    placeholder={field.placeholder || 'ejemplo@correo.com'}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 transition shadow-inner"
                  />
                )}

                {/* Input Tipo SELECT */}
                {field.type === 'SELECT' && (
                  <select
                    required={field.required}
                    value={answers[field.id] || ''}
                    onChange={(e) => handleInputChange(field.id, e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-3 text-xs text-white focus:outline-none focus:border-sky-500 transition shadow-inner cursor-pointer"
                  >
                    <option value="">{field.placeholder || '-- Selecciona una opción --'}</option>
                    {(field.options || []).map((opt, i) => (
                      <option key={i} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                )}

                {/* Input Tipo TEXTAREA */}
                {field.type === 'TEXTAREA' && (
                  <textarea
                    rows={3}
                    required={field.required}
                    value={answers[field.id] || ''}
                    onChange={(e) => handleInputChange(field.id, e.target.value)}
                    placeholder={field.placeholder || 'Escribe tu mensaje o consulta...'}
                    className="w-full bg-slate-950 border border-slate-700/80 rounded-xl p-3.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 transition shadow-inner"
                  />
                )}
              </div>
            ))}

            {/* Botón de Envío */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-6 rounded-2xl font-black text-sm text-white shadow-xl transition transform hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2"
                style={{ backgroundColor: accentColor }}
              >
                {submitting ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                    <span>Enviando información...</span>
                  </>
                ) : (
                  <span>Enviar Información 🚀</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Footer */}
      <footer className="text-center py-4 text-[10px] text-slate-400 space-y-1.5">
        <div>
          <span>Powered by </span>
          <strong className="text-slate-400">{formConfig.organization?.name || 'Meta CRM Pro'}</strong>
          <span> • Conexión Segura SSL</span>
        </div>
        <div className="flex items-center justify-center gap-3 text-slate-500">
          <Link to="/privacidad" className="hover:text-slate-300 underline">
            Política de Privacidad
          </Link>
          <span>•</span>
          <Link to="/terminos" className="hover:text-slate-300 underline">
            Términos de Servicio
          </Link>
        </div>
      </footer>
    </div>
  );
}

export default PublicLeadForm;
