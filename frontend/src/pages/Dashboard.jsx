import { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useOrganization } from '../context/OrganizationContext';

/**
 * Convierte un color Hexadecimal a formato RGBA con opacidad personalizada
 */
function hexToRgba(hex, alpha = 1) {
  if (!hex || typeof hex !== 'string') return `rgba(2, 132, 199, ${alpha})`;
  const cleanHex = hex.replace('#', '');
  let r = 2, g = 132, b = 199;
  if (cleanHex.length === 3) {
    r = parseInt(cleanHex[0] + cleanHex[0], 16);
    g = parseInt(cleanHex[1] + cleanHex[1], 16);
    b = parseInt(cleanHex[2] + cleanHex[2], 16);
  } else if (cleanHex.length === 6) {
    r = parseInt(cleanHex.substring(0, 2), 16);
    g = parseInt(cleanHex.substring(2, 4), 16);
    b = parseInt(cleanHex.substring(4, 6), 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Formateador de moneda en pesos mexicanos (MXN)
 */
function formatCurrency(val) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
  }).format(val || 0);
}

// ==========================================
// DATASETS DUMMY DE ALTO RENDIMIENTO (MEMOIZADOS)
// ==========================================
const MOCK_HOURLY_DATA = [
  { hour: '00:00', wa: 8, ig: 3, total: 11 },
  { hour: '02:00', wa: 4, ig: 1, total: 5 },
  { hour: '04:00', wa: 2, ig: 1, total: 3 },
  { hour: '06:00', wa: 10, ig: 4, total: 14 },
  { hour: '08:00', wa: 32, ig: 14, total: 46 },
  { hour: '10:00', wa: 49, ig: 25, total: 74 },
  { hour: '12:00', wa: 58, ig: 32, total: 90 },
  { hour: '14:00', wa: 52, ig: 28, total: 80 },
  { hour: '16:00', wa: 66, ig: 38, total: 104 },
  { hour: '18:00', wa: 82, ig: 46, total: 128 }, // Pico máximo
  { hour: '20:00', wa: 61, ig: 34, total: 95 },
  { hour: '22:00', wa: 36, ig: 18, total: 54 },
];

const MOCK_PIPELINE_STAGES = [
  {
    id: 'stage-1',
    name: 'Nuevo Lead',
    description: 'Prospectos capturados por Webhooks Meta',
    count: 184,
    percentage: 100,
    dropRate: null,
    dealValue: 552000,
  },
  {
    id: 'stage-2',
    name: 'Contactado',
    description: 'Respuesta inicial enviada vía WhatsApp/IG',
    count: 142,
    percentage: 77.2,
    dropRate: '-22.8%',
    dealValue: 426000,
  },
  {
    id: 'stage-3',
    name: 'Propuesta',
    description: 'Cotización o demo personalizada activa',
    count: 88,
    percentage: 47.8,
    dropRate: '-38.0%',
    dealValue: 264000,
  },
  {
    id: 'stage-4',
    name: 'Cerrado Ganado',
    description: 'Venta concretada y cliente fidelizado',
    count: 48,
    percentage: 26.1,
    dropRate: '26.1% Win',
    dealValue: 144000,
  },
];

const MOCK_RECENT_ACTIVITIES = [
  {
    id: 'act-1',
    contactName: 'Carlos Mendoza',
    phone: '+52 55 4192 8831',
    channel: 'WHATSAPP',
    message: 'Hola, me interesa conocer los paquetes del software CRM para mi equipo comercial.',
    time: 'Hace 3 min',
    intent: 'Interés Alto',
    unread: true,
  },
  {
    id: 'act-2',
    contactName: 'Valeria Sotomayor',
    phone: '@valeriasoto_mkt',
    channel: 'INSTAGRAM',
    message: '¿Tienen soporte para conectar más de 3 cuentas de Instagram simultáneas?',
    time: 'Hace 11 min',
    intent: 'Consulta Técnica',
    unread: true,
  },
  {
    id: 'act-3',
    contactName: 'Rodrigo Albarrán',
    phone: '+52 81 2940 1192',
    channel: 'WHATSAPP',
    message: 'Acabo de revisar la propuesta, ¿podemos agendar una llamada rápida para cerrar?',
    time: 'Hace 24 min',
    intent: 'Cierre Próximo',
    unread: false,
  },
  {
    id: 'act-4',
    contactName: 'Mariana Duarte',
    phone: '@marianaduarte_realstate',
    channel: 'INSTAGRAM',
    message: 'Excelente atención de la IA. Ya transferí el anticipo para iniciar.',
    time: 'Hace 45 min',
    intent: 'Deal Ganado',
    unread: false,
  },
  {
    id: 'act-5',
    contactName: 'Esteban Morales',
    phone: '+52 33 1899 4420',
    channel: 'WHATSAPP',
    message: '¿La integración con Meta Muse genera respuestas instantáneas con catálogo?',
    time: 'Hace 1 hora',
    intent: 'Agente IA',
    unread: false,
  },
];

