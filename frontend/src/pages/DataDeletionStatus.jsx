import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || '/api';

export function DataDeletionStatus() {
  const [searchParams] = useSearchParams();
  const codeFromUrl = searchParams.get('id') || '';

  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(Boolean(codeFromUrl));
  const [lookupError, setLookupError] = useState('');

  // Formulario manual para usuarios finales que solicitan eliminación directa
  const [identifierType, setIdentifierType] = useState('phone');
  const [identifierValue, setIdentifierValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [manualResult, setManualResult] = useState(null);

  useEffect(() => {
    document.title = 'Eliminación de Datos de Usuario — Meta CRM Pro | Massive Media';
  }, []);

  useEffect(() => {
    if (!codeFromUrl) return;
    let active = true;

    async function fetchStatus() {
      setLoading(true);
      setLookupError('');
      try {
        const res = await fetch(`${API_BASE}/public/meta/data-deletion/${encodeURIComponent(codeFromUrl)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'No se encontró el código de confirmación.');
        }
        if (active) setStatusData(data);
      } catch (err) {
        if (active) setLookupError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchStatus();
    return () => {
      active = false;
    };
  }, [codeFromUrl]);

  const handleManualRequest = async (e) => {
    e.preventDefault();
    if (!identifierValue.trim()) return;

    setSubmitting(true);
    setLookupError('');
    try {
      const payload =
        identifierType === 'email'
          ? { email: identifierValue.trim() }
          : { phone: identifierValue.trim() };

      const res = await fetch(`${API_BASE}/public/meta/data-deletion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Error procesando la solicitud.');
      }
      setManualResult(data);
    } catch (err) {
      setLookupError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white font-black text-sm flex items-center justify-center shadow-sm">
              M
            </div>
            <div>
              <span className="text-sm font-extrabold text-slate-900 tracking-tight block leading-none">
                Massive Media
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                Meta CRM Pro • Eliminación de Datos
              </span>
            </div>
          </div>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition-colors shadow-sm"
          >
            <span>←</span>
            <span>Volver al inicio</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 sm:p-10 space-y-6">
          <div className="border-b border-slate-100 pb-5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 mb-3">
              Meta Data Deletion Compliance
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Estado de Eliminación de Datos
            </h1>
            <p className="text-sm text-slate-500 mt-1.5">
              Consulta el estado de una solicitud automática de Meta o solicita el borrado directo de tus datos.
            </p>
          </div>

          {loading ? (
            <div className="py-10 text-center text-slate-500 text-sm">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-slate-900 border-t-transparent mx-auto mb-3" />
              Verificando código de confirmación...
            </div>
          ) : statusData ? (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-base">
                <span>✅</span>
                <span>Solicitud de Eliminación Completada</span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                Los datos asociados a tu identificador de usuario han sido eliminados o anonimizados de la plataforma conforme a nuestra Política de Privacidad.
              </p>
              <div className="bg-white border border-emerald-200/80 rounded-xl p-3.5 text-xs space-y-1 font-mono text-slate-700">
                <div>
                  <strong>Código de confirmación:</strong> {statusData.confirmationCode}
                </div>
                <div>
                  <strong>Estado:</strong> {statusData.status}
                </div>
                {statusData.requestedAt && (
                  <div>
                    <strong>Fecha:</strong> {new Date(statusData.requestedAt).toLocaleString('es-ES')}
                  </div>
                )}
              </div>
            </div>
          ) : manualResult ? (
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-base">
                <span>✅</span>
                <span>Solicitud Procesada Exitosamente</span>
              </div>
              <p className="text-sm text-slate-700">
                Hemos registrado y ejecutado tu solicitud de eliminación de datos. Conserva tu código de confirmación:
              </p>
              <div className="bg-white border border-emerald-200 rounded-xl p-3.5 font-mono text-xs text-slate-800">
                Código: <strong>{manualResult.confirmation_code}</strong>
              </div>
            </div>
          ) : (
            <form onSubmit={handleManualRequest} className="space-y-4">
              {lookupError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700">
                  ⚠️ {lookupError}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tipo de identificador a eliminar
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIdentifierType('phone')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                      identifierType === 'phone'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Teléfono WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setIdentifierType('email')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                      identifierType === 'email'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Correo Electrónico
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {identifierType === 'phone' ? 'Número con código de país' : 'Correo electrónico registrado'}
                </label>
                <input
                  type={identifierType === 'email' ? 'email' : 'tel'}
                  required
                  value={identifierValue}
                  onChange={(e) => setIdentifierValue(e.target.value)}
                  placeholder={identifierType === 'phone' ? '+584121234567' : 'usuario@correo.com'}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-sm transition disabled:opacity-50"
              >
                {submitting ? 'Procesando eliminación...' : 'Solicitar Eliminación Definitiva de Datos'}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 px-4 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} Massive Media • Meta CRM Pro</span>
          <div className="flex items-center gap-4 font-semibold">
            <Link to="/privacidad" className="text-slate-600 hover:text-slate-900">
              Política de Privacidad
            </Link>
            <Link to="/terminos" className="text-slate-600 hover:text-slate-900">
              Términos y Condiciones
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default DataDeletionStatus;
