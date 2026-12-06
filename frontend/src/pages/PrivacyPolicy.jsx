import { useEffect } from 'react';
import { Link } from 'react-router-dom';

export function PrivacyPolicy() {
  const lastUpdated = new Date().toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  useEffect(() => {
    document.title = 'Política de Privacidad — Meta CRM Pro | Massive Media';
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
              to="/terminos"
              className="hidden sm:inline-block text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
            >
              Términos de Servicio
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

      {/* Contenido Legal */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <article className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 sm:p-12 space-y-8">
          {/* Título y Metadata */}
          <div className="border-b border-slate-100 pb-6">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200/70 mb-3">
              Cumplimiento Meta for Developers
            </span>
            <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Política de Privacidad
            </h1>
            <p className="text-sm text-slate-500 mt-2">
              Última actualización: <strong className="text-slate-700">{lastUpdated}</strong>
            </p>
          </div>

          {/* Sección 1 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              1. Identidad del Responsable del Tratamiento
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              La presente Política de Privacidad describe cómo se recopila, procesa y protege la información en la plataforma SaaS multi-inquilino <strong>Meta CRM Pro</strong>, operada bajo la infraestructura tecnológica de <strong>Massive Media</strong>.
            </p>
            <p className="text-sm leading-relaxed text-slate-600">
              Cada organización o empresa cliente que utiliza la plataforma actúa como responsable respecto de las bases de datos de sus propios clientes y leads, mientras que Massive Media actúa como encargado del tratamiento y proveedor tecnológico. Para cualquier consulta de privacidad o ejercicio de derechos, puedes contactar a nuestro equipo de cumplimiento en{' '}
              <a
                href="mailto:privacidad@massivemedia.io"
                className="text-sky-700 font-semibold underline hover:text-sky-900"
              >
                privacidad@massivemedia.io
              </a>{' '}
              o{' '}
              <a
                href="mailto:soporte@massivemedia.io"
                className="text-sky-700 font-semibold underline hover:text-sky-900"
              >
                soporte@massivemedia.io
              </a>
              .
            </p>
          </section>

          {/* Sección 2 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              2. Datos Recopilados mediante las APIs Oficiales de Meta
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Al conectar cuentas comerciales mediante la <strong>WhatsApp Business Cloud API</strong> e <strong>Instagram Graph API</strong>, así como formularios web autorizados, la plataforma procesa únicamente los datos necesarios para prestar el servicio de mensajería y gestión comercial:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
              <li>
                <strong>Identificadores de mensajería:</strong> números de teléfono de WhatsApp, identificadores de usuario de Instagram (IGSID) y nombres públicos de perfil.
              </li>
              <li>
                <strong>Contenido de comunicaciones:</strong> mensajes de texto entrantes y salientes, respuestas a plantillas oficiales y archivos multimedia adjuntos autorizados (imágenes, documentos o notas de audio).
              </li>
              <li>
                <strong>Metadatos técnicos y de entrega:</strong> marcas de tiempo, identificadores de mensaje de Meta (<code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">wamid</code>), estados de envío, entrega y lectura (<code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">sent</code>, <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">delivered</code>, <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs">read</code>).
              </li>
              <li>
                <strong>Datos proporcionados voluntariamente:</strong> correo electrónico, empresa o información ingresada en formularios nativos de captura de leads.
              </li>
            </ul>
          </section>

          {/* Sección 3 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              3. Finalidad del Tratamiento
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Los datos personales y conversacionales recopilados se utilizan exclusivamente para los siguientes fines autorizados por cada organización inquilina:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-slate-600 leading-relaxed">
              <li>
                <strong>Gestión omnicanal de atención al cliente:</strong> centralizar y responder consultas recibidas por WhatsApp e Instagram desde una bandeja de entrada unificada.
              </li>
              <li>
                <strong>Automatización con Inteligencia Artificial:</strong> asistir en tiempo real al usuario final mediante agentes conversacionales configurados por la organización correspondiente.
              </li>
              <li>
                <strong>Seguimiento comercial y embudos de venta:</strong> registrar oportunidades en el Pipeline CRM, asignar etiquetas de segmentación y auditar tiempos de respuesta de los asesores.
              </li>
              <li>
                <strong>Envío de notificaciones autorizadas:</strong> remitir plantillas aprobadas por Meta a contactos que hayan otorgado su consentimiento previo.
              </li>
            </ul>
            <p className="text-sm leading-relaxed text-slate-600">
              Massive Media <strong>no vende, alquila ni comercializa</strong> datos personales o historiales de chat con terceros ni los utiliza para entrenar modelos públicos externos ajenos a la organización.
            </p>
          </section>

          {/* Sección 4 */}
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-slate-900">
              4. Seguridad, Aislamiento Multi-Inquilino y Cifrado AES-256-GCM
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Implementamos controles técnicos y criptográficos estrictos para proteger la confidencialidad e integridad de la información:
            </p>
            <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-5 space-y-2.5 text-sm text-slate-700">
              <p>
                <strong>• Cifrado en reposo AES-256-GCM:</strong> todas las credenciales sensibles, llaves privadas de IA, secretos de pasarelas de pago y tokens de acceso de Meta (<code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded text-xs">waAccessToken</code>, <code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded text-xs">metaAppSecret</code>) se almacenan cifrados mediante el estándar criptográfico autenticado <strong>AES-256-GCM</strong>.
              </p>
              <p>
                <strong>• Aislamiento lógico multi-inquilino:</strong> cada organización opera en un espacio lógicamente aislado por identificador de inquilino (<code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded text-xs">organizationId</code>), garantizando que ningún usuario o caché de aplicación pueda acceder a conversaciones o métricas de otra empresa.
              </p>
              <p>
                <strong>• Transporte cifrado y verificación de webhooks:</strong> todas las comunicaciones viajan sobre HTTPS/TLS y cada webhook entrante de Meta es validado mediante firma criptográfica <strong>HMAC-SHA256</strong> (<code className="bg-white border border-slate-200 px-1.5 py-0.5 rounded text-xs">X-Hub-Signature-256</code>).
              </p>
            </div>
          </section>

          {/* Sección 5 (Crítica para Meta) */}
          <section className="space-y-3 bg-sky-50/70 border border-sky-200/80 rounded-2xl p-6">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <span>🗑️</span>
              <span>5. Instrucciones para la Eliminación de Datos de Usuario</span>
            </h2>
            <p className="text-sm leading-relaxed text-slate-700">
              De conformidad con las políticas de Meta Platform y las normativas de protección de datos, cualquier usuario final puede solicitar en cualquier momento la eliminación total y permanente de sus datos personales, contactos y conversaciones almacenadas en nuestra plataforma siguiendo cualquiera de estos mecanismos:
            </p>
            <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700 leading-relaxed">
              <li>
                <strong>Desde la configuración de tu cuenta de Facebook / Meta:</strong> ingresa a <em>Configuración y privacidad → Configuración → Apps y sitios web</em>, selecciona la aplicación vinculada y haz clic en <strong>&ldquo;Eliminar&rdquo;</strong>. Puedes generar una solicitud automatizada que invocará nuestro callback oficial (<code className="bg-white border border-sky-200 px-1.5 py-0.5 rounded text-xs">POST /api/public/meta/data-deletion</code>) y te entregará un código de confirmación verificable.
              </li>
              <li>
                <strong>Solicitud directa en línea:</strong> accede a nuestro{' '}
                <Link
                  to="/eliminacion-datos"
                  className="text-sky-700 font-bold underline hover:text-sky-900"
                >
                  Portal de Eliminación de Datos
                </Link>{' '}
                e ingresa tu número de teléfono de WhatsApp o correo electrónico para purgar tus registros de forma inmediata y obtener tu comprobante.
              </li>
              <li>
                <strong>Contacto directo por correo electrónico:</strong> escribe a{' '}
                <a
                  href="mailto:privacidad@massivemedia.io?subject=Solicitud%20de%20Eliminacion%20de%20Datos"
                  className="text-sky-700 font-bold underline hover:text-sky-900"
                >
                  privacidad@massivemedia.io
                </a>{' '}
                indicando tu número telefónico o usuario de Instagram; procesaremos la baja definitiva en un plazo máximo de 72 horas hábiles.
              </li>
            </ol>
          </section>
        </article>
      </main>

      {/* Footer Legal */}
      <footer className="border-t border-slate-200 bg-white py-6 px-4 text-center text-xs text-slate-500">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© {new Date().getFullYear()} Massive Media • Meta CRM Pro. Todos los derechos reservados.</span>
          <div className="flex items-center gap-4 font-semibold">
            <Link to="/privacidad" className="text-slate-900 underline">
              Política de Privacidad
            </Link>
            <Link to="/terminos" className="text-slate-600 hover:text-slate-900">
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

export default PrivacyPolicy;
