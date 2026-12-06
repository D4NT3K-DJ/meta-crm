import { useEffect } from 'react';
import { Link } from 'react-router-dom';

export function TermsOfService() {
  const lastUpdated = new Date().toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  useEffect(() => {
    document.title = 'Términos y Condiciones — Meta CRM Pro | Massive Media';
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col">
      {/* Cabecera Editorial Minimalista */}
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
                Meta CRM Pro • Centro Legal
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/privacidad"
              className="hidden sm:inline-block text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
            >
              Política de Privacidad
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition-colors shadow-sm"
            >
              <span>←</span>
              <span>Volver al inicio</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Contenido Contractual */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <article className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 sm:p-12 space-y-8">
          <div className="border-b border-slate-100 pb-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 mb-3">
              Acuerdo de Servicio SaaS
            </span>
            <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Términos y Condiciones de Servicio
            </h1>
            <p className="text-sm text-slate-500 mt-2">
              Última actualización: <strong className="text-slate-700">{lastUpdated}</strong>
            </p>
          </div>

          {/* Sección 1 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              1. Aceptación de los Términos y Naturaleza del Servicio (SaaS Multi-Inquilino)
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Al acceder, registrar una organización o utilizar la plataforma <strong>Meta CRM Pro</strong> (operada por <strong>Massive Media</strong>), aceptas quedar vinculado por los presentes Términos y Condiciones de Servicio y por nuestra{' '}
              <Link to="/privacidad" className="text-sky-700 font-semibold underline">
                Política de Privacidad
              </Link>
              .
            </p>
            <p className="text-sm leading-relaxed text-slate-600">
              El servicio se provee bajo la modalidad de Software como Servicio (SaaS) multi-inquilino en la nube, otorgando a cada organización cliente una licencia de uso no exclusiva, intransferible y revocable para gestionar contactos, conversaciones omnicanal, embudos de venta, campañas oficiales, formularios web y métricas comerciales.
            </p>
          </section>

          {/* Sección 2 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              2. Uso Aceptable y Cumplimiento Obligatorio de Políticas de WhatsApp y Meta
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Todo cliente que conecte cuentas de WhatsApp Business Cloud API o Instagram Graph API se compromete a respetar estrictamente las <em>Políticas Comerciales y de Mensajería de Meta</em> vigentes. Queda expresamente prohibido:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
              <li>
                <strong>Prohibición de Spam y listas no consentidas:</strong> enviar mensajes masivos o promocionales a destinatarios que no hayan otorgado su consentimiento expreso (opt-in) para ser contactados por la organización.
              </li>
              <li>
                <strong>Contenido ilícito o restringido:</strong> transmitir material fraudulento, difamatorio, suplantación de identidad, software malicioso o productos/servicios prohibidos por las leyes locales y por los lineamientos de comercio de Meta.
              </li>
              <li>
                <strong>Evasión de límites técnicos:</strong> intentar eludir las ventanas de atención de 24 horas, los procesos de aprobación de plantillas oficiales o los controles de tasa de envío.
              </li>
            </ul>
            <p className="text-sm leading-relaxed text-slate-600">
              El incumplimiento de estas reglas faculta a Massive Media a suspender preventivamente el acceso a los módulos de mensajería para proteger la reputación e integridad de la infraestructura.
            </p>
          </section>

          {/* Sección 3 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              3. Responsabilidad de la Organización sobre Plantillas, IA y Pasarelas de Pago
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Cada organización inquilina mantiene el control total sobre sus configuraciones comerciales y asume plena responsabilidad por:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
              <li>
                <strong>Plantillas y comunicaciones enviadas:</strong> la redacción, legalidad, veracidad y pertinencia de las plantillas sometidas a aprobación ante Meta y las campañas masivas ejecutadas por su equipo.
              </li>
              <li>
                <strong>Agentes de Inteligencia Artificial:</strong> la configuración de instrucciones (<code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">systemPrompt</code>), bases de conocimiento y respuestas automatizadas emitidas hacia sus usuarios finales.
              </li>
              <li>
                <strong>Pasarelas y datos de cobro:</strong> la exactitud, titularidad y conciliación fiscal/bancaria de los métodos de pago configurados en la plataforma (tales como Pago Móvil, Zelle, Binance Pay o Cashea). Massive Media no intermedia fondos comerciales entre la organización cliente y sus compradores finales.
              </li>
            </ul>
          </section>

          {/* Sección 4 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              4. Planes de Suscripción, Renovaciones, Suspensión y Propiedad Intelectual
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
              <li>
                <strong>Suscripciones y facturación:</strong> el acceso continuo a los módulos operativos del CRM requiere mantener una suscripción vigente conforme al plan contratado (Starter, Pro o Enterprise) o saldo activo mediante Gift Cards autorizadas.
              </li>
              <li>
                <strong>Suspensión automática por falta de pago:</strong> al vencer la fecha de corte (<code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">currentPeriodEnd</code>) sin renovación confirmada, el sistema restringirá automáticamente el acceso a las rutas operativas (contactos, chats, campañas y analíticas) manteniendo habilitado únicamente el módulo de Facturación para regularizar el servicio.
              </li>
              <li>
                <strong>Propiedad intelectual:</strong> el código fuente, diseño de interfaz, arquitectura, logotipos y marcas asociadas a Massive Media y Meta CRM Pro son propiedad exclusiva de sus titulares. Los clientes conservan la titularidad íntegra de sus datos, contactos y contenidos propios cargados en la plataforma.
              </li>
            </ul>
          </section>
        </article>
      </main>

      {/* Footer Legal */}
      <footer className="border-t border-slate-200 bg-white py-6 px-4 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} Massive Media • Meta CRM Pro. Todos los derechos reservados.</span>
          <div className="flex items-center gap-4 font-semibold">
            <Link to="/privacidad" className="text-slate-600 hover:text-slate-900">
              Política de Privacidad
            </Link>
            <Link to="/terminos" className="text-slate-900 underline">
              Términos y Condiciones
            </Link>
            <Link to="/eliminacion-datos" className="text-slate-600 hover:text-slate-900">
              Eliminación de Datos
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default TermsOfService;
