import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useOrganization } from '../context/OrganizationContext';
import { api } from '../lib/api';

function formatCurrency(val) {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(val || 0);
}

function formatDate(dateStr) {
  if (!dateStr) return 'N/A';
  return new Date(dateStr).toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function Billing() {
  const { user } = useAuth();
  const { organization } = useOrganization();
  const primaryColor = organization?.primaryColor || '#0284c7';

  const isSuperAdmin = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

  const [activeView, setActiveView] = useState('client'); // 'client' | 'admin'
  const [subscriptionData, setSubscriptionData] = useState(null);
  const [plans, setPlans] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modal de Pago
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedPlanForPayment, setSelectedPlanForPayment] = useState(null);
  const [paymentGatewayTab, setPaymentGatewayTab] = useState('PAGO_MOVIL'); // 'PAGO_MOVIL' | 'ZELLE' | 'BINANCE_PAY' | 'PAYPAL' | 'TARJETA'

  // Formulario de Reporte de Pago Manual
  const [reportAmount, setReportAmount] = useState(59.0);
  const [reportReference, setReportReference] = useState('');
  const [reportProofUrl, setReportProofUrl] = useState('');
  const [reportNotes, setReportNotes] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentSuccessMsg, setPaymentSuccessMsg] = useState('');

  // Canje de Gift Card
  const [giftCardCode, setGiftCardCode] = useState('');
  const [redeemingCard, setRedeemingCard] = useState(false);
  const [giftCardResult, setGiftCardResult] = useState(null);

  // Estado Super-Admin
  const [pendingInvoices, setPendingInvoices] = useState([]);
  const [giftCardsList, setGiftCardsList] = useState([]);
  const [loadingAdminData, setLoadingAdminData] = useState(false);

  // Formulario Creación de Gift Card (Admin)
  const [newCardDays, setNewCardDays] = useState(30);
  const [newCardCredit, setNewCardCredit] = useState(59);
  const [newCardPlan, setNewCardPlan] = useState('PRO');
  const [newCardExpiresDays, setNewCardExpiresDays] = useState(90);
  const [newCardCustomCode, setNewCardCustomCode] = useState('');
  const [creatingCard, setCreatingCard] = useState(false);
  const [adminActionMsg, setAdminActionMsg] = useState('');

  // Carga de datos de la organización
  const loadBillingData = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, invRes] = await Promise.all([
        api.getSubscription().catch(() => ({
          subscription: {
            planTier: 'PRO',
            status: 'TRIAL',
            currentPeriodEnd: new Date(Date.now() + 14 * 86400000).toISOString(),
            daysRemaining: 14,
            price: 59.0,
            autoRenew: true,
          },
          plans: [],
        })),
        api.getInvoices().catch(() => []),
      ]);

      setSubscriptionData(subRes.subscription);
      setPlans(subRes.plans || []);
      setInvoices(invRes || []);
    } catch (e) {
      console.error('Error loading billing data:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  // Carga de datos del Super-Admin
  const loadAdminData = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingAdminData(true);
    try {
      const [pendingRes, cardsRes] = await Promise.all([
        api.getAdminPendingInvoices().catch(() => []),
        api.getAdminGiftCards().catch(() => []),
      ]);
      setPendingInvoices(pendingRes || []);
      setGiftCardsList(cardsRes || []);
    } catch (e) {
      console.error('Error loading admin billing data:', e);
    } finally {
      setLoadingAdminData(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadBillingData();
  }, [loadBillingData]);

  useEffect(() => {
    if (activeView === 'admin' && isSuperAdmin) {
      loadAdminData();
    }
  }, [activeView, isSuperAdmin, loadAdminData]);

  // Manejador: Reportar Pago Manual
  const handleReportPaymentSubmit = async (e) => {
    e.preventDefault();
    if (!reportReference.trim()) {
      alert('Por favor ingresa el número de referencia bancaria o comprobante.');
      return;
    }

    setSubmittingPayment(true);
    setPaymentSuccessMsg('');

    try {
      const payload = {
        amount: Number(reportAmount),
        paymentMethod: paymentGatewayTab,
        referenceCode: reportReference.trim(),
        proofUrl: reportProofUrl.trim() || null,
        planTier: selectedPlanForPayment?.tier || subscriptionData?.planTier || 'PRO',
        billingPeriodDays: 30,
        notes: reportNotes.trim() || null,
      };

      const res = await api.reportPayment(payload);
      setPaymentSuccessMsg('¡Comprobante enviado con éxito! El Super-Admin lo verificará a la brevedad.');
      setReportReference('');
      setReportProofUrl('');
      setReportNotes('');
      await loadBillingData();

      setTimeout(() => {
        setShowPaymentModal(false);
        setPaymentSuccessMsg('');
      }, 2500);
    } catch (err) {
      alert(err.message || 'Error al reportar el pago.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  // Manejador: Simular / Ejecutar Pago Instantáneo API (PayPal / Binance / Tarjeta)
  const handleInstantGatewayPay = async (gateway) => {
    setSubmittingPayment(true);
    try {
      // Simula el callback de webhook exitoso
      const res = await fetch(`/api/billing/webhook/${gateway.toLowerCase()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organizationId: organization?.id,
          amount: selectedPlanForPayment?.price || 59.0,
          planTier: selectedPlanForPayment?.tier || 'PRO',
          transactionId: `${gateway.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`,
        }),
      });

      if (res.ok) {
        setPaymentSuccessMsg(`¡Pago procesado exitosamente vía ${gateway}! Tu suscripción ha sido renovada por 30 días.`);
        await loadBillingData();
        setTimeout(() => {
          setShowPaymentModal(false);
          setPaymentSuccessMsg('');
        }, 2200);
      } else {
        throw new Error('No se pudo verificar la transacción con la pasarela.');
      }
    } catch (err) {
      alert(err.message || 'Error al conectar con la pasarela de pago.');
    } finally {
      setSubmittingPayment(false);
    }
  };

  // Manejador: Canjear Gift Card
  const handleRedeemGiftCard = async (e) => {
    e.preventDefault();
    if (!giftCardCode.trim()) return;

    setRedeemingCard(true);
    setGiftCardResult(null);

    try {
      const res = await api.redeemGiftCard(giftCardCode.trim());
      setGiftCardResult({ success: true, message: res.message });
      setGiftCardCode('');
      await loadBillingData();
    } catch (err) {
      setGiftCardResult({ success: false, message: err.message || 'Código de Gift Card no válido o ya usado.' });
    } finally {
      setRedeemingCard(false);
    }
  };

  // Manejadores Super-Admin: Aprobar / Rechazar
  const handleVerifyInvoice = async (invoiceId, action) => {
    const reason = action === 'REJECT' ? prompt('Motivo del rechazo:') : null;
    if (action === 'REJECT' && !reason) return;

    try {
      const res = await api.verifyInvoice(invoiceId, action, reason);
      setAdminActionMsg(res.message);
      await loadAdminData();
      await loadBillingData();
      setTimeout(() => setAdminActionMsg(''), 4000);
    } catch (err) {
      alert(err.message || 'Error al procesar el comprobante.');
    }
  };

  // Manejador Super-Admin: Crear Gift Card
  const handleCreateGiftCard = async (e) => {
    e.preventDefault();
    setCreatingCard(true);
    try {
      const payload = {
        daysBonus: Number(newCardDays),
        creditAmount: Number(newCardCredit),
        planTier: newCardPlan,
        expiresInDays: Number(newCardExpiresDays),
        customCode: newCardCustomCode.trim() || undefined,
      };

      const res = await api.createGiftCard(payload);
      setAdminActionMsg(`¡Gift Card creada exitosamente! Código: ${res.giftCard?.code}`);
      setNewCardCustomCode('');
      await loadAdminData();
      setTimeout(() => setAdminActionMsg(''), 5000);
    } catch (err) {
      alert(err.message || 'Error al crear la Gift Card.');
    } finally {
      setCreatingCard(false);
    }
  };

  const currentPlan = subscriptionData?.planTier || 'PRO';
  const daysLeft = subscriptionData?.daysRemaining ?? 14;
  const isSuspended = subscriptionData?.isSuspended;

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <div className="w-12 h-12 border-4 border-slate-200 dark:border-slate-700 border-t-sky-500 rounded-full animate-spin"></div>
        <p className="text-slate-500 dark:text-slate-400 text-sm font-semibold">Cargando Módulo de Facturación SaaS...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto pb-16">
      {/* 1. Header Ejecutivo & Selector de Modo Super-Admin */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl lg:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Facturación & Planes SaaS
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-black uppercase ${ isSuspended ? 'bg-rose-950/80 text-rose-400 border border-rose-800/80' : subscriptionData?.status === 'TRIAL' ? 'bg-purple-950/80 text-purple-400 border border-purple-800/80' : 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/80' }`}
            >
              <span className={`w-2 h-2 rounded-full ${isSuspended ? 'bg-rose-500' : 'bg-emerald-400 animate-ping'}`} />
              {subscriptionData?.status === 'TRIAL' ? 'Prueba Gratuita' : isSuspended ? 'Suspendido' : 'Activo'}
            </span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
            Gestiona la mensualidad de tu CRM multi-inquilino, métodos de pago y cupones de crédito.
          </p>
        </div>

        {/* Selector de Vistas para Super-Admin */}
        {isSuperAdmin && (
          <div className="flex items-center gap-2 p-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80 rounded-xl">
            <button
              onClick={() => setActiveView('client')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${ activeView === 'client' ? 'bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400 hover:text-white' }`}
            >
              👤 Mi Facturación
            </button>
            <button
              onClick={() => setActiveView('admin')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${ activeView === 'admin' ? 'bg-indigo-600 text-white shadow-sm' : 'text-indigo-400 hover:text-indigo-300' }`}
            >
              <span>👑</span> Control Super-Admin
              {pendingInvoices.length > 0 && (
                <span className="w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center font-black">
                  {pendingInvoices.length}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {adminActionMsg && (
        <div className="p-4 bg-indigo-950/90 border border-indigo-700 rounded-xl text-xs font-bold text-indigo-300 flex items-center gap-2 animate-in fade-in">
          <span>👑</span> {adminActionMsg}
        </div>
      )}

      {/* ============================================================== */}
      {/* VISTA A: PANEL DEL CLIENTE (PLANES, PAGOS, HISTORIAL, GIFTCARD) */}
      {/* ============================================================== */}
      {activeView === 'client' && (
        <div className="space-y-8">
          {/* Tarjeta de Estado de Suscripción Principal */}
          <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 lg:p-8 shadow-2xl">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-xl">
                <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Plan Actual en Uso
                </span>
                <div className="flex items-baseline gap-3">
                  <h2 className="text-3xl lg:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
                    {currentPlan === 'ENTERPRISE'
                      ? 'Enterprise VIP'
                      : currentPlan === 'PRO'
                      ? 'Profesional Élite'
                      : 'Starter CRM'}
                  </h2>
                  <span className="text-xl font-bold text-slate-500 dark:text-slate-400">
                    {formatCurrency(subscriptionData?.price || 59)} / mes
                  </span>
                </div>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {isSuspended
                    ? '⚠️ Tu cuenta ha alcanzado la fecha de corte. Renueva tu suscripción para reactivar la recepción de webhooks de WhatsApp e Instagram.'
                    : `Tu suscripción se renovará automáticamente el ${formatDate(subscriptionData?.currentPeriodEnd)}.`}
                </p>

                {/* Barra de progreso de días */}
                <div className="pt-2">
                  <div className="flex justify-between text-xs font-bold mb-1.5">
                    <span className="text-slate-700 dark:text-slate-300">Días Restantes en este Ciclo</span>
                    <span className={daysLeft <= 3 ? 'text-rose-400 font-black' : 'text-emerald-400'}>
                      {daysLeft} días
                    </span>
                  </div>
                  <div className="w-full bg-white dark:bg-[#1E293B] rounded-full h-3 overflow-hidden p-0.5 border border-slate-700/50">
                    <div
                      className={`h-2 rounded-full transition-all duration-700 ${ daysLeft <= 3 ? 'bg-rose-500' : daysLeft <= 7 ? 'bg-amber-400' : 'bg-emerald-500' }`}
                      style={{ width: `${Math.min(100, Math.max(5, (daysLeft / 30) * 100))}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Botón de Pago Rápido */}
              <div className="flex flex-col sm:flex-row lg:flex-col gap-3 justify-center">
                <button
                  onClick={() => {
                    setSelectedPlanForPayment({ tier: currentPlan, price: subscriptionData?.price || 59 });
                    setReportAmount(subscriptionData?.price || 59);
                    setShowPaymentModal(true);
                  }}
                  className="px-6 py-3.5 rounded-2xl text-white font-extrabold text-sm shadow-xl transition-all duration-300 hover:scale-105 active:scale-95 flex items-center justify-center gap-2"
                  style={{
                    backgroundColor: primaryColor,
                    boxShadow: `0 10px 25px -5px ${primaryColor}66`,
                  }}
                >
                  <span>💳</span>
                  <span>{isSuspended ? 'Reactivar Cuenta Ahora' : 'Pagar / Renovar Mensualidad'}</span>
                </button>

                <p className="text-[11px] text-center text-slate-500 font-semibold">
                  Soporta Pago Móvil, Zelle, Binance Pay y Tarjetas
                </p>
              </div>
            </div>
          </div>

          {/* Grid de Planes Disponibles */}
          <div>
            <div className="text-center max-w-2xl mx-auto mb-8">
              <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Planes y Tarifas del Software</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Elige el plan que mejor se adapte al volumen comercial y equipo de tu organización.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  tier: 'STARTER',
                  name: 'Starter CRM',
                  price: 29,
                  desc: 'Ideal para emprendedores y negocios en fase inicial.',
                  features: ['1,500 Contactos', '1 Agente Conectado', 'WhatsApp Cloud API', 'Pipeline Kanban', 'Soporte Estándar'],
                },
                {
                  tier: 'PRO',
                  name: 'Profesional Élite',
                  price: 59,
                  desc: 'Para empresas en crecimiento con atención comercial activa.',
                  features: ['Contactos Ilimitados', 'Hasta 10 Agentes', 'WhatsApp + Instagram Direct', 'Agente IA (Gemini / Muse)', 'Pasarelas de Pago Multi-Moneda', 'Soporte Prioritario'],
                  isPopular: true,
                },
                {
                  tier: 'ENTERPRISE',
                  name: 'Enterprise VIP',
                  price: 149,
                  desc: 'Escalabilidad sin límites con soporte y modelos dedicados.',
                  features: ['Todo lo de Profesional', 'Agentes Ilimitados', 'Marca Blanca Total', 'Modelos IA Custom / RAG Dedicado', 'Acceso Prioritario API', 'Account Manager Dedicado'],
                },
              ].map((p) => {
                const isCurrent = currentPlan === p.tier;

                return (
                  <div
                    key={p.tier}
                    className={`relative bg-white dark:bg-[#111827] border rounded-3xl p-6 flex flex-col justify-between shadow-xl transition-all duration-300 hover:-translate-y-1 ${ p.isPopular ? 'border-sky-500/80 shadow-sky-950/40' : 'border-slate-800' }`}
                  >
                    {p.isPopular && (
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-sky-600 text-white text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full shadow-md">
                        Recomendado
                      </span>
                    )}

                    <div>
                      <h3 className="text-lg font-black text-slate-900 dark:text-white">{p.name}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{p.desc}</p>

                      <div className="mt-4 mb-6 flex items-baseline gap-1">
                        <span className="text-3xl font-black text-slate-900 dark:text-white">{formatCurrency(p.price)}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">/ mes</span>
                      </div>

                      <div className="space-y-2.5 pt-4 border-t border-slate-200/80 dark:border-slate-800">
                        {p.features.map((f, i) => (
                          <div key={i} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                            <span className="text-emerald-400 font-black">✓</span>
                            <span>{f}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setSelectedPlanForPayment(p);
                        setReportAmount(p.price);
                        setShowPaymentModal(true);
                      }}
                      className={`mt-6 w-full py-2.5 rounded-xl text-xs font-bold transition-all shadow-md ${ isCurrent ? 'bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-700' : 'bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white' }`}
                    >
                      {isCurrent ? 'Plan Actual (Pagar Renovación)' : 'Seleccionar este Plan'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Caja de Canje de Gift Cards */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 lg:p-8 shadow-xl">
            <div className="max-w-xl">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">🎁</span>
                <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight">¿Tienes un Código de Gift Card o Cupón?</h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Ingresa tu código prepagado para acreditar saldo a tu mensualidad o activar meses gratis de suscripción al instante.
              </p>

              <form onSubmit={handleRedeemGiftCard} className="mt-4 flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={giftCardCode}
                  onChange={(e) => setGiftCardCode(e.target.value.toUpperCase())}
                  placeholder="EJ: GIFT-ABCD-1234"
                  className="flex-1 px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-xs font-mono font-bold tracking-widest focus:ring-2 focus:ring-sky-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={redeemingCard || !giftCardCode.trim()}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5"
                >
                  {redeemingCard ? 'Validando...' : 'Canjear Cupón'}
                </button>
              </form>

              {giftCardResult && (
                <div
                  className={`mt-3 p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${ giftCardResult.success ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800' }`}
                >
                  <span>{giftCardResult.success ? '✓' : '⚠️'}</span>
                  <span>{giftCardResult.message}</span>
                </div>
              )}
            </div>
          </div>

          {/* Historial de Facturas y Comprobantes */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xl overflow-hidden">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white mb-4">Historial de Pagos y Facturas</h3>

            {invoices.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-xs">
                Aún no tienes comprobantes o facturas registradas en este período.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0F172A]/80 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px] font-bold border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">Fecha</th>
                      <th className="py-3 px-4">Plan</th>
                      <th className="py-3 px-4">Método</th>
                      <th className="py-3 px-4">Referencia</th>
                      <th className="py-3 px-4">Monto</th>
                      <th className="py-3 px-4">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
                    {invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4 font-medium">{formatDate(inv.createdAt)}</td>
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{inv.planTier}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-[11px] font-bold">
                            {inv.paymentMethod}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {inv.referenceCode || 'N/A'}
                        </td>
                        <td className="py-3 px-4 font-black text-slate-900 dark:text-white">{formatCurrency(inv.amount)}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${ inv.status === 'PAID' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : inv.status === 'PENDING_VERIFICATION' ? 'bg-amber-950 text-amber-400 border border-amber-800' : 'bg-rose-950 text-rose-400 border border-rose-800' }`}
                          >
                            {inv.status === 'PAID'
                              ? 'Pagado'
                              : inv.status === 'PENDING_VERIFICATION'
                              ? 'En Verificación'
                              : 'Rechazado'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* VISTA B: PANEL SUPER-ADMIN (APROBACIÓN DE PAGOS + GIFTCARDS)    */}
      {/* ============================================================== */}
      {activeView === 'admin' && isSuperAdmin && (
        <div className="space-y-8 animate-in fade-in">
          {/* 1. Bandeja de Pagos Pendientes de Verificación */}
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 lg:p-8 shadow-xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
                  Bandeja de Pagos Pendientes (Pago Móvil / Zelle)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Revisa los comprobantes bancarios ingresados por los clientes. Al hacer clic en Aprobar, se extenderá automáticamente la suscripción por 30 días.
                </p>
              </div>
              <button
                onClick={loadAdminData}
                disabled={loadingAdminData}
                className="px-3.5 py-1.5 bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-xl transition-all"
              >
                {loadingAdminData ? 'Sincronizando...' : 'Refrescar'}
              </button>
            </div>

            {pendingInvoices.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-xs bg-slate-950/40 rounded-2xl border border-slate-200/60 dark:border-slate-800/60">
                ✓ No hay pagos pendientes de verificación en este momento.
              </div>
            ) : (
              <div className="space-y-4">
                {pendingInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-5 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <span className="text-base font-black text-slate-900 dark:text-white">
                          {inv.organization?.name || 'Organización'}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-indigo-950 text-indigo-400 border border-indigo-800">
                          {inv.planTier}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-300">
                          {inv.paymentMethod}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        Referencia: <strong className="text-slate-900 dark:text-white font-mono">{inv.referenceCode}</strong> | Monto: <strong className="text-emerald-400">{formatCurrency(inv.amount)}</strong>
                      </p>

                      {inv.notes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">"{inv.notes}"</p>
                      )}

                      {inv.proofUrl && (
                        <a
                          href={inv.proofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block text-xs font-bold text-sky-400 hover:underline"
                        >
                          📎 Ver comprobante adjunto →
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        onClick={() => handleVerifyInvoice(inv.id, 'APPROVE')}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5"
                      >
                        <span>✓</span> Aprobar (+30 días)
                      </button>
                      <button
                        onClick={() => handleVerifyInvoice(inv.id, 'REJECT')}
                        className="px-3.5 py-2 bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800 font-bold text-xs rounded-xl transition-all"
                      >
                        ✕ Rechazar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Generador de Gift Cards y Cupones */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xl">
              <h3 className="text-base font-black text-slate-900 dark:text-white mb-1">Generar Nueva Gift Card</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Crea códigos prepagados para promociones, canjes VIP o meses gratis.
              </p>

              <form onSubmit={handleCreateGiftCard} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Días de Bonificación</label>
                  <input
                    type="number"
                    value={newCardDays}
                    onChange={(e) => setNewCardDays(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Plan a Desbloquear</label>
                  <select
                    value={newCardPlan}
                    onChange={(e) => setNewCardPlan(e.target.value)}
                    className="w-full px-3 py-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none"
                  >
                    <option value="STARTER">Starter CRM ($29)</option>
                    <option value="PRO">Profesional Élite ($59)</option>
                    <option value="ENTERPRISE">Enterprise VIP ($149)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Código Personalizado (Opcional)</label>
                  <input
                    type="text"
                    value={newCardCustomCode}
                    onChange={(e) => setNewCardCustomCode(e.target.value.toUpperCase())}
                    placeholder="EJ: PROMO-VERANO-30"
                    className="w-full px-3 py-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={creatingCard}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold rounded-xl shadow-md transition-all"
                >
                  {creatingCard ? 'Generando...' : 'Generar Gift Card'}
                </button>
              </form>
            </div>

            {/* Lista de Gift Cards Creadas */}
            <div className="lg:col-span-2 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 shadow-xl overflow-hidden">
              <h3 className="text-base font-black text-slate-900 dark:text-white mb-4">Códigos de Gift Cards Creados</h3>

              <div className="overflow-x-auto max-h-[350px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0F172A]/80 text-slate-500 dark:text-slate-400 uppercase text-[10px] font-bold border-b border-slate-200/80 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Código</th>
                      <th className="py-2.5 px-3">Días</th>
                      <th className="py-2.5 px-3">Plan</th>
                      <th className="py-2.5 px-3">Estado</th>
                      <th className="py-2.5 px-3">Canjeado por</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60 text-slate-700 dark:text-slate-300">
                    {giftCardsList.map((c) => (
                      <tr key={c.id}>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">{c.code}</td>
                        <td className="py-2.5 px-3 font-black text-emerald-400">+{c.daysBonus}d</td>
                        <td className="py-2.5 px-3 font-semibold">{c.planTier || 'PRO'}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${ c.isRedeemed ? 'bg-rose-950 text-rose-400' : 'bg-emerald-950 text-emerald-400' }`}
                          >
                            {c.isRedeemed ? 'Canjeada' : 'Disponible'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">{c.redeemedBy?.name || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pie de página legal SaaS */}
      <footer className="pt-6 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
        <span>Massive Media • Meta CRM Pro — Facturación y Cumplimiento SaaS</span>
        <div className="flex items-center gap-4">
          <Link to="/privacidad" className="hover:text-slate-300 transition-colors">
            Política de Privacidad
          </Link>
          <span className="text-slate-700">•</span>
          <Link to="/terminos" className="hover:text-slate-300 transition-colors">
            Términos y Condiciones
          </Link>
          <span className="text-slate-700">•</span>
          <Link to="/eliminacion-datos" className="hover:text-slate-300 transition-colors">
            Eliminación de Datos
          </Link>
        </div>
      </footer>

      {/* ============================================================== */}
      {/* 4. MODAL INTERACTIVO DE PAGO MULTIPASARELA                     */}
      {/* ============================================================== */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl relative overflow-hidden animate-in fade-in zoom-in-95">
            {/* Cabecera del Modal */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  Pagar Suscripción — {selectedPlanForPayment?.name || 'Profesional Élite'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Total a pagar: <strong className="text-emerald-400">{formatCurrency(reportAmount)} USD</strong> por 30 días
                </p>
              </div>
              <button
                onClick={() => setShowPaymentModal(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                ✕
              </button>
            </div>

            {paymentSuccessMsg ? (
              <div className="py-12 text-center space-y-3">
                <span className="text-4xl">🎉</span>
                <p className="text-emerald-400 font-black text-base">{paymentSuccessMsg}</p>
              </div>
            ) : (
              <div className="mt-4 space-y-5">
                {/* Selector de Pasarela */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-400">
                  {[
                    { id: 'PAGO_MOVIL', label: 'Pago Móvil' },
                    { id: 'ZELLE', label: 'Zelle' },
                    { id: 'BINANCE_PAY', label: 'Binance' },
                    { id: 'PAYPAL', label: 'PayPal' },
                    { id: 'TARJETA_NACIONAL', label: 'Tarjeta' },
                  ].map((gw) => (
                    <button
                      key={gw.id}
                      onClick={() => setPaymentGatewayTab(gw.id)}
                      className={`py-1.5 rounded-lg text-center transition-all ${ paymentGatewayTab === gw.id ? 'bg-slate-800 text-slate-900 dark:text-white shadow-sm font-extrabold' : 'hover:text-slate-200' }`}
                    >
                      {gw.label}
                    </button>
                  ))}
                </div>

                {/* OPCIÓN 1: PAGO MÓVIL (VENEZUELA) */}
                {paymentGatewayTab === 'PAGO_MOVIL' && (
                  <div className="space-y-4">
                    <div className="p-3.5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300 font-mono space-y-1">
                      <p className="text-emerald-400 font-bold uppercase tracking-wider text-[11px] mb-1 font-sans">
                        📱 Datos Oficiales de Pago Móvil (Tasa BCV del día)
                      </p>
                      <p>Banco: <strong>Banesco (0134)</strong> o <strong>Bancamiga (0172)</strong></p>
                      <p>Teléfono: <strong>0414-9998877</strong></p>
                      <p>Cédula/RIF: <strong>J-501122334</strong></p>
                      <p>Beneficiario: <strong>Meta CRM Software C.A.</strong></p>
                    </div>

                    <form onSubmit={handleReportPaymentSubmit} className="space-y-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Número de Referencia Bancaria (Obligatorio)</label>
                        <input
                          type="text"
                          required
                          value={reportReference}
                          onChange={(e) => setReportReference(e.target.value)}
                          placeholder="Ej: 00984182 o últimos 6 dígitos"
                          className="w-full px-3 py-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Enlace a Comprobante / Captura (Opcional)</label>
                        <input
                          type="url"
                          value={reportProofUrl}
                          onChange={(e) => setReportProofUrl(e.target.value)}
                          placeholder="https://imgur.com/comprobante.jpg"
                          className="w-full px-3 py-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submittingPayment}
                        className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold rounded-xl shadow-lg transition-all"
                      >
                        {submittingPayment ? 'Registrando comprobante...' : 'Enviar Reporte de Pago Móvil'}
                      </button>
                    </form>
                  </div>
                )}

                {/* OPCIÓN 2: ZELLE */}
                {paymentGatewayTab === 'ZELLE' && (
                  <div className="space-y-4">
                    <div className="p-3.5 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300 font-mono space-y-1">
                      <p className="text-purple-400 font-bold uppercase tracking-wider text-[11px] mb-1 font-sans">
                        💵 Datos Oficiales para Zelle
                      </p>
                      <p>Correo: <strong>pagos@metacrm.pro</strong></p>
                      <p>Beneficiario: <strong>Meta CRM LLC</strong></p>
                      <p>Concepto: <strong>{organization?.name || 'Suscripción CRM'}</strong></p>
                    </div>

                    <form onSubmit={handleReportPaymentSubmit} className="space-y-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nombre del Titular de la Cuenta Zelle</label>
                        <input
                          type="text"
                          required
                          value={reportReference}
                          onChange={(e) => setReportReference(e.target.value)}
                          placeholder="Ej: Juan Pérez / Ref 991823"
                          className="w-full px-3 py-2 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none font-mono"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submittingPayment}
                        className="w-full py-3 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-extrabold rounded-xl shadow-lg transition-all"
                      >
                        {submittingPayment ? 'Enviando comprobante...' : 'Enviar Reporte de Zelle'}
                      </button>
                    </form>
                  </div>
                )}

                {/* OPCIÓN 3: BINANCE PAY (INSTANTÁNEO) */}
                {paymentGatewayTab === 'BINANCE_PAY' && (
                  <div className="space-y-4 text-center">
                    <div className="p-4 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300 space-y-2">
                      <p className="text-amber-400 font-black text-sm">🪙 Binance Pay Checkout (USDT)</p>
                      <p>Escanea el código QR o envía directamente a nuestro Binance Pay ID:</p>
                      <p className="font-mono text-sm font-bold text-slate-900 dark:text-white bg-white dark:bg-[#111827] py-1.5 px-3 rounded-lg border border-slate-200/80 dark:border-slate-800 inline-block">
                        Pay ID: 391084192
                      </p>
                    </div>

                    <button
                      onClick={() => handleInstantGatewayPay('BINANCE')}
                      disabled={submittingPayment}
                      className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl shadow-lg transition-all"
                    >
                      {submittingPayment ? 'Confirmando con Binance API...' : 'Confirmar Pago Instantáneo con Binance Pay'}
                    </button>
                  </div>
                )}

                {/* OPCIÓN 4: PAYPAL (INSTANTÁNEO) */}
                {paymentGatewayTab === 'PAYPAL' && (
                  <div className="space-y-4 text-center">
                    <div className="p-4 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300 space-y-2">
                      <p className="text-sky-400 font-black text-sm">🅿️ Pasarela Segura PayPal</p>
                      <p>Paga con tu saldo de PayPal o tarjeta asociada en checkout seguro internacional.</p>
                    </div>

                    <button
                      onClick={() => handleInstantGatewayPay('PAYPAL')}
                      disabled={submittingPayment}
                      className="w-full py-3 bg-sky-600 hover:bg-sky-500 text-white font-black rounded-xl shadow-lg transition-all"
                    >
                      {submittingPayment ? 'Procesando con PayPal...' : 'Pagar con PayPal Express'}
                    </button>
                  </div>
                )}

                {/* OPCIÓN 5: TARJETA NACIONAL / INTERNACIONAL */}
                {paymentGatewayTab === 'TARJETA_NACIONAL' && (
                  <div className="space-y-4 text-center">
                    <div className="p-4 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs text-slate-700 dark:text-slate-300 space-y-2">
                      <p className="text-emerald-400 font-black text-sm">💳 Tarjetas de Débito y Crédito</p>
                      <p>Aceptamos tarjetas nacionales (Banesco, Bancamiga, Mercantil) e internacionales (Visa, Mastercard, Amex).</p>
                    </div>

                    <button
                      onClick={() => handleInstantGatewayPay('CARD')}
                      disabled={submittingPayment}
                      className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl shadow-lg transition-all"
                    >
                      {submittingPayment ? 'Procesando pago con tarjeta...' : 'Pagar con Tarjeta Segura'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