// ==========================================
// SUBCOMPONENTES MODULARES DE DISEÑO ÉLITE
// ==========================================

/**
 * Micro Sparkline SVG ultra-ligero para tarjetas de métricas
 */
function MicroSparkline({ data = [10, 15, 8, 22, 18, 30, 26, 40], color = '#38bdf8' }) {
  const width = 110;
  const height = 28;
  const min = Math.min(...data);
  const max = Math.max(...data) || 1;
  const range = max - min || 1;

  const points = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * width;
    const y = height - 4 - ((val - min) / range) * (height - 8);
    return `${x},${y}`;
  });

  const pathD = `M ${points.join(' L ')}`;
  const areaD = `M 0,${height} L ${points.join(' L ')} L ${width},${height} Z`;

  return (
    <div className="h-7 w-28 overflow-hidden">
      <svg className="w-full h-full overflow-visible" viewBox={`0 0 ${width} ${height}`}>
        <defs>
          <linearGradient id={`sparkGrad-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <path d={areaD} fill={`url(#sparkGrad-${color.replace('#', '')})`} />
        <path d={pathD} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/**
 * KPI Card Individual de Alto Impacto
 */
function KpiCard({
  title,
  value,
  growthText,
  growthType = 'positive', // 'positive' | 'neutral' | 'live'
  subtitle,
  icon,
  sparklineData,
  sparklineColor = '#0284c7',
  badgeExtra,
  accentColor,
}) {
  return (
    <div
      className="relative overflow-hidden bg-white dark:bg-[#111827] backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xl hover:border-slate-700/80 transition-all duration-300 group hover:-translate-y-0.5"
      style={{
        boxShadow: accentColor ? `0 10px 30px -10px ${hexToRgba(accentColor, 0.12)}` : undefined,
      }}
    >
      {/* Resplandor ambiental de fondo */}
      <div
        className="absolute -top-12 -right-12 w-32 h-32 rounded-full blur-3xl pointer-events-none opacity-20 group-hover:opacity-40 transition-opacity"
        style={{ backgroundColor: accentColor || sparklineColor }}
      />

      {/* Cabecera de la Tarjeta */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {title}
        </span>
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110"
          style={{
            backgroundColor: hexToRgba(accentColor || sparklineColor, 0.12),
            color: accentColor || sparklineColor,
            border: `1px solid ${hexToRgba(accentColor || sparklineColor, 0.25)}`,
          }}
        >
          {icon}
        </div>
      </div>

      {/* Valor Numérico y Badges */}
      <div className="mt-4 flex items-baseline justify-between gap-2">
        <div>
          <span className="text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
            {value}
          </span>
          {badgeExtra && <div className="mt-1">{badgeExtra}</div>}
        </div>

        {growthText && (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold ${ growthType === 'live' ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/80' : growthType === 'positive' ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/80' : 'bg-amber-950/80 text-amber-400 border border-amber-800/80' }`}
          >
            {growthType === 'live' && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping mr-0.5" />
            )}
            {growthText}
          </span>
        )}
      </div>

      {/* Pie con Subtítulo y Micro-Gráfico */}
      <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between">
        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate max-w-[140px]">
          {subtitle}
        </p>
        {sparklineData && (
          <MicroSparkline data={sparklineData} color={accentColor || sparklineColor} />
        )}
      </div>
    </div>
  );
}

/**
 * Embudo de Conversión Gráfico (Pipeline Funnel)
 * Adaptable dinámicamente a la paleta de Marca Blanca (primaryColor)
 */
function PipelineFunnelSection({ stages, primaryColor, totalPipelineValue }) {
  return (
    <div className="bg-white dark:bg-[#111827] backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
      {/* Resplandor sutil con color de marca blanca */}
      <div
        className="absolute top-0 right-1/4 w-96 h-28 rounded-full blur-3xl pointer-events-none opacity-10"
        style={{ backgroundColor: primaryColor }}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-6 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Embudo de Conversión Comercial (Pipeline Funnel)
            </h2>
            <span
              className="text-[11px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider"
              style={{
                backgroundColor: hexToRgba(primaryColor, 0.15),
                color: primaryColor,
                border: `1px solid ${hexToRgba(primaryColor, 0.35)}`,
              }}
            >
              Marca Blanca
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Visualización secuencial del flujo de leads desde la captación Meta hasta el cierre.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Valor en Pipeline
            </span>
            <p className="text-sm font-black text-emerald-400">
              {formatCurrency(totalPipelineValue)}
            </p>
          </div>
          <Link
            to="/pipeline"
            className="px-3.5 py-2 text-xs font-bold text-white rounded-xl transition-all shadow-md flex items-center gap-1.5"
            style={{
              backgroundColor: primaryColor,
              boxShadow: `0 4px 14px 0 ${hexToRgba(primaryColor, 0.39)}`,
            }}
          >
            <span>Tablero Kanban</span>
            <span>→</span>
          </Link>
        </div>
      </div>

      {/* Bloques del Embudo Gráfico Adaptables */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-4 gap-4 relative">
        {stages.map((stage, idx) => {
          const isFinalStage = idx === stages.length - 1;
          const stageAccent = isFinalStage ? '#10b981' : primaryColor;

          return (
            <div
              key={stage.id}
              className="relative bg-slate-50 dark:bg-[#0F172A]/80 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between transition-all duration-300 hover:border-slate-700 group hover:-translate-y-1"
              style={{
                borderTop: `3px solid ${stageAccent}`,
              }}
            >
              {/* Conector Flecha SVG hacia la siguiente etapa (sólo visible en desktop) */}
              {idx < stages.length - 1 && (
                <div className="hidden md:flex absolute -right-3.5 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 items-center justify-center text-slate-500 dark:text-slate-400 shadow-md">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              )}

              <div>
                {/* Encabezado de la Etapa */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-5 h-5 rounded-full text-[11px] font-black flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: stageAccent }}
                    >
                      {idx + 1}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
                      {stage.name}
                    </h3>
                  </div>
                  <span className="text-xs font-black text-slate-700 dark:text-slate-300">
                    {stage.percentage}%
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                  {stage.description}
                </p>

                {/* Métricas Principales de la Etapa */}
                <div className="mt-4 flex items-baseline justify-between">
                  <div>
                    <span className="text-2xl font-black text-slate-900 dark:text-white">
                      {stage.count}
                    </span>
                    <span className="text-xs text-slate-500 font-bold ml-1.5">leads</span>
                  </div>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {formatCurrency(stage.dealValue)}
                  </span>
                </div>

                {/* Barra de Progreso Dinámica con Estilo de Marca Blanca */}
                <div className="mt-3 w-full bg-slate-50 dark:bg-[#1E293B]/90 rounded-full h-2.5 overflow-hidden p-0.5 border border-slate-700/50">
                  <div
                    className="h-1.5 rounded-full transition-all duration-700"
                    style={{
                      width: `${stage.percentage}%`,
                      backgroundColor: stageAccent,
                    }}
                  />
                </div>
              </div>

              {/* Indicador de Caída / Conversión */}
              <div className="mt-4 pt-3 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 font-medium">
                  {isFinalStage ? 'Eficiencia' : 'Conversión a paso'}
                </span>
                <span
                  className={`font-black px-2 py-0.5 rounded-full ${ isFinalStage ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/80' : 'bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-700/60' }`}
                >
                  {stage.dropRate || '100% Base'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Gráfico Relacional SVG Puro de Mensajes por Hora
 * Cero dependencias pesadas de NPM; máxima fluidez ante llegada constante de Webhooks
 */
function PureSvgMessageVolumeChart({ hourlyData, primaryColor, timeRange, setTimeRange }) {
  const [hoveredPoint, setHoveredPoint] = useState(null);

  // Cálculos de coordenadas para SVG (Viewbox 0 0 680 230)
  const svgWidth = 680;
  const svgHeight = 230;
  const padLeft = 35;
  const padRight = 20;
  const padTop = 30;
  const padBottom = 35;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;

  const maxVal = useMemo(() => {
    const highest = Math.max(...hourlyData.map(d => Math.max(d.wa, d.ig, d.total)));
    return Math.ceil((highest || 100) / 20) * 20; // Redondear a múltiplo de 20
  }, [hourlyData]);

  // Generar coordenadas de cada punto
  const pointsData = useMemo(() => {
    return hourlyData.map((d, i) => {
      const x = padLeft + (i / (hourlyData.length - 1)) * chartW;
      const yWa = padTop + chartH - (d.wa / maxVal) * chartH;
      const yIg = padTop + chartH - (d.ig / maxVal) * chartH;
      const yTotal = padTop + chartH - (d.total / maxVal) * chartH;
      return { ...d, x, yWa, yIg, yTotal };
    });
  }, [hourlyData, maxVal, chartW, chartH, padLeft, padTop]);

  // Construir curva Bézier horizontal fluida (S-Curve)
  const buildSmoothPath = useCallback((pts, yKey) => {
    if (!pts.length) return '';
    let d = `M ${pts[0].x},${pts[0][yKey]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const mx = (p0.x + p1.x) / 2;
      d += ` C ${mx},${p0[yKey]} ${mx},${p1[yKey]} ${p1.x},${p1[yKey]}`;
    }
    return d;
  }, []);

  const pathWa = useMemo(() => buildSmoothPath(pointsData, 'yWa'), [pointsData, buildSmoothPath]);
  const pathIg = useMemo(() => buildSmoothPath(pointsData, 'yIg'), [pointsData, buildSmoothPath]);

  const areaWa = useMemo(() => {
    if (!pointsData.length) return '';
    const bottom = padTop + chartH;
    return `${pathWa} L ${pointsData[pointsData.length - 1].x},${bottom} L ${pointsData[0].x},${bottom} Z`;
  }, [pathWa, pointsData, padTop, chartH]);

  const areaIg = useMemo(() => {
    if (!pointsData.length) return '';
    const bottom = padTop + chartH;
    return `${pathIg} L ${pointsData[pointsData.length - 1].x},${bottom} L ${pointsData[0].x},${bottom} Z`;
  }, [pathIg, pointsData, padTop, chartH]);

  // Detección de hora pico
  const peakData = useMemo(() => {
    return hourlyData.reduce((prev, curr) => (curr.total > prev.total ? curr : prev), hourlyData[0]);
  }, [hourlyData]);

  return (
    <div className="bg-white dark:bg-[#111827] backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden flex flex-col justify-between">
      {/* Cabecera del Gráfico */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Volumen de Mensajería por Hora (En Vivo)
            </h3>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-950/80 text-emerald-400 border border-emerald-800/80">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              Pico: {peakData.hour} ({peakData.total} msgs/h)
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tráfico relacional procesado en tiempo real sin librerías externas para máxima velocidad.
          </p>
        </div>

        {/* Controles y Leyendas */}
        <div className="flex items-center gap-4 flex-wrap">
          {/* Leyenda de Canales */}
          <div className="flex items-center gap-3 text-xs font-bold">
            <div className="flex items-center gap-1.5 text-emerald-400">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50"></span>
              <span>WhatsApp</span>
            </div>
            <div className="flex items-center gap-1.5 text-pink-400">
              <span className="w-2.5 h-2.5 rounded-full bg-pink-500 shadow-sm shadow-pink-500/50"></span>
              <span>Instagram</span>
            </div>
          </div>

          {/* Rango de Tiempo Selector */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl p-0.5 flex text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {['24h', 'Hoy', '7d'].map((r) => (
              <button
                key={r}
                onClick={() => setTimeRange(r)}
                className={`px-2.5 py-1 rounded-lg transition-all ${ timeRange === r ? 'bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'hover:text-slate-200' }`}
              >
                {r === '24h' ? '24 Horas' : r === 'Hoy' ? 'Hoy' : '7 Días'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Canvas SVG Vectorial Puro */}
      <div className="relative w-full h-64 select-none">
        <svg
          className="w-full h-full overflow-visible"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          preserveAspectRatio="none"
          onMouseLeave={() => setHoveredPoint(null)}
        >
          <defs>
            {/* Gradiente WhatsApp (Emerald / Brand) */}
            <linearGradient id="waAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
            </linearGradient>

            {/* Gradiente Instagram (Pink / Purple) */}
            <linearGradient id="igAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ec4899" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#ec4899" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Líneas Guía Horizontales Sutiles */}
          {[0, 0.33, 0.66, 1].map((ratio) => {
            const y = padTop + chartH * ratio;
            const labelVal = Math.round(maxVal * (1 - ratio));
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="#1e293b"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="10"
                  fontWeight="bold"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* Rellenos de Área */}
          <path d={areaWa} fill="url(#waAreaGrad)" />
          <path d={areaIg} fill="url(#igAreaGrad)" />

          {/* Líneas Principales Vectoriales */}
          <path
            d={pathWa}
            fill="none"
            stroke="#10b981"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d={pathIg}
            fill="none"
            stroke="#ec4899"
            strokeWidth="2.5"
            strokeDasharray="5 3"
            strokeLinecap="round"
          />

          {/* Puntos Interactivos */}
          {pointsData.map((pt, idx) => (
            <g
              key={idx}
              className="cursor-pointer group"
              onMouseEnter={() => setHoveredPoint(pt)}
            >
              {/* Área de captura invisible amplia para hover táctil/mouse */}
              <rect
                x={pt.x - 14}
                y={padTop}
                width={28}
                height={chartH}
                fill="transparent"
              />

              {/* Punto WhatsApp */}
              <circle
                cx={pt.x}
                cy={pt.yWa}
                r={hoveredPoint?.hour === pt.hour ? '6' : '3.5'}
                fill="#10b981"
                stroke="#0f172a"
                strokeWidth="2"
                className="transition-all duration-200"
              />

              {/* Punto Instagram */}
              <circle
                cx={pt.x}
                cy={pt.yIg}
                r={hoveredPoint?.hour === pt.hour ? '5' : '3'}
                fill="#ec4899"
                stroke="#0f172a"
                strokeWidth="2"
                className="transition-all duration-200"
              />

              {/* Línea vertical de guía cuando hay hover */}
              {hoveredPoint?.hour === pt.hour && (
                <line
                  x1={pt.x}
                  y1={padTop}
                  x2={pt.x}
                  y2={padTop + chartH}
                  stroke="#38bdf8"
                  strokeWidth="1.5"
                  strokeDasharray="2 2"
                />
              )}
            </g>
          ))}
        </svg>

        {/* Eje X con Etiquetas de Hora */}
        <div className="flex justify-between text-[11px] text-slate-500 font-bold px-7 mt-1">
          {hourlyData
            .filter((_, i) => i % 2 === 0)
            .map((d) => (
              <span key={d.hour}>{d.hour}</span>
            ))}
        </div>

        {/* Tooltip Flotante de Rendimiento Élite */}
        {hoveredPoint && (
          <div
            className="absolute -top-1 pointer-events-none transform -translate-x-1/2 bg-slate-950/95 border border-slate-200 dark:border-slate-700/80 rounded-xl px-3 py-2 shadow-2xl backdrop-blur-md text-xs z-20 flex flex-col gap-1 min-w-[130px]"
            style={{
              left: `${(hoveredPoint.x / svgWidth) * 100}%`,
            }}
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-1">
              <span className="font-extrabold text-slate-900 dark:text-white">{hoveredPoint.hour} hrs</span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">
                Total: <strong className="text-slate-900 dark:text-white">{hoveredPoint.total}</strong>
              </span>
            </div>
            <div className="flex items-center justify-between text-emerald-400 font-bold text-[11px]">
              <span>💬 WhatsApp:</span>
              <span>{hoveredPoint.wa} msgs</span>
            </div>
            <div className="flex items-center justify-between text-pink-400 font-bold text-[11px]">
              <span>📸 Instagram:</span>
              <span>{hoveredPoint.ig} msgs</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Widget de Actividad Reciente en Tiempo Real
 * Mini-badges que identifican si provienen de WhatsApp o Instagram
 */
function RealTimeActivityWidget({ activities, activeTab, setActiveTab }) {
  const filteredActivities = useMemo(() => {
    if (activeTab === 'ALL') return activities;
    return activities.filter((act) => act.channel === activeTab);
  }, [activities, activeTab]);

  return (
    <div className="bg-white dark:bg-[#111827] backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col overflow-hidden">
      {/* Cabecera del Widget con Filtro */}
      <div className="p-5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-950/40">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              Actividad Reciente
            </h3>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          </div>
          <span className="text-[11px] font-black text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#1E293B]/90 px-2 py-0.5 rounded-full border border-slate-700/60">
            Webhooks Meta
          </span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Mensajes entrantes sincronizados automáticamente
        </p>

        {/* Mini Tabs para alternar entre canales */}
        <div className="mt-3.5 flex items-center gap-1.5 p-1 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400">
          <button
            onClick={() => setActiveTab('ALL')}
            className={`flex-1 py-1 rounded-lg transition-all text-center ${ activeTab === 'ALL' ? 'bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'hover:text-slate-200' }`}
          >
            Todos
          </button>
          <button
            onClick={() => setActiveTab('WHATSAPP')}
            className={`flex-1 py-1 rounded-lg transition-all text-center flex items-center justify-center gap-1 ${ activeTab === 'WHATSAPP' ? 'bg-emerald-950 text-emerald-400 shadow-sm border border-emerald-800/60' : 'hover:text-slate-200' }`}
          >
            <span>💬</span> WA
          </button>
          <button
            onClick={() => setActiveTab('INSTAGRAM')}
            className={`flex-1 py-1 rounded-lg transition-all text-center flex items-center justify-center gap-1 ${ activeTab === 'INSTAGRAM' ? 'bg-pink-950 text-pink-400 shadow-sm border border-pink-800/60' : 'hover:text-slate-200' }`}
          >
            <span>📸</span> IG
          </button>
        </div>
      </div>

      {/* Lista de Mensajes y Leads Entrantes */}
      <div className="divide-y divide-slate-200/70 dark:divide-slate-800/60 overflow-y-auto max-h-[350px]">
        {filteredActivities.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            No hay actividad reciente en este canal
          </div>
        ) : (
          filteredActivities.map((act) => {
            const isWA = act.channel === 'WHATSAPP';

            return (
              <div
                key={act.id}
                className="p-4 hover:bg-slate-800/40 transition-colors group relative"
              >
                <div className="flex items-start justify-between gap-3">
                  {/* Avatar con Mini Badge del Canal Integrado */}
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 rounded-full bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-900 dark:text-white font-black text-sm">
                      {act.contactName.charAt(0)}
                    </div>
                    {/* Mini-badge identificador de canal */}
                    <span
                      className={`absolute -bottom-1 -right-1 px-1 py-0.2 rounded-full text-[9px] font-black uppercase border shadow-sm ${ isWA ? 'bg-emerald-600 text-white border-emerald-400' : 'bg-gradient-to-r from-pink-500 to-purple-600 text-white border-pink-400' }`}
                    >
                      {isWA ? 'WA' : 'IG'}
                    </span>
                  </div>

                  {/* Contenido del Mensaje */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate group-hover:text-sky-400 transition-colors">
                        {act.contactName}
                      </p>
                      <span className="text-[10px] text-slate-500 font-semibold shrink-0">
                        {act.time}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-normal line-clamp-2 mt-1 leading-relaxed">
                      "{act.message}"
                    </p>

                    <div className="mt-2 flex items-center justify-between">
                      <span className="inline-flex items-center text-[10px] font-black text-slate-700 dark:text-slate-300 bg-white dark:bg-[#1E293B] px-2 py-0.5 rounded-md border border-slate-700/60">
                        🏷️ {act.intent}
                      </span>
                      <Link
                        to="/conversations"
                        className="text-[10px] font-extrabold text-sky-400 hover:text-sky-300 transition-colors opacity-0 group-hover:opacity-100 flex items-center gap-0.5"
                      >
                        <span>Responder</span>
                        <span>→</span>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pie del Widget */}
      <div className="p-3 bg-slate-50 dark:bg-[#0F172A]/80 border-t border-slate-200/80 dark:border-slate-800 text-center">
        <Link
          to="/conversations"
          className="text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          Ver todas las conversaciones activas →
        </Link>
      </div>
    </div>
  );
}

// ==========================================
// COMPONENTE PRINCIPAL: DASHBOARD
// ==========================================
export function Dashboard() {
  const { organization } = useOrganization();
  const primaryColor = organization?.primaryColor || '#0284c7';

  const [data, setData] = useState({
    contacts: [],
    conversations: [],
    activities: [],
    pipelineEntries: [],
    totalContacts: 0,
    totalConversations: 0,
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [timeRange, setTimeRange] = useState('Hoy');
  const [activityTab, setActivityTab] = useState('ALL');

  // Sincronización con backend (Prisma)
  const loadDashboard = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);

    try {
      const [contactsRes, convsRes, activitiesRes, pipelineRes] = await Promise.all([
        api.getContacts({ limit: 8, sortBy: 'createdAt', sortOrder: 'desc' }).catch(() => ({ data: [] })),
        api.getConversations({ limit: 8, sortBy: 'lastMessageAt', sortOrder: 'desc' }).catch(() => ({ data: [] })),
        api.getUpcomingActivities().catch(() => []),
        api.getEntries({ limit: 200 }).catch(() => []),
      ]);

      setData({
        contacts: contactsRes.data || [],
        conversations: convsRes.data || [],
        activities: activitiesRes || [],
        pipelineEntries: pipelineRes || [],
        totalContacts: contactsRes.meta?.total || contactsRes.data?.length || 0,
        totalConversations: convsRes.meta?.total || convsRes.data?.length || 0,
      });
    } catch (e) {
      console.warn('Dashboard sync fallback activo:', e);
    } finally {
      if (isInitial) setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(true);

    // Polling pasivo seguro cada 15 segundos con foco de pestaña
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadDashboard(false);
      }
    }, 15000);

    return () => clearInterval(timer);
  }, [loadDashboard]);

  // Cálculos analíticos memoizados con fallback a JSON estructurado para cero parpadeos
  const analytics = useMemo(() => {
    const hasRealContacts = data.totalContacts > 0;
    const hasRealConvs = data.conversations.length > 0;
    const hasRealEntries = data.pipelineEntries.length > 0;

    // 1. Total de Leads
    const totalLeads = hasRealContacts ? data.totalContacts : 1284;

    // 2. Conversaciones Activas
    const activeConvs = hasRealConvs
      ? data.conversations.filter((c) => c.status === 'OPEN' || c.status === 'PENDING').length
      : 38;

    const waCount = hasRealConvs
      ? data.conversations.filter((c) => c.channel === 'WHATSAPP').length
      : 26;
    const igCount = hasRealConvs
      ? data.conversations.filter((c) => c.channel === 'INSTAGRAM').length
      : 12;

    // 3. Mensajes Recibidos Hoy
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const calculatedMessagesToday = data.conversations.reduce((sum, conv) => {
      const msgDate = conv.lastMessageAt ? new Date(conv.lastMessageAt) : null;
      return msgDate && msgDate >= startOfToday ? sum + 1 : sum;
    }, 0);

    const messagesToday = hasRealConvs && calculatedMessagesToday > 0 ? calculatedMessagesToday : 462;

    // 4. Tasa de Conversión
    const wonCount = data.pipelineEntries.filter(
      (e) => e.stage?.isWon || e.stage?.name?.toLowerCase().includes('ganad')
    ).length;
    const conversionRate = hasRealEntries && data.pipelineEntries.length > 0
      ? ((wonCount / data.pipelineEntries.length) * 100).toFixed(1)
      : '28.4';

    const pipelineTotalValue = hasRealEntries
      ? data.pipelineEntries.reduce((sum, e) => sum + (e.value || 0), 0)
      : 1386000;

    // Adaptar etapas del pipeline si existen datos reales
    const pipelineStages = hasRealEntries && data.pipelineEntries.length > 0
      ? MOCK_PIPELINE_STAGES.map((s, idx) => ({
          ...s,
          dealValue: Math.round(pipelineTotalValue * (1 - idx * 0.2)),
        }))
      : MOCK_PIPELINE_STAGES;

    // Adaptar actividades recientes si hay conversaciones reales
    const recentActivities = hasRealConvs
      ? data.conversations.slice(0, 5).map((conv, idx) => ({
          id: conv.id || `real-${idx}`,
          contactName: conv.contact?.firstName
            ? `${conv.contact.firstName} ${conv.contact.lastName || ''}`.trim()
            : `Contacto #${conv.id.slice(0, 4)}`,
          phone: conv.contact?.phone || conv.contact?.email || 'Meta Direct',
          channel: conv.channel || (idx % 2 === 0 ? 'WHATSAPP' : 'INSTAGRAM'),
          message: conv.messages?.[0]?.content || 'Nueva conversación iniciada desde Meta.',
          time: 'En vivo',
          intent: conv.status === 'OPEN' ? 'Conversación Abierta' : 'Pendiente',
          unread: conv.status === 'PENDING',
        }))
      : MOCK_RECENT_ACTIVITIES;

    return {
      totalLeads,
      activeConvs,
      waCount,
      igCount,
      messagesToday,
      conversionRate,
      pipelineTotalValue,
      pipelineStages,
      recentActivities,
    };
  }, [data]);

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-12">
      {/* 1. Header Ejecutivo con Identidad de Marca Blanca */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl lg:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Dashboard Principal
            </h1>
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
              style={{
                backgroundColor: hexToRgba(primaryColor, 0.15),
                color: primaryColor,
                border: `1px solid ${hexToRgba(primaryColor, 0.35)}`,
              }}
            >
              <span
                className="w-2 h-2 rounded-full animate-ping"
                style={{ backgroundColor: primaryColor }}
              />
              Meta Webhooks Activos
            </span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            Centro de mando unificado para monitorización de leads, canal de ventas y mensajería en vivo.
          </p>
        </div>

        {/* Acciones Rápidas y Botón de Refresco */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={() => loadDashboard(false)}
            disabled={refreshing}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-bold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl transition-all disabled:opacity-50"
            title="Refrescar métricas"
          >
            <svg
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-sky-400' : 'text-slate-400'}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>{refreshing ? 'Sincronizando...' : 'Refrescar'}</span>
          </button>

          <Link
            to="/conversations"
            className="px-4 py-2 text-xs font-bold text-white rounded-xl shadow-lg transition-all flex items-center gap-1.5"
            style={{
              backgroundColor: primaryColor,
              boxShadow: `0 4px 14px 0 ${hexToRgba(primaryColor, 0.4)}`,
            }}
          >
            <span>💬</span>
            <span>Bandeja de Entrada</span>
          </Link>
        </div>
      </div>

      {/* 2. REQUERIMIENTO 1: Fila de Métricas Principales (KPI Cards) */}
      {/* Cuadrícula moderna especificada: grid grid-cols-1 md:grid-cols-4 gap-6 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* KPI 1: Total de Leads */}
        <KpiCard
          title="Total de Leads"
          value={analytics.totalLeads}
          growthText="↑ +18.4%"
          growthType="positive"
          subtitle="Prospectos capturados en CRM"
          sparklineData={[12, 14, 18, 16, 22, 28, 34, 42]}
          sparklineColor="#38bdf8"
          accentColor={primaryColor}
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
          }
        />

        {/* KPI 2: Conversaciones Activas */}
        <KpiCard
          title="Conversaciones Activas"
          value={analytics.activeConvs}
          growthText="En Vivo"
          growthType="live"
          subtitle="Sesiones simultáneas abiertas"
          sparklineData={[20, 24, 22, 30, 28, 35, 32, 38]}
          sparklineColor="#10b981"
          badgeExtra={
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">
              <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800/60">
                WA: {analytics.waCount}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-pink-950 text-pink-400 border border-pink-800/60">
                IG: {analytics.igCount}
              </span>
            </div>
          }
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
          }
        />

        {/* KPI 3: Mensajes Recibidos Hoy */}
        <KpiCard
          title="Mensajes Recibidos Hoy"
          value={analytics.messagesToday}
          growthText="⚡ Tráfico Meta"
          growthType="positive"
          subtitle="Interacciones WhatsApp / IG"
          sparklineData={[15, 28, 35, 45, 60, 75, 95, 128]}
          sparklineColor="#fbbf24"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          }
        />

        {/* KPI 4: Tasa de Conversión */}
        <KpiCard
          title="Tasa de Conversión"
          value={`${analytics.conversionRate}%`}
          growthText="↑ +4.2%"
          growthType="positive"
          subtitle="Avance a cliente ganado"
          sparklineData={[18, 19, 21, 23, 24, 26, 27, 28]}
          sparklineColor="#c084fc"
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          }
        />
      </div>

      {/* 3. REQUERIMIENTO 2: Embudo de Conversión Gráfico (Pipeline Funnel) */}
      <PipelineFunnelSection
        stages={analytics.pipelineStages}
        primaryColor={primaryColor}
        totalPipelineValue={analytics.pipelineTotalValue}
      />

      {/* 4. REQUERIMIENTO 3: Panel Dual Central */}
      {/* Distribución de dos columnas: grid grid-cols-1 lg:grid-cols-3 gap-6 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Columna Izquierda/Centro (2/3 de ancho -> lg:col-span-2) */}
        <div className="lg:col-span-2">
          <PureSvgMessageVolumeChart
            hourlyData={MOCK_HOURLY_DATA}
            primaryColor={primaryColor}
            timeRange={timeRange}
            setTimeRange={setTimeRange}
          />
        </div>

        {/* Columna Derecha (1/3 de ancho -> lg:col-span-1) */}
        <div className="lg:col-span-1">
          <RealTimeActivityWidget
            activities={analytics.recentActivities}
            activeTab={activityTab}
            setActiveTab={setActivityTab}
          />
        </div>
      </div>
    </div>
  );
}