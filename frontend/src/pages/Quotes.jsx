import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useOrganization } from '../context/OrganizationContext';

const money = (n) =>
  new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);

const STATUS_STYLES = {
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  SENT: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
};

const STATUS_LABELS = {
  DRAFT: 'Borrador',
  SENT: 'Enviada',
  ACCEPTED: 'Aprobada',
  REJECTED: 'Rechazada',
};

export function Quotes() {
  const [searchParams] = useSearchParams();
  const { organization } = useOrganization();
  const brandName = organization?.brandName || organization?.name || 'Meta CRM Pro';
  const primaryColor = organization?.primaryColor || '#2563EB';

  const [quotes, setQuotes] = useState([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    totalQuotedUsd: 0,
    acceptedCount: 0,
    acceptedUsd: 0,
    closeRate: 0,
  });
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(null);

  // Builder Split-Screen state
  const [showBuilder, setShowBuilder] = useState(() => Boolean(searchParams.get('contactId')));
  const [selectedQuoteForPreview, setSelectedQuoteForPreview] = useState(null);
  const [savingQuote, setSavingQuote] = useState(false);

  const [form, setForm] = useState({
    contactId: searchParams.get('contactId') || '',
    title: 'Propuesta Comercial de Servicios',
    taxRate: 16,
    exchangeRateBcv: '',
    validUntil: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    notes:
      '• Validez de la oferta: 15 días calendario.\n• Métodos de pago aceptados: Pago Móvil (Tasa BCV), Zelle, Binance Pay (USDT) y Cashea.',
    items: [{ description: 'Implementación y Licenciamiento CRM Omnicanal', quantity: 1, unitPrice: 250 }],
  });

  // Modal de envío por Correo SMTP
  const [emailModal, setEmailModal] = useState({ open: false, quote: null });
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  const showToast = (message, type = 'success') => {
    setNotice({ message, type });
    setTimeout(() => setNotice(null), 4500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, cRes] = await Promise.all([
        api.getQuotes().catch(() => ({ data: [], summary: {} })),
        api.getContacts({ limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setQuotes(qRes?.data || []);
      setSummary(
        qRes?.summary || {
          totalCount: 0,
          totalQuotedUsd: 0,
          acceptedCount: 0,
          acceptedUsd: 0,
          closeRate: 0,
        }
      );
      setContacts(cRes?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Cálculos en tiempo real del constructor
  const calculated = useMemo(() => {
    const items = (form.items || []).map((it) => {
      const qty = Math.max(0, Number(it.quantity) || 0);
      const price = Math.max(0, Number(it.unitPrice) || 0);
      return { ...it, quantity: qty, unitPrice: price, total: Math.round(qty * price * 100) / 100 };
    });
    const subtotal = Math.round(items.reduce((a, b) => a + b.total, 0) * 100) / 100;
    const taxRate = Math.max(0, Number(form.taxRate) || 0);
    const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100;
    const totalUsd = Math.round((subtotal + taxAmount) * 100) / 100;
    const bcv = Number(form.exchangeRateBcv) > 0 ? Number(form.exchangeRateBcv) : null;
    const totalVes = bcv ? Math.round(totalUsd * bcv * 100) / 100 : null;
    return { items, subtotal, taxRate, taxAmount, totalUsd, bcv, totalVes };
  }, [form]);

  const activeContact = useMemo(() => {
    if (selectedQuoteForPreview?.contact) return selectedQuoteForPreview.contact;
    return contacts.find((c) => c.id === form.contactId) || null;
  }, [contacts, form.contactId, selectedQuoteForPreview]);

  const previewDoc = selectedQuoteForPreview || {
    quoteNumber: 'BORRADOR',
    title: form.title || 'Cotización Comercial',
    createdAt: new Date().toISOString(),
    validUntil: form.validUntil,
    items: calculated.items,
    subtotal: calculated.subtotal,
    taxRate: calculated.taxRate,
    taxAmount: calculated.taxAmount,
    totalUsd: calculated.totalUsd,
    exchangeRateBcv: calculated.bcv,
    totalVes: calculated.totalVes,
    notes: form.notes,
  };

  const handleAddLine = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, { description: '', quantity: 1, unitPrice: 0 }],
    }));
  };

  const handleRemoveLine = (idx) => {
    if (form.items.length <= 1) return;
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== idx) }));
  };

  const handleLineChange = (idx, key, value) => {
    setForm((prev) => {
      const next = [...prev.items];
      next[idx] = { ...next[idx], [key]: value };
      return { ...prev, items: next };
    });
  };

  const handleCreateQuote = async (e) => {
    e.preventDefault();
    if (!form.contactId) {
      showToast('Selecciona un contacto/cliente antes de guardar.', 'error');
      return;
    }
    if (form.items.some((it) => !it.description.trim())) {
      showToast('Completa la descripción de todos los ítems.', 'error');
      return;
    }

    setSavingQuote(true);
    try {
      const created = await api.createQuote({
        contactId: form.contactId,
        title: form.title.trim(),
        items: calculated.items.map((it) => ({
          description: it.description.trim(),
          quantity: it.quantity || 1,
          unitPrice: it.unitPrice || 0,
        })),
        taxRate: calculated.taxRate,
        exchangeRateBcv: calculated.bcv || undefined,
        notes: form.notes,
        validUntil: form.validUntil || undefined,
      });
      showToast(`Cotización ${created.quoteNumber} creada exitosamente.`);
      setSelectedQuoteForPreview({ ...created, contact: activeContact });
      await loadData();
    } catch (err) {
      showToast(err.message || 'Error al guardar la cotización', 'error');
    } finally {
      setSavingQuote(false);
    }
  };

  const handleStatusChange = async (quoteId, nextStatus) => {
    try {
      await api.updateQuoteStatus(quoteId, nextStatus);
      showToast(
        nextStatus === 'ACCEPTED'
          ? 'Cotización aprobada. Se actualizó el Pipeline si aplicaba.'
          : 'Estado actualizado.'
      );
      await loadData();
    } catch (err) {
      showToast(err.message || 'Error actualizando estado', 'error');
    }
  };

  const handlePrintPdf = (quoteObj = null) => {
    if (quoteObj) {
      setSelectedQuoteForPreview(quoteObj);
      setShowBuilder(true);
      setTimeout(() => window.print(), 200);
    } else {
      window.print();
    }
  };

  const handleDownloadServerPdf = async (quoteObj) => {
    try {
      await api.downloadQuotePdf(quoteObj.id, `${quoteObj.quoteNumber}.pdf`);
    } catch (err) {
      showToast(err.message || 'No se pudo descargar el PDF', 'error');
    }
  };

  const openEmailModal = (quoteObj) => {
    const contactName = `${quoteObj.contact?.firstName || ''} ${quoteObj.contact?.lastName || ''}`.trim() || 'Cliente';
    setEmailSubject(`Cotización ${quoteObj.quoteNumber} — ${quoteObj.title}`);
    setEmailBody(
      `Hola ${contactName},\n\nAdjunto te enviamos la cotización ${quoteObj.quoteNumber} correspondiente a "${quoteObj.title}" por un total de $${money(quoteObj.totalUsd)} USD${
        quoteObj.totalVes ? ` (Bs. ${money(quoteObj.totalVes)})` : ''
      }.\n\nQuedamos atentos a cualquier consulta para iniciar.`
    );
    setEmailModal({ open: true, quote: quoteObj });
  };

  const handleSendQuoteEmail = async (e) => {
    e.preventDefault();
    const q = emailModal.quote;
    if (!q?.contact?.id) return;
    setSendingEmail(true);
    try {
      await api.sendCrmEmail({
        contactId: q.contact.id,
        subject: emailSubject,
        message: emailBody,
        quoteId: q.id,
      });
      showToast(`Correo con PDF ${q.quoteNumber} enviado a ${q.contact.email}`);
      setEmailModal({ open: false, quote: null });
      await loadData();
    } catch (err) {
      showToast(err.message || 'Error enviando correo SMTP', 'error');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSendWhatsApp = (quoteObj) => {
    const rawPhone = quoteObj.contact?.whatsappId || quoteObj.contact?.phone || '';
    const digits = rawPhone.replace(/\D/g, '');
    const client = `${quoteObj.contact?.firstName || ''} ${quoteObj.contact?.lastName || ''}`.trim() || 'Cliente';
    const text = `Hola ${client}, te compartimos tu cotización *${quoteObj.quoteNumber}* (${quoteObj.title}):\n\n• Subtotal: $${money(quoteObj.subtotal)} USD\n• IVA (${quoteObj.taxRate}%): $${money(quoteObj.taxAmount)} USD\n• *Total: $${money(quoteObj.totalUsd)} USD*${
      quoteObj.totalVes ? `\n• Equivalente BCV: *Bs. ${money(quoteObj.totalVes)}*` : ''
    }\n\n¿Deseas confirmar para proceder?`;

    const url = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Toast */}
      {notice && (
        <div
          className={`no-print fixed top-5 right-5 z-50 px-5 py-3 rounded-xl shadow-2xl text-xs font-bold text-white flex items-center gap-2 ${
            notice.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          <span>{notice.type === 'error' ? '⚠️' : '✅'}</span>
          <span>{notice.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2.5">
            <span>📄</span>
            <span>Cotizaciones y Presupuestos PDF</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Genera propuestas multi-moneda (USD / Bs. BCV) con tu Marca Blanca y envíalas por correo o WhatsApp.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedQuoteForPreview(null);
            setShowBuilder((prev) => !prev);
          }}
          style={{ backgroundColor: primaryColor }}
          className="px-5 py-2.5 rounded-xl font-bold text-sm text-white shadow-md hover:opacity-95 transition flex items-center gap-2 self-start sm:self-auto"
        >
          <span>{showBuilder ? '← Volver al Historial' : '+ Nueva Cotización'}</span>
        </button>
      </div>

      {/* KPIs */}
      {!showBuilder && (
        <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Cotizado (USD)
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900 dark:text-white">
              ${money(summary.totalQuotedUsd)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {summary.totalCount} cotizaciones registradas
            </div>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Cotizaciones Aprobadas
            </div>
            <div className="mt-2 text-2xl font-black text-emerald-600 dark:text-emerald-400">
              {summary.acceptedCount}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ${money(summary.acceptedUsd)} USD aprobados
            </div>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              Tasa de Cierre
            </div>
            <div className="mt-2 text-2xl font-black text-sky-600 dark:text-sky-400">
              {summary.closeRate}%
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Sobre cotizaciones aprobadas/rechazadas
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* CONSTRUCTOR INTERACTIVO SPLIT-SCREEN + VISTA DE IMPRESIÓN */}
      {/* ========================================================= */}
      {showBuilder ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Izquierda: Formulario de Cotización (oculto al imprimir) */}
          <form
            onSubmit={handleCreateQuote}
            className="no-print lg:col-span-6 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {selectedQuoteForPreview ? `Viendo ${selectedQuoteForPreview.quoteNumber}` : 'Datos del Presupuesto'}
              </h2>
              {selectedQuoteForPreview && (
                <button
                  type="button"
                  onClick={() => setSelectedQuoteForPreview(null)}
                  className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  + Crear nueva
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                  Cliente / Contacto *
                </label>
                <select
                  required
                  disabled={Boolean(selectedQuoteForPreview)}
                  value={selectedQuoteForPreview ? selectedQuoteForPreview.contactId : form.contactId}
                  onChange={(e) => setForm({ ...form, contactId: e.target.value })}
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                >
                  <option value="">-- Selecciona un contacto --</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.firstName} {c.lastName || ''} {c.company ? `(${c.company})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                  Válida Hasta
                </label>
                <input
                  type="date"
                  disabled={Boolean(selectedQuoteForPreview)}
                  value={
                    selectedQuoteForPreview?.validUntil
                      ? new Date(selectedQuoteForPreview.validUntil).toISOString().split('T')[0]
                      : form.validUntil
                  }
                  onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Título del Presupuesto *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(selectedQuoteForPreview)}
                value={selectedQuoteForPreview ? selectedQuoteForPreview.title : form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>

            {/* Líneas de Productos / Servicios */}
            {!selectedQuoteForPreview && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Conceptos y Servicios
                  </label>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    + Agregar Línea
                  </button>
                </div>

                <div className="space-y-2">
                  {form.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-50 dark:bg-[#0F172A] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800"
                    >
                      <input
                        type="text"
                        required
                        placeholder="Descripción del producto o servicio"
                        value={item.description}
                        onChange={(e) => handleLineChange(idx, 'description', e.target.value)}
                        className="col-span-6 px-2.5 py-1.5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white outline-none"
                      />
                      <input
                        type="number"
                        min="1"
                        step="any"
                        required
                        placeholder="Cant."
                        value={item.quantity}
                        onChange={(e) => handleLineChange(idx, 'quantity', e.target.value)}
                        className="col-span-2 px-2 py-1.5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white outline-none text-right"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        placeholder="USD"
                        value={item.unitPrice}
                        onChange={(e) => handleLineChange(idx, 'unitPrice', e.target.value)}
                        className="col-span-3 px-2 py-1.5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-white outline-none text-right"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(idx)}
                        className="col-span-1 text-slate-400 hover:text-rose-500 text-center text-xs"
                        title="Eliminar línea"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Impuestos y Tasa BCV */}
            {!selectedQuoteForPreview && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Impuesto (IVA %)
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, taxRate: 16 })}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                        Number(form.taxRate) === 16
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      16% IVA
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, taxRate: 0 })}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border ${
                        Number(form.taxRate) === 0
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Exento (0%)
                    </button>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={form.taxRate}
                      onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                      className="w-16 px-2 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white text-right outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Tasa BCV del Día (Bs / USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Opcional (ej. 52.40)"
                    value={form.exchangeRateBcv}
                    onChange={(e) => setForm({ ...form, exchangeRateBcv: e.target.value })}
                    className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none font-mono"
                  />
                </div>
              </div>
            )}

            {!selectedQuoteForPreview && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                  Condiciones Comerciales y Métodos de Pago
                </label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 pt-2">
              {!selectedQuoteForPreview && (
                <button
                  type="submit"
                  disabled={savingQuote}
                  style={{ backgroundColor: primaryColor }}
                  className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white shadow-md hover:opacity-95 disabled:opacity-50"
                >
                  {savingQuote ? 'Guardando...' : '💾 Guardar Cotización'}
                </button>
              )}

              <button
                type="button"
                onClick={() => handlePrintPdf(null)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
              >
                🖨️ Descargar / Imprimir PDF
              </button>

              {selectedQuoteForPreview && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDownloadServerPdf(selectedQuoteForPreview)}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700"
                  >
                    📥 PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => openEmailModal(selectedQuoteForPreview)}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white"
                  >
                    📧 Enviar por Email
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendWhatsApp(selectedQuoteForPreview)}
                    className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white"
                  >
                    💬 Enviar por WhatsApp
                  </button>
                </>
              )}
            </div>
          </form>

          {/* Derecha: Vista Previa en Vivo del Documento Carta (Imprimible) */}
          <div className="lg:col-span-6 print-only-sheet bg-white text-slate-900 border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
            <div
              className="flex items-start justify-between border-b-2 pb-5"
              style={{ borderColor: primaryColor }}
            >
              <div>
                {organization?.logoUrl ? (
                  <img src={organization.logoUrl} alt={brandName} className="h-10 max-w-[170px] object-contain" />
                ) : (
                  <div className="flex items-center gap-2">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-black text-sm"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {brandName.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-lg font-extrabold text-slate-900">{brandName}</span>
                  </div>
                )}
              </div>

              <div className="text-right">
                <div className="text-xs font-bold uppercase tracking-widest text-slate-400">Cotización</div>
                <div className="text-base font-black" style={{ color: primaryColor }}>
                  {previewDoc.quoteNumber}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Emitida: {new Date(previewDoc.createdAt || Date.now()).toLocaleDateString('es-VE')}
                </div>
                {previewDoc.validUntil && (
                  <div className="text-[11px] text-slate-500">
                    Válida hasta: {new Date(previewDoc.validUntil).toLocaleDateString('es-VE')}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Preparado para</div>
                <div className="font-bold text-slate-900 text-sm mt-0.5">
                  {activeContact
                    ? `${activeContact.firstName} ${activeContact.lastName || ''}`
                    : 'Selecciona un cliente'}
                </div>
                {activeContact?.company && <div className="text-slate-600">{activeContact.company}</div>}
                {activeContact?.email && <div className="text-slate-500">{activeContact.email}</div>}
                {activeContact?.phone && <div className="text-slate-500">{activeContact.phone}</div>}
              </div>
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Concepto</div>
                <div className="font-bold text-slate-900 text-sm mt-0.5">{previewDoc.title}</div>
              </div>
            </div>

            {/* Tabla de Ítems */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="text-white text-[10px] uppercase font-bold" style={{ backgroundColor: primaryColor }}>
                  <tr>
                    <th className="px-3 py-2.5">Descripción</th>
                    <th className="px-3 py-2.5 text-right">Cant.</th>
                    <th className="px-3 py-2.5 text-right">P. Unit</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(previewDoc.items || []).map((it, i) => (
                    <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="px-3 py-2.5 text-slate-800">{it.description || '—'}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{it.quantity}</td>
                      <td className="px-3 py-2.5 text-right font-mono">${money(it.unitPrice)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">${money(it.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totales */}
            <div className="flex justify-end">
              <div className="w-full sm:w-64 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono">${money(previewDoc.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{previewDoc.taxRate > 0 ? `IVA (${previewDoc.taxRate}%)` : 'IVA (Exento)'}</span>
                  <span className="font-mono">${money(previewDoc.taxAmount)}</span>
                </div>
                <div className="flex justify-between text-base font-black pt-2 border-t border-slate-200" style={{ color: primaryColor }}>
                  <span>TOTAL USD</span>
                  <span className="font-mono">${money(previewDoc.totalUsd)}</span>
                </div>
                {previewDoc.totalVes != null && previewDoc.exchangeRateBcv && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 mt-2 space-y-0.5">
                    <div className="flex justify-between text-[10px] text-slate-500">
                      <span>Tasa BCV</span>
                      <span className="font-mono">{money(previewDoc.exchangeRateBcv)} Bs/USD</span>
                    </div>
                    <div className="flex justify-between text-sm font-black text-slate-900">
                      <span>TOTAL Bs.</span>
                      <span className="font-mono">Bs. {money(previewDoc.totalVes)}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {previewDoc.notes && (
              <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-600 whitespace-pre-line leading-relaxed">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Condiciones Comerciales
                </div>
                {previewDoc.notes}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ========================================================= */
        /* TABLA EJECUTIVA DE COTIZACIONES                           */
        /* ========================================================= */
        <div className="no-print bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="p-12 text-center text-slate-400 text-sm">Cargando cotizaciones...</div>
          ) : quotes.length === 0 ? (
            <div className="p-12 text-center text-slate-500 dark:text-slate-400">
              <div className="text-4xl mb-2">📄</div>
              <p className="font-bold text-slate-900 dark:text-white">Aún no hay cotizaciones emitidas</p>
              <p className="text-xs mt-1">Crea tu primer presupuesto en USD y Bolívares BCV en segundos.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-[#0F172A] text-slate-500 dark:text-slate-400 uppercase text-[10px] font-bold border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="px-5 py-3.5">Código / Título</th>
                    <th className="px-5 py-3.5">Cliente</th>
                    <th className="px-5 py-3.5 text-right">Total USD</th>
                    <th className="px-5 py-3.5 text-right">Equiv. Bs (BCV)</th>
                    <th className="px-5 py-3.5 text-center">Estado</th>
                    <th className="px-5 py-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {quotes.map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-5 py-4">
                        <div className="font-mono font-bold text-sky-600 dark:text-sky-400">{q.quoteNumber}</div>
                        <div className="font-semibold text-slate-900 dark:text-white mt-0.5">{q.title}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {q.contact?.firstName} {q.contact?.lastName || ''}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {q.contact?.email || q.contact?.phone || 'Sin contacto'}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-right font-mono font-bold text-slate-900 dark:text-white">
                        ${money(q.totalUsd)}
                      </td>
                      <td className="px-5 py-4 text-right font-mono text-slate-600 dark:text-slate-300">
                        {q.totalVes != null ? `Bs. ${money(q.totalVes)}` : '—'}
                      </td>
                      <td className="px-5 py-4 text-center">
                        <select
                          value={q.status}
                          onChange={(e) => handleStatusChange(q.id, e.target.value)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border outline-none cursor-pointer ${
                            STATUS_STYLES[q.status] || STATUS_STYLES.DRAFT
                          }`}
                        >
                          {Object.entries(STATUS_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedQuoteForPreview(q);
                              setShowBuilder(true);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
                            title="Ver / Imprimir"
                          >
                            🖨️
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadServerPdf(q)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold"
                            title="Descargar PDF"
                          >
                            📥
                          </button>
                          <button
                            type="button"
                            onClick={() => openEmailModal(q)}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
                            title="Enviar por Email"
                          >
                            📧
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendWhatsApp(q)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                            title="Enviar por WhatsApp"
                          >
                            💬
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Enviar Cotización por Email */}
      {emailModal.open && emailModal.quote && (
        <div className="no-print fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                📧 Enviar {emailModal.quote.quoteNumber} por Correo
              </h3>
              <button
                type="button"
                onClick={() => setEmailModal({ open: false, quote: null })}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSendQuoteEmail} className="space-y-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Para: <strong className="text-slate-900 dark:text-white">{emailModal.quote.contact?.email || 'Sin correo'}</strong>
              </div>
              <input
                type="text"
                required
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Asunto"
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
              />
              <textarea
                rows={5}
                required
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEmailModal({ open: false, quote: null })}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sendingEmail || !emailModal.quote.contact?.email}
                  style={{ backgroundColor: primaryColor }}
                  className="px-5 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50"
                >
                  {sendingEmail ? 'Enviando...' : 'Enviar con PDF Adjunto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default Quotes;
