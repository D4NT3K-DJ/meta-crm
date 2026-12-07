import { useState, useEffect } from 'react';
import { useOrganization, DEFAULT_BRANDING } from '../context/OrganizationContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export function Settings() {
  const { organization, updateBranding } = useOrganization();
  const { isAdmin } = useAuth();

  const [activeTab, setActiveTab] = useState('branding');

  // 1. Branding state (White-Label Engine)
  const [name, setName] = useState(organization?.name || 'Meta CRM Pro');
  const [brandName, setBrandName] = useState(organization?.brandName || organization?.name || 'Meta CRM Pro');
  const [logoUrl, setLogoUrl] = useState(organization?.logoUrl || '');
  const [faviconUrl, setFaviconUrl] = useState(organization?.faviconUrl || '');
  const [primaryColor, setPrimaryColor] = useState(organization?.primaryColor || '#2563EB');
  const [secondaryColor, setSecondaryColor] = useState(organization?.secondaryColor || '#4F46E5');
  const [accentColor, setAccentColor] = useState(organization?.accentColor || '#0EA5E9');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingSuccess, setBrandingSuccess] = useState(false);

  // Quick Replies (/) state
  const [quickReplies, setQuickReplies] = useState([]);
  const [loadingQr, setLoadingQr] = useState(false);
  const [savingQr, setSavingQr] = useState(false);
  const [qrMsg, setQrMsg] = useState(null);
  const [qrForm, setQrForm] = useState({
    id: null,
    shortcut: '',
    title: '',
    category: 'VENTAS',
    content: '',
  });

  const loadQuickReplies = async () => {
    setLoadingQr(true);
    try {
      const res = await api.getQuickReplies();
      setQuickReplies(res?.data || []);
    } catch {
      setQuickReplies([]);
    } finally {
      setLoadingQr(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'quickReplies') {
      loadQuickReplies();
    }
  }, [activeTab]);

  const handleSaveQuickReply = async (e) => {
    e.preventDefault();
    setSavingQr(true);
    setQrMsg(null);
    try {
      const payload = {
        shortcut: qrForm.shortcut.replace(/^\/+/, '').replace(/\s+/g, '').toLowerCase(),
        title: qrForm.title.trim(),
        category: qrForm.category,
        content: qrForm.content,
      };
      if (qrForm.id) {
        await api.updateQuickReply(qrForm.id, payload);
        setQrMsg({ type: 'success', text: 'Atajo actualizado correctamente.' });
      } else {
        await api.createQuickReply(payload);
        setQrMsg({ type: 'success', text: 'Atajo creado correctamente.' });
      }
      setQrForm({ id: null, shortcut: '', title: '', category: 'VENTAS', content: '' });
      await loadQuickReplies();
    } catch (err) {
      setQrMsg({ type: 'error', text: err.message || 'No se pudo guardar el atajo' });
    } finally {
      setSavingQr(false);
    }
  };

  const handleDeleteQuickReply = async (id) => {
    if (!window.confirm('¿Eliminar esta respuesta rápida?')) return;
    try {
      await api.deleteQuickReply(id);
      await loadQuickReplies();
    } catch (err) {
      setQrMsg({ type: 'error', text: err.message || 'No se pudo eliminar el atajo' });
    }
  };

  // 2. Meta WhatsApp Integrations state
  const [integration, setIntegration] = useState({
    metaAppId: '',
    waPhoneNumberId: '',
    wabaId: '',
    webhookVerifyToken: '',
    hasMetaAppSecret: false,
    hasWaAccessToken: false,
  });
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [waAccessToken, setWaAccessToken] = useState('');
  const [savingIntegration, setSavingIntegration] = useState(false);
  const [integrationSuccess, setIntegrationSuccess] = useState(false);
  const [loadingIntegration, setLoadingIntegration] = useState(false);

  // 3. AI Agent (AiConfig) state
  const [aiConfig, setAiConfig] = useState({
    aiProvider: 'GEMINI',
    systemPrompt: 'Eres un asistente ejecutivo de ventas y soporte de atención al cliente de alto nivel.',
    knowledgeBase: '',
    isActive: true,
    hasApiKey: false,
  });
  const [aiApiKey, setAiApiKey] = useState('');
  const [savingAi, setSavingAi] = useState(false);
  const [aiSuccess, setAiSuccess] = useState(false);
  const [loadingAi, setLoadingAi] = useState(false);

  // 4. Payment Gateways state (Pago Móvil, Zelle, Binance Pay, Cashea)
  const [payments, setPayments] = useState({
    allowPagoMovil: false,
    allowBinance: false,
    allowCashea: false,
    allowZelle: false,
    pagoMovilData: '',
    zelleEmail: '',
    zelleBeneficiary: '',
    casheaStoreId: '',
    hasBinanceApiKey: false,
    hasBinanceSecretKey: false,
    hasCasheaApiKey: false,
  });
  const [binanceApiKey, setBinanceApiKey] = useState('');
  const [binanceSecretKey, setBinanceSecretKey] = useState('');
  const [casheaApiKey, setCasheaApiKey] = useState('');
  const [savingPayments, setSavingPayments] = useState(false);
  const [paymentsSuccess, setPaymentsSuccess] = useState(false);
  const [loadingPayments, setLoadingPayments] = useState(false);

  // 5. n8n & External Webhooks state
  const [webhookSettings, setWebhookSettings] = useState({
    hasApiToken: false,
    n8nApiTokenPrefix: null,
    outgoingWebhookUrl: '',
    hasOutgoingWebhookSecret: false,
    webhookEvents: ['LEAD_CREATED', 'STAGE_CHANGED', 'DEAL_WON'],
    isWebhookActive: false,
  });
  const [generatedToken, setGeneratedToken] = useState('');
  const [outgoingWebhookSecret, setOutgoingWebhookSecret] = useState('');
  const [loadingWebhooks, setLoadingWebhooks] = useState(false);
  const [savingWebhooks, setSavingWebhooks] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhooksSuccess, setWebhooksSuccess] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [copiedField, setCopiedField] = useState('');

  // 6. Corporate Email (SMTP) state
  const [emailConfig, setEmailConfig] = useState({
    smtpHost: '',
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: '',
    hasPassword: false,
    fromName: '',
    fromEmail: '',
    isActive: true,
  });
  const [smtpPass, setSmtpPass] = useState('');
  const [loadingEmailCfg, setLoadingEmailCfg] = useState(false);
  const [savingEmailCfg, setSavingEmailCfg] = useState(false);
  const [testingEmailCfg, setTestingEmailCfg] = useState(false);
  const [emailCfgMsg, setEmailCfgMsg] = useState(null);

  useEffect(() => {
    if (organization) {
      setName(organization.name || 'Meta CRM Pro');
      setBrandName(organization.brandName || organization.name || 'Meta CRM Pro');
      setLogoUrl(organization.logoUrl || '');
      setFaviconUrl(organization.faviconUrl || '');
      setPrimaryColor(organization.primaryColor || '#2563EB');
      setSecondaryColor(organization.secondaryColor || '#4F46E5');
      setAccentColor(organization.accentColor || '#0EA5E9');
    }
  }, [organization]);

  useEffect(() => {
    if (activeTab === 'integrations' && isAdmin) {
      loadIntegrationConfig();
    }
    if (activeTab === 'ai' && isAdmin) {
      loadAiConfig();
    }
    if (activeTab === 'payments' && isAdmin) {
      loadPaymentConfig();
    }
    if (activeTab === 'webhooks' && isAdmin) {
      loadWebhookSettings();
    }
    if (activeTab === 'email' && isAdmin) {
      loadEmailSettings();
    }
  }, [activeTab, isAdmin]);

  const loadEmailSettings = async () => {
    setLoadingEmailCfg(true);
    try {
      const cfg = await api.getEmailSettings();
      setEmailConfig({
        smtpHost: cfg.smtpHost || '',
        smtpPort: cfg.smtpPort ?? 587,
        smtpSecure: Boolean(cfg.smtpSecure),
        smtpUser: cfg.smtpUser || '',
        hasPassword: Boolean(cfg.hasPassword),
        fromName: cfg.fromName || '',
        fromEmail: cfg.fromEmail || '',
        isActive: cfg.isActive ?? true,
      });
    } catch (err) {
      console.error('Error loading SMTP settings:', err);
    } finally {
      setLoadingEmailCfg(false);
    }
  };

  const applySmtpPreset = (preset) => {
    if (preset === 'gmail') {
      setEmailConfig((p) => ({ ...p, smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpSecure: true }));
    } else if (preset === 'outlook') {
      setEmailConfig((p) => ({ ...p, smtpHost: 'smtp.office365.com', smtpPort: 587, smtpSecure: false }));
    } else if (preset === 'cpanel') {
      setEmailConfig((p) => ({ ...p, smtpHost: 'mail.tudominio.com', smtpPort: 465, smtpSecure: true }));
    }
  };

  const handleSaveEmailSettings = async (e) => {
    e.preventDefault();
    setSavingEmailCfg(true);
    setEmailCfgMsg(null);
    try {
      const payload = {
        smtpHost: emailConfig.smtpHost,
        smtpPort: Number(emailConfig.smtpPort) || 587,
        smtpSecure: Boolean(emailConfig.smtpSecure),
        smtpUser: emailConfig.smtpUser,
        fromName: emailConfig.fromName,
        fromEmail: emailConfig.fromEmail,
        isActive: emailConfig.isActive,
      };
      if (smtpPass.trim()) payload.smtpPass = smtpPass.trim();

      const res = await api.saveEmailSettings(payload);
      setEmailConfig((p) => ({ ...p, hasPassword: Boolean(res.hasPassword) }));
      setSmtpPass('');
      setEmailCfgMsg({ type: 'success', text: '✓ Configuración SMTP guardada y cifrada con AES-256-GCM.' });
    } catch (err) {
      setEmailCfgMsg({ type: 'error', text: err.message || 'Error al guardar configuración SMTP.' });
    } finally {
      setSavingEmailCfg(false);
    }
  };

  const handleTestEmailSettings = async () => {
    setTestingEmailCfg(true);
    setEmailCfgMsg(null);
    try {
      const res = await api.testEmailSettings();
      setEmailCfgMsg({ type: 'success', text: `✅ ${res.message || 'Correo de prueba enviado exitosamente.'}` });
    } catch (err) {
      setEmailCfgMsg({ type: 'error', text: err.message || 'Falló la prueba SMTP.' });
    } finally {
      setTestingEmailCfg(false);
    }
  };

  const loadWebhookSettings = async () => {
    setLoadingWebhooks(true);
    try {
      const cfg = await api.getWebhookSettings();
      setWebhookSettings({
        hasApiToken: Boolean(cfg.hasApiToken),
        n8nApiTokenPrefix: cfg.n8nApiTokenPrefix || null,
        outgoingWebhookUrl: cfg.outgoingWebhookUrl || '',
        hasOutgoingWebhookSecret: Boolean(cfg.hasOutgoingWebhookSecret),
        webhookEvents: Array.isArray(cfg.webhookEvents)
          ? cfg.webhookEvents
          : ['LEAD_CREATED', 'STAGE_CHANGED', 'DEAL_WON'],
        isWebhookActive: Boolean(cfg.isWebhookActive),
      });
    } catch (err) {
      console.error('Error loading webhook settings:', err);
    } finally {
      setLoadingWebhooks(false);
    }
  };

  const handleCopyText = (text, fieldKey) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldKey);
    setTimeout(() => setCopiedField(''), 2000);
  };

  const handleRotateN8nToken = async () => {
    if (
      webhookSettings.hasApiToken &&
      !window.confirm(
        '¿Rotar el API Token? El token anterior dejará de funcionar inmediatamente en n8n.'
      )
    ) {
      return;
    }
    setRotatingToken(true);
    try {
      const res = await api.rotateN8nToken();
      setGeneratedToken(res.token || '');
      setWebhookSettings((prev) => ({
        ...prev,
        hasApiToken: true,
        n8nApiTokenPrefix: res.n8nApiTokenPrefix,
      }));
    } catch (err) {
      alert(err.message || 'Error al generar API Token');
    } finally {
      setRotatingToken(false);
    }
  };

  const handleToggleWebhookEvent = (eventKey) => {
    setWebhookSettings((prev) => {
      const exists = prev.webhookEvents.includes(eventKey);
      return {
        ...prev,
        webhookEvents: exists
          ? prev.webhookEvents.filter((e) => e !== eventKey)
          : [...prev.webhookEvents, eventKey],
      };
    });
  };

  const handleSaveWebhooks = async (e) => {
    e.preventDefault();
    setSavingWebhooks(true);
    setWebhooksSuccess(false);
    try {
      const payload = {
        outgoingWebhookUrl: webhookSettings.outgoingWebhookUrl,
        webhookEvents: webhookSettings.webhookEvents,
        isWebhookActive: webhookSettings.isWebhookActive,
      };
      if (outgoingWebhookSecret.trim()) {
        payload.outgoingWebhookSecret = outgoingWebhookSecret.trim();
      }
      const res = await api.saveWebhookSettings(payload);
      setWebhookSettings({
        hasApiToken: Boolean(res.hasApiToken),
        n8nApiTokenPrefix: res.n8nApiTokenPrefix || null,
        outgoingWebhookUrl: res.outgoingWebhookUrl || '',
        hasOutgoingWebhookSecret: Boolean(res.hasOutgoingWebhookSecret),
        webhookEvents: Array.isArray(res.webhookEvents) ? res.webhookEvents : [],
        isWebhookActive: Boolean(res.isWebhookActive),
      });
      setOutgoingWebhookSecret('');
      setWebhooksSuccess(true);
      setTimeout(() => setWebhooksSuccess(false), 3500);
    } catch (err) {
      alert(err.message || 'Error al guardar configuración de Webhooks');
    } finally {
      setSavingWebhooks(false);
    }
  };

  const handleTestWebhook = async () => {
    setTestingWebhook(true);
    setTestResult(null);
    try {
      const res = await api.testOutgoingWebhook({
        outgoingWebhookUrl: webhookSettings.outgoingWebhookUrl,
        outgoingWebhookSecret: outgoingWebhookSecret.trim() || undefined,
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        statusCode: 0,
        error: err.message || 'Error al probar el webhook saliente',
      });
    } finally {
      setTestingWebhook(false);
    }
  };

  const loadIntegrationConfig = async () => {
    setLoadingIntegration(true);
    try {
      const config = await api.getIntegration();
      setIntegration({
        metaAppId: config.metaAppId || '',
        waPhoneNumberId: config.waPhoneNumberId || '',
        wabaId: config.wabaId || '',
        webhookVerifyToken: config.webhookVerifyToken || '',
        hasMetaAppSecret: config.hasMetaAppSecret || false,
        hasWaAccessToken: config.hasWaAccessToken || false,
      });
    } catch (err) {
      console.error('Error loading integration:', err);
    } finally {
      setLoadingIntegration(false);
    }
  };

  const loadAiConfig = async () => {
    setLoadingAi(true);
    try {
      const config = await api.getAiConfig();
      setAiConfig({
        aiProvider: config.aiProvider || 'GEMINI',
        systemPrompt: config.systemPrompt || '',
        knowledgeBase: typeof config.knowledgeBase === 'object' ? JSON.stringify(config.knowledgeBase, null, 2) : (config.knowledgeBase || ''),
        isActive: config.isActive ?? true,
        hasApiKey: config.hasApiKey || false,
      });
    } catch (err) {
      console.error('Error loading AI config:', err);
    } finally {
      setLoadingAi(false);
    }
  };

  const loadPaymentConfig = async () => {
    setLoadingPayments(true);
    try {
      const config = await api.getPaymentConfig();
      setPayments({
        allowPagoMovil: config.allowPagoMovil ?? false,
        allowBinance: config.allowBinance ?? false,
        allowCashea: config.allowCashea ?? false,
        allowZelle: config.allowZelle ?? false,
        pagoMovilData: config.pagoMovilData || '',
        zelleEmail: config.zelleEmail || '',
        zelleBeneficiary: config.zelleBeneficiary || '',
        casheaStoreId: config.casheaStoreId || '',
        hasBinanceApiKey: config.hasBinanceApiKey || false,
        hasBinanceSecretKey: config.hasBinanceSecretKey || false,
        hasCasheaApiKey: config.hasCasheaApiKey || false,
      });
    } catch (err) {
      console.error('Error loading payment config:', err);
    } finally {
      setLoadingPayments(false);
    }
  };

  const handleSavePayments = async (e) => {
    e.preventDefault();
    setSavingPayments(true);
    setPaymentsSuccess(false);
    try {
      const payload = {
        allowPagoMovil: payments.allowPagoMovil,
        allowBinance: payments.allowBinance,
        allowCashea: payments.allowCashea,
        allowZelle: payments.allowZelle,
        pagoMovilData: payments.pagoMovilData,
        zelleEmail: payments.zelleEmail,
        zelleBeneficiary: payments.zelleBeneficiary,
        casheaStoreId: payments.casheaStoreId,
      };
      if (binanceApiKey) payload.binanceApiKey = binanceApiKey;
      if (binanceSecretKey) payload.binanceSecretKey = binanceSecretKey;
      if (casheaApiKey) payload.casheaApiKey = casheaApiKey;

      const res = await api.updatePaymentConfig(payload);
      setPayments((prev) => ({
        ...prev,
        hasBinanceApiKey: res.hasBinanceApiKey,
        hasBinanceSecretKey: res.hasBinanceSecretKey,
        hasCasheaApiKey: res.hasCasheaApiKey,
      }));
      setBinanceApiKey('');
      setBinanceSecretKey('');
      setCasheaApiKey('');
      setPaymentsSuccess(true);
      setTimeout(() => setPaymentsSuccess(false), 3500);
    } catch (err) {
      alert(err.message || 'Error al guardar la configuración de pagos');
    } finally {
      setSavingPayments(false);
    }
  };

  const handleSaveBranding = async (e) => {
    e.preventDefault();
    setSavingBranding(true);
    setBrandingSuccess(false);
    try {
      await updateBranding({
        name,
        brandName: brandName.trim() || null,
        logoUrl: logoUrl.trim() || null,
        faviconUrl: faviconUrl.trim() || null,
        primaryColor,
        secondaryColor,
        accentColor,
      });
      setBrandingSuccess(true);
      setTimeout(() => setBrandingSuccess(false), 3500);
    } catch (err) {
      alert(err.message || 'Error al guardar la marca blanca');
    } finally {
      setSavingBranding(false);
    }
  };

  const handleBrandingFileUpload = (file, target) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert('La imagen no puede superar los 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      setUploadingImage(true);
      try {
        const res = await api.uploadBrandingImage({ dataUrl, target });
        if (target === 'logo') setLogoUrl(res.url);
        else setFaviconUrl(res.url);
      } catch {
        // Fallback directo a base64 dataUrl si el almacenamiento en disco no persiste
        if (target === 'logo') setLogoUrl(dataUrl);
        else setFaviconUrl(dataUrl);
      } finally {
        setUploadingImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRestoreDefaultBranding = async () => {
    if (!window.confirm('¿Restaurar los colores y estilo de marca por defecto?')) return;
    setBrandName(DEFAULT_BRANDING.brandName);
    setLogoUrl('');
    setFaviconUrl('');
    setPrimaryColor(DEFAULT_BRANDING.primaryColor);
    setSecondaryColor(DEFAULT_BRANDING.secondaryColor);
    setAccentColor(DEFAULT_BRANDING.accentColor);
    setSavingBranding(true);
    try {
      await updateBranding({
        brandName: DEFAULT_BRANDING.brandName,
        logoUrl: null,
        faviconUrl: null,
        primaryColor: DEFAULT_BRANDING.primaryColor,
        secondaryColor: DEFAULT_BRANDING.secondaryColor,
        accentColor: DEFAULT_BRANDING.accentColor,
      });
      setBrandingSuccess(true);
      setTimeout(() => setBrandingSuccess(false), 3500);
    } catch (err) {
      alert(err.message || 'Error al restaurar valores por defecto');
    } finally {
      setSavingBranding(false);
    }
  };

  const handleSaveIntegration = async (e) => {
    e.preventDefault();
    setSavingIntegration(true);
    setIntegrationSuccess(false);
    try {
      const payload = {
        metaAppId: integration.metaAppId,
        waPhoneNumberId: integration.waPhoneNumberId,
        wabaId: integration.wabaId,
        webhookVerifyToken: integration.webhookVerifyToken,
      };
      if (metaAppSecret) payload.metaAppSecret = metaAppSecret;
      if (waAccessToken) payload.waAccessToken = waAccessToken;

      const res = await api.updateIntegration(payload);
      setIntegration(res);
      setMetaAppSecret('');
      setWaAccessToken('');
      setIntegrationSuccess(true);
      setTimeout(() => setIntegrationSuccess(false), 3500);
    } catch (err) {
      alert(err.message || 'Error al guardar credenciales de Meta');
    } finally {
      setSavingIntegration(false);
    }
  };

  const handleSaveAi = async (e) => {
    e.preventDefault();
    setSavingAi(true);
    setAiSuccess(false);
    try {
      let parsedKnowledge = {};
      if (aiConfig.knowledgeBase && aiConfig.knowledgeBase.trim()) {
        try {
          parsedKnowledge = JSON.parse(aiConfig.knowledgeBase);
        } catch {
          parsedKnowledge = { rawText: aiConfig.knowledgeBase };
        }
      }

      const payload = {
        aiProvider: aiConfig.aiProvider,
        systemPrompt: aiConfig.systemPrompt,
        knowledgeBase: parsedKnowledge,
        isActive: aiConfig.isActive,
      };
      if (aiApiKey) payload.apiKey = aiApiKey;

      const res = await api.updateAiConfig(payload);
      setAiConfig((prev) => ({
        ...prev,
        hasApiKey: res.hasApiKey,
      }));
      setAiApiKey('');
      setAiSuccess(true);
      setTimeout(() => setAiSuccess(false), 3500);
    } catch (err) {
      alert(err.message || 'Error al guardar configuración del agente IA');
    } finally {
      setSavingAi(false);
    }
  };

  const colorPresets = [
    { label: 'Azul Stripe', hex: '#2563EB', sec: '#4F46E5', acc: '#0EA5E9' },
    { label: 'Índigo Linear', hex: '#6366F1', sec: '#4338CA', acc: '#38BDF8' },
    { label: 'Esmeralda Meta', hex: '#10B981', sec: '#059669', acc: '#34D399' },
    { label: 'Obsidiana Pro', hex: '#0F172A', sec: '#334155', acc: '#38BDF8' },
    { label: 'Naranja Comercial', hex: '#EA580C', sec: '#C2410C', acc: '#F59E0B' },
  ];

  const webhookCallbackUrl = `${window.location.origin}/api/whatsapp/webhook`;

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-16">
      {/* Header */}
      <div>
        <h1 className="text-2xl lg:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          Configuración Corporativa
        </h1>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">
          Administra la Marca Blanca, conexiones Meta Cloud API, Agente de IA, Pasarelas y Webhooks externos.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('branding')}
          className={`pb-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'branding'
              ? 'border-brand-primary text-slate-900 dark:text-white'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <span>🎨</span> Marca Blanca
        </button>

        {isAdmin && (
          <button
            onClick={() => setActiveTab('integrations')}
            className={`pb-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${ activeTab === 'integrations' ? 'border-sky-500 text-white' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-200' }`}
          >
            <span>🔌</span> Conexión Meta WhatsApp
          </button>
        )}

        {isAdmin && (
          <button
            onClick={() => setActiveTab('ai')}
            className={`pb-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${ activeTab === 'ai' ? 'border-sky-500 text-white' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-200' }`}
          >
            <span>🤖</span> Agente IA (Gemini / RAG)
          </button>
        )}

        {isAdmin && (
          <button
            onClick={() => setActiveTab('payments')}
            className={`pb-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${ activeTab === 'payments' ? 'border-sky-500 text-white' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-200' }`}
          >
            <span>💳</span> Pasarelas de Pago
          </button>
        )}

        {isAdmin && (
          <button
            onClick={() => setActiveTab('webhooks')}
            className={`pb-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'webhooks'
                ? 'border-brand-primary text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>⚡</span> Integraciones y Webhooks (n8n)
          </button>
        )}

        {isAdmin && (
          <button
            onClick={() => setActiveTab('email')}
            className={`pb-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'email'
                ? 'border-brand-primary text-slate-900 dark:text-white'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>📧</span> Correo Corporativo (SMTP)
          </button>
        )}

        <button
          onClick={() => setActiveTab('quickReplies')}
          className={`pb-3 text-sm font-bold border-b-2 transition-all flex items-center gap-2 whitespace-nowrap ${
            activeTab === 'quickReplies'
              ? 'border-brand-primary text-slate-900 dark:text-white'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <span>⚡</span> Respuestas Rápidas (/)
        </button>
      </div>

      {/* TAB 1: Marca Blanca e Identidad Visual */}
      {activeTab === 'branding' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
            <div className="flex items-start justify-between gap-3 mb-6">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Marca Blanca e Identidad Visual
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Personaliza logotipo, nombre comercial y paleta corporativa en tiempo real.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRestoreDefaultBranding}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors shrink-0"
              >
                ↺ Restaurar estilo por defecto
              </button>
            </div>

            <form onSubmit={handleSaveBranding} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Nombre de la Organización
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej: Agencia Digital Alpha"
                    required
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:ring-2 focus:ring-brand-primary outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Nombre Comercial (App / Pestaña)
                  </label>
                  <input
                    type="text"
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="Ej: Alpha CRM"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:ring-2 focus:ring-brand-primary outline-none"
                  />
                </div>
              </div>

              {/* Logotipo */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Logotipo Corporativo (PNG / SVG)
                  </label>
                  <label className="cursor-pointer px-3 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors">
                    {uploadingImage ? 'Subiendo...' : '📁 Subir PNG / SVG'}
                    <input
                      type="file"
                      accept="image/png,image/svg+xml,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleBrandingFileUpload(e.target.files?.[0], 'logo')}
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://tudominio.com/logo.png o /uploads/branding/..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:ring-2 focus:ring-brand-primary outline-none"
                />
              </div>

              {/* Favicon */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Favicon de Pestaña (Opcional)
                  </label>
                  <label className="cursor-pointer px-3 py-1 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors">
                    📁 Subir Favicon
                    <input
                      type="file"
                      accept="image/png,image/svg+xml,image/x-icon"
                      className="hidden"
                      onChange={(e) => handleBrandingFileUpload(e.target.files?.[0], 'favicon')}
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={faviconUrl}
                  onChange={(e) => setFaviconUrl(e.target.value)}
                  placeholder="https://tudominio.com/favicon.png"
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:ring-2 focus:ring-brand-primary outline-none"
                />
              </div>

              {/* Selectores Visuales de Color */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Color Primario
                  </label>
                  <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5">
                    <input
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0"
                    />
                    <input
                      type="text"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="bg-transparent border-0 text-xs font-mono text-slate-900 dark:text-white focus:outline-none w-full"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Color Secundario
                  </label>
                  <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5">
                    <input
                      type="color"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0"
                    />
                    <input
                      type="text"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="bg-transparent border-0 text-xs font-mono text-slate-900 dark:text-white focus:outline-none w-full"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Color Acento
                  </label>
                  <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="w-7 h-7 rounded-lg cursor-pointer bg-transparent border-0"
                    />
                    <input
                      type="text"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="bg-transparent border-0 text-xs font-mono text-slate-900 dark:text-white focus:outline-none w-full"
                    />
                  </div>
                </div>
              </div>

              {/* Presets */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-2">
                  Paletas Corporativas Predefinidas
                </label>
                <div className="flex items-center gap-2 flex-wrap">
                  {colorPresets.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => {
                        setPrimaryColor(preset.hex);
                        setSecondaryColor(preset.sec);
                        setAccentColor(preset.acc);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
                        primaryColor.toLowerCase() === preset.hex.toLowerCase()
                          ? 'border-brand-primary text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 ring-2 ring-brand-primary/40'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {brandingSuccess && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                  <span>✓</span> Marca Blanca actualizada en tiempo real en toda la plataforma.
                </div>
              )}

              <button
                type="submit"
                disabled={savingBranding}
                style={{ backgroundColor: primaryColor }}
                className="w-full py-3 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md hover:opacity-95 transition-all"
              >
                {savingBranding ? 'Guardando cambios...' : 'Guardar Identidad de Marca'}
              </button>
            </form>
          </div>

          {/* Vista Previa Dual Claro / Oscuro */}
          <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
            <div>
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Vista Previa Instantánea (Claro / Oscuro)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Verifica el contraste de tu logotipo y color primario en ambos modos.
              </p>
            </div>

            {/* Preview Modo Claro */}
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <div className="flex items-center gap-2">
                  {logoUrl ? (
                    <img src={logoUrl} alt="Logo Claro" className="h-7 max-w-[130px] object-contain" />
                  ) : (
                    <>
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-black text-xs"
                        style={{ backgroundColor: primaryColor }}
                      >
                        {(brandName || name || 'M').charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-extrabold text-slate-900">
                        {brandName || name || 'Mi Marca'}
                      </span>
                    </>
                  )}
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                  ☀️ Claro
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="px-3 py-1.5 rounded-xl text-white text-xs font-bold shadow-sm"
                  style={{ backgroundColor: primaryColor }}
                >
                  📊 Dashboard Activo
                </div>
                <div
                  className="px-2.5 py-1.5 rounded-xl text-white text-xs font-semibold"
                  style={{ backgroundColor: secondaryColor }}
                >
                  Botón Secundario
                </div>
              </div>
            </div>

            {/* Preview Modo Oscuro */}
            <div className="bg-[#0B0F19] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  {logoUrl ? (
                    <img src={logoUrl} alt="Logo Oscuro" className="h-7 max-w-[130px] object-contain" />
                  ) : (
                    <>
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-black text-xs"
                        style={{ backgroundColor: primaryColor }}
                      >
                        {(brandName || name || 'M').charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {brandName || name || 'Mi Marca'}
                      </span>
                    </>
                  )}
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300">
                  🌙 Oscuro
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className="px-3 py-1.5 rounded-xl text-white text-xs font-bold shadow-sm"
                  style={{ backgroundColor: primaryColor }}
                >
                  📊 Dashboard Activo
                </div>
                <div
                  className="px-2.5 py-1.5 rounded-xl text-white text-xs font-semibold"
                  style={{ backgroundColor: accentColor }}
                >
                  Badge Acento
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Conexión Meta WhatsApp */}
      {activeTab === 'integrations' && isAdmin && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 lg:p-8 shadow-xl space-y-6">
          <div className="flex items-start justify-between border-b border-slate-200/80 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Credenciales de Meta WhatsApp Business</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Almacenamiento directo y cifrado en el modelo Organization. Permite que cada cliente tenga su propio número de WhatsApp activo.
              </p>
            </div>
            <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-950 text-emerald-400 border border-emerald-800">
              AES-256-GCM
            </span>
          </div>

          <div className="bg-slate-50 dark:bg-[#1E293B]/90 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4 text-xs space-y-1.5">
            <p className="font-bold text-slate-700 dark:text-slate-300">URL del Webhook de Meta:</p>
            <div className="flex items-center gap-2">
              <code className="bg-white dark:bg-[#0F172A] px-3 py-1.5 rounded-lg text-sky-400 font-mono text-xs flex-1 truncate">
                {webhookCallbackUrl}
              </code>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(webhookCallbackUrl)}
                className="px-3 py-1.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-600 text-slate-900 dark:text-white rounded-lg font-bold text-xs"
              >
                Copiar
              </button>
            </div>
          </div>

          {loadingIntegration ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs">Cargando credenciales...</div>
          ) : (
            <form onSubmit={handleSaveIntegration} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                    Meta App ID
                  </label>
                  <input
                    type="text"
                    value={integration.metaAppId || ''}
                    onChange={(e) => setIntegration({ ...integration, metaAppId: e.target.value })}
                    placeholder="123456789012345"
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                    WhatsApp Phone Number ID (waPhoneNumberId)
                  </label>
                  <input
                    type="text"
                    value={integration.waPhoneNumberId || ''}
                    onChange={(e) => setIntegration({ ...integration, waPhoneNumberId: e.target.value })}
                    placeholder="ID único del número de teléfono en Meta"
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Utilizado para aislar y enrutar los webhooks a esta organización.</p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                    WhatsApp Business Account ID (WABA ID)
                  </label>
                  <input
                    type="text"
                    value={integration.wabaId || ''}
                    onChange={(e) => setIntegration({ ...integration, wabaId: e.target.value })}
                    placeholder="WABA ID en Meta Business Manager (ej. 109823481923)"
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Obligatorio para enviar, sincronizar y aprobar Plantillas Oficiales de WhatsApp por API.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                  Webhook Verify Token
                </label>
                <input
                  type="text"
                  value={integration.webhookVerifyToken || ''}
                  onChange={(e) => setIntegration({ ...integration, webhookVerifyToken: e.target.value })}
                  placeholder="Token de verificación configurado en Meta Developers"
                  className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Meta App Secret (metaAppSecret)
                    </label>
                    {integration.hasMetaAppSecret && (
                      <span className="text-[11px] font-bold text-emerald-400">● Configurado y Cifrado</span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={metaAppSecret}
                    onChange={(e) => setMetaAppSecret(e.target.value)}
                    placeholder={integration.hasMetaAppSecret ? '•••••••••••••••••••••••• (sin cambios)' : 'Introduce el App Secret'}
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      WhatsApp Access Token (waAccessToken)
                    </label>
                    {integration.hasWaAccessToken && (
                      <span className="text-[11px] font-bold text-emerald-400">● Configurado y Cifrado</span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={waAccessToken}
                    onChange={(e) => setWaAccessToken(e.target.value)}
                    placeholder={integration.hasWaAccessToken ? '•••••••••••••••••••••••• (sin cambios)' : 'Token permanente de usuario de sistema'}
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                </div>
              </div>

              {integrationSuccess && (
                <div className="p-3 bg-emerald-950/80 border border-emerald-800/80 rounded-xl text-xs font-bold text-emerald-400 flex items-center gap-2">
                  <span>✓</span> Credenciales de Meta almacenadas y encriptadas con éxito en el modelo Organization.
                </div>
              )}

              <button
                type="submit"
                disabled={savingIntegration}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-950 transition-all"
              >
                {savingIntegration ? 'Guardando y cifrando...' : 'Guardar Credenciales de WhatsApp'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 3: Agente de Inteligencia Artificial (AiConfig) */}
      {activeTab === 'ai' && isAdmin && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 lg:p-8 shadow-xl space-y-6">
          <div className="flex items-start justify-between border-b border-slate-200/80 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Agente de IA y Respuestas Automáticas</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Configura el cerebro de IA (Gemini / OpenAI / Claude) para responder automáticamente chats entrantes de WhatsApp con conocimiento contextual de tu empresa.
              </p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer bg-white dark:bg-[#1E293B] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Agente Activo:</span>
              <input
                type="checkbox"
                checked={aiConfig.isActive}
                onChange={(e) => setAiConfig({ ...aiConfig, isActive: e.target.checked })}
                className="w-4 h-4 text-sky-600 rounded focus:ring-sky-500"
              />
            </label>
          </div>

          {loadingAi ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs">Cargando configuración de IA...</div>
          ) : (
            <form onSubmit={handleSaveAi} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                    Proveedor de Inteligencia Artificial (aiProvider)
                  </label>
                  <select
                    value={aiConfig.aiProvider}
                    onChange={(e) => setAiConfig({ ...aiConfig, aiProvider: e.target.value })}
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                  >
                    <option value="META_MUSE">Meta Muse (Agente Autónomo Meta AI - Nativo)</option>
                    <option value="GEMINI">Google Gemini (Ultrarápido y Económico)</option>
                    <option value="OPENAI">OpenAI (GPT-4o / GPT-4o-mini)</option>
                    <option value="CLAUDE">Anthropic Claude</option>
                    <option value="CUSTOM">Custom Webhook / N8N</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      API Key del Proveedor (apiKeyCipher)
                    </label>
                    {aiConfig.hasApiKey && (
                      <span className="text-[11px] font-bold text-emerald-400">● Configurada y Cifrada</span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={aiApiKey}
                    onChange={(e) => setAiApiKey(e.target.value)}
                    placeholder={aiConfig.hasApiKey ? '•••••••••••••••••••••••• (sin cambios)' : 'AIzaSy... o sk-...'}
                    className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Se encripta de forma segura con AES-256-GCM.</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                  Prompt de Sistema (systemPrompt)
                </label>
                <textarea
                  rows={4}
                  value={aiConfig.systemPrompt}
                  onChange={(e) => setAiConfig({ ...aiConfig, systemPrompt: e.target.value })}
                  placeholder="Instrucciones precisas para el comportamiento, tono y límites del agente..."
                  className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none font-mono text-xs leading-relaxed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                  Base de Conocimiento Corporativa / RAG (knowledgeBase)
                </label>
                <textarea
                  rows={5}
                  value={aiConfig.knowledgeBase}
                  onChange={(e) => setAiConfig({ ...aiConfig, knowledgeBase: e.target.value })}
                  placeholder='Introduce información de productos, precios o preguntas frecuentes en formato JSON o texto:&#10;{&#10;  "servicios": ["Desarrollo Web", "CRM", "Marketing"],&#10;  "horario": "Lun-Vie 9:00 a 18:00",&#10;  "politica_garantia": "30 días"&#10;}'
                  className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-sky-500 outline-none font-mono text-xs leading-relaxed"
                />
              </div>

              {aiSuccess && (
                <div className="p-3 bg-emerald-950/80 border border-emerald-800/80 rounded-xl text-xs font-bold text-emerald-400 flex items-center gap-2">
                  <span>✓</span> Configuración del Agente IA (AiConfig) guardada y sincronizada exitosamente.
                </div>
              )}

              <button
                type="submit"
                disabled={savingAi}
                className="w-full py-3 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-lg shadow-purple-950 transition-all"
              >
                {savingAi ? 'Guardando configuración de IA...' : 'Guardar Agente de Inteligencia Artificial'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 4: Pasarelas de Pago */}
      {activeTab === 'payments' && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-1">
              Métodos de Cobro y Pasarelas de Pago
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Activa los canales financieros autorizados para tu organización. Los datos públicos serán comunicados automáticamente por el Asistente IA en WhatsApp e Instagram cuando un prospecto solicite pagar.
            </p>
          </div>

          {loadingPayments ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-sm">
              Cargando pasarelas de pago...
            </div>
          ) : (
            <form onSubmit={handleSavePayments} className="space-y-6">
              {/* 1. Pago Móvil */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">📱</span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Pago Móvil (Venezuela / Bolívares)</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Transferencias interbancarias inmediatas en Bolívares (P2P / C2P)</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payments.allowPagoMovil}
                      onChange={(e) => setPayments({ ...payments, allowPagoMovil: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-white dark:bg-[#1E293B] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                {payments.allowPagoMovil && (
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                      Datos de Pago Móvil (pagoMovilData)
                    </label>
                    <textarea
                      rows={3}
                      value={payments.pagoMovilData}
                      onChange={(e) => setPayments({ ...payments, pagoMovilData: e.target.value })}
                      placeholder={"Banco: Banesco (0134)\nTeléfono: 0414-1234567\nCédula / RIF: V-12345678\nTitular: Mi Empresa"}
                      className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-emerald-500 outline-none font-mono text-xs leading-relaxed"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      El Asistente IA compartirá este texto exacto cuando el cliente solicite pagar por Pago Móvil.
                    </p>
                  </div>
                )}
              </div>

              {/* 2. Zelle */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">💵</span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Zelle (Estados Unidos / USD)</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Transferencias directas en dólares desde cuentas bancarias de EE.UU.</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payments.allowZelle}
                      onChange={(e) => setPayments({ ...payments, allowZelle: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-white dark:bg-[#1E293B] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
                  </label>
                </div>

                {payments.allowZelle && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                        Correo Electrónico Registrado en Zelle
                      </label>
                      <input
                        type="email"
                        value={payments.zelleEmail}
                        onChange={(e) => setPayments({ ...payments, zelleEmail: e.target.value })}
                        placeholder="pagos@tuempresa.com"
                        className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                        Nombre del Beneficiario / Titular
                      </label>
                      <input
                        type="text"
                        value={payments.zelleBeneficiary}
                        onChange={(e) => setPayments({ ...payments, zelleBeneficiary: e.target.value })}
                        placeholder="Tu Empresa LLC"
                        className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Binance Pay */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">🪙</span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Binance Pay (Criptomonedas / USDT)</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Cobros instantáneos en USDT o stablecoins mediante API de Binance Pay</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payments.allowBinance}
                      onChange={(e) => setPayments({ ...payments, allowBinance: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-white dark:bg-[#1E293B] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>

                {payments.allowBinance && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                            Binance API Key
                          </label>
                          {payments.hasBinanceApiKey && (
                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-800/60">
                              ✓ Cifrado AES-256
                            </span>
                          )}
                        </div>
                        <input
                          type="password"
                          value={binanceApiKey}
                          onChange={(e) => setBinanceApiKey(e.target.value)}
                          placeholder={payments.hasBinanceApiKey ? '•••••••••••••••••••••••• (sin cambios)' : 'Introduce tu API Key de Binance Pay'}
                          className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                            Binance Secret Key
                          </label>
                          {payments.hasBinanceSecretKey && (
                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-800/60">
                              ✓ Cifrado AES-256
                            </span>
                          )}
                        </div>
                        <input
                          type="password"
                          value={binanceSecretKey}
                          onChange={(e) => setBinanceSecretKey(e.target.value)}
                          placeholder={payments.hasBinanceSecretKey ? '•••••••••••••••••••••••• (sin cambios)' : 'Introduce tu Secret Key de Binance Pay'}
                          className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Cashea */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">🛍️</span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">Cashea (Cuotas sin Interés)</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Plataforma BNPL (Compra ahora y paga después) líder en Latinoamérica</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payments.allowCashea}
                      onChange={(e) => setPayments({ ...payments, allowCashea: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-white dark:bg-[#1E293B] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-yellow-500"></div>
                  </label>
                </div>

                {payments.allowCashea && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                        Cashea Store ID (ID de Comercio)
                      </label>
                      <input
                        type="text"
                        value={payments.casheaStoreId}
                        onChange={(e) => setPayments({ ...payments, casheaStoreId: e.target.value })}
                        placeholder="Ej: cashea-store-0091"
                        className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-yellow-500 outline-none"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          Cashea API Key
                        </label>
                        {payments.hasCasheaApiKey && (
                          <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-800/60">
                            ✓ Cifrado AES-256
                          </span>
                        )}
                      </div>
                      <input
                        type="password"
                        value={casheaApiKey}
                        onChange={(e) => setCasheaApiKey(e.target.value)}
                        placeholder={payments.hasCasheaApiKey ? '•••••••••••••••••••••••• (sin cambios)' : 'Token o API Key de Cashea'}
                        className="w-full px-4 py-2.5 bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-500 text-sm focus:ring-2 focus:ring-yellow-500 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {paymentsSuccess && (
                <div className="p-3 bg-emerald-950/80 border border-emerald-800/80 rounded-xl text-xs font-bold text-emerald-400 flex items-center gap-2">
                  <span>✓</span> Métodos de cobro y pasarelas guardadas exitosamente en la base de datos.
                </div>
              )}

              <button
                type="submit"
                disabled={savingPayments}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-lg shadow-emerald-950 transition-all"
              >
                {savingPayments ? 'Guardando pasarelas...' : 'Guardar Configuración de Pagos'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 5: Integraciones y Webhooks (n8n) */}
      {activeTab === 'webhooks' && isAdmin && (
        <div className="space-y-6">
          {/* Aviso discreto para desarrolladores */}
          <div className="px-4 py-3 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2.5">
              <span className="text-base">🛠️</span>
              <span>
                <strong className="text-slate-800 dark:text-slate-200">Sección Avanzada para Desarrolladores y Automatizaciones Externas</strong> — Conecta flujos de n8n, Make o Zapier mediante API Tokens aislados por organización y webhooks firmados con HMAC-SHA256.
              </span>
            </div>
          </div>

          {loadingWebhooks ? (
            <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-10 text-center text-slate-500 dark:text-slate-400 text-sm">
              Cargando configuración de integraciones y webhooks...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Bloque Izquierdo: Webhook Entrante (n8n -> CRM) */}
              <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
                <div className="border-b border-slate-200/80 dark:border-slate-800 pb-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>📥</span> API Entrante (n8n → CRM)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Permite que n8n cree o actualice contactos y los mueva en el Pipeline automáticamente.
                  </p>
                </div>

                {/* Endpoint URL exacto */}
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Endpoint REST (POST)
                  </label>
                  <div className="flex items-center gap-2 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl px-3 py-2">
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono text-[10px] font-bold">
                      POST
                    </span>
                    <code className="text-xs font-mono text-sky-300 truncate flex-1">
                      {`${window.location.origin}/api/webhooks/n8n`}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyText(`${window.location.origin}/api/webhooks/n8n`, 'endpoint')}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-semibold shrink-0"
                    >
                      {copiedField === 'endpoint' ? '✓ Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>

                {/* Generación / Rotación de API Token */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Bearer API Token (SHA-256)
                    </label>
                    {webhookSettings.hasApiToken && (
                      <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/50">
                        Activo: {webhookSettings.n8nApiTokenPrefix}••••••••
                      </span>
                    )}
                  </div>

                  {generatedToken && (
                    <div className="p-3.5 bg-amber-950/30 border border-amber-600/50 rounded-xl space-y-2">
                      <p className="text-[11px] font-bold text-amber-300">
                        ⚠️ Copia este token ahora. Por seguridad no volverá a mostrarse completo:
                      </p>
                      <div className="flex items-center gap-2 bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-lg px-3 py-2">
                        <code className="text-xs font-mono text-emerald-300 break-all flex-1">
                          {generatedToken}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopyText(generatedToken, 'token')}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold shrink-0"
                        >
                          {copiedField === 'token' ? '✓ Copiado' : 'Copiar Token'}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleRotateN8nToken}
                    disabled={rotatingToken}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 transition-all"
                  >
                    {rotatingToken
                      ? 'Generando token seguro...'
                      : webhookSettings.hasApiToken
                      ? '🔄 Rotar API Token (Invalidar anterior)'
                      : '🔑 Generar API Token para n8n'}
                  </button>
                </div>

                {/* Ejemplo de Payload JSON */}
                <div className="bg-white dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 rounded-xl p-3.5 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                    Ejemplo de Headers & Body JSON en nodo HTTP Request de n8n
                  </span>
                  <pre className="text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto leading-relaxed">
{`Authorization: Bearer <TU_API_TOKEN>

{
  "name": "Carlos Mendoza",
  "phone": "+584121234567",
  "email": "carlos@empresa.com",
  "tag": "Lead-n8n",
  "stageName": "Nuevo Lead",
  "customFields": { "origen": "Meta Ads" },
  "notes": "Registrado desde flujo automático"
}`}
                  </pre>
                </div>
              </div>

              {/* Bloque Derecho: Webhooks Salientes (CRM -> n8n) */}
              <form
                onSubmit={handleSaveWebhooks}
                className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 shadow-xl space-y-5"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>📤</span> Webhooks Salientes (CRM → n8n)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Notifica en tiempo real a n8n cuando ingresen leads o avancen en el embudo.
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
                    <input
                      type="checkbox"
                      checked={webhookSettings.isWebhookActive}
                      onChange={(e) =>
                        setWebhookSettings((prev) => ({ ...prev, isWebhookActive: e.target.checked }))
                      }
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-white dark:bg-[#1E293B] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500"></div>
                  </label>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                    URL del Nodo Webhook en n8n
                  </label>
                  <input
                    type="url"
                    value={webhookSettings.outgoingWebhookUrl}
                    onChange={(e) =>
                      setWebhookSettings((prev) => ({ ...prev, outgoingWebhookUrl: e.target.value }))
                    }
                    placeholder="https://n8n.tudominio.com/webhook/crm-eventos"
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white placeholder-slate-500 focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Secreto de Firma HMAC-SHA256 (Opcional)
                    </label>
                    {webhookSettings.hasOutgoingWebhookSecret && (
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-800/60">
                        ✓ Cifrado AES-256
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={outgoingWebhookSecret}
                    onChange={(e) => setOutgoingWebhookSecret(e.target.value)}
                    placeholder={
                      webhookSettings.hasOutgoingWebhookSecret
                        ? '•••••••••••••••• (sin cambios)'
                        : 'Clave opcional para header X-CRM-Signature'
                    }
                    className="w-full px-3.5 py-2.5 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-500 focus:ring-2 focus:ring-sky-500 outline-none"
                  />
                </div>

                {/* Selección de Eventos */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Eventos Activos a Disparar
                  </label>
                  <div className="space-y-2">
                    {[
                      {
                        key: 'LEAD_CREATED',
                        title: 'LEAD_CREATED',
                        desc: 'Al crear un contacto manual o capturar un lead en formularios web.',
                      },
                      {
                        key: 'STAGE_CHANGED',
                        title: 'STAGE_CHANGED',
                        desc: 'Al agregar o mover una oportunidad entre etapas del Pipeline.',
                      },
                      {
                        key: 'DEAL_WON',
                        title: 'DEAL_WON',
                        desc: 'Cuando un trato llega a una etapa marcada como Ganada (isWon).',
                      },
                    ].map((ev) => {
                      const checked = webhookSettings.webhookEvents.includes(ev.key);
                      return (
                        <label
                          key={ev.key}
                          className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${ checked ? 'bg-sky-950/25 border-sky-700/60' : 'bg-slate-950/60 border-slate-200/80 dark:border-slate-800 hover:border-slate-700' }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleWebhookEvent(ev.key)}
                            className="mt-0.5 w-4 h-4 rounded bg-white dark:bg-[#1E293B] border-slate-300 dark:border-slate-600 text-sky-500 cursor-pointer"
                          />
                          <div>
                            <div className="text-xs font-mono font-bold text-slate-900 dark:text-white">{ev.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{ev.desc}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Resultado de Prueba en Vivo */}
                {testResult && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs space-y-1 ${ testResult.ok ? 'bg-emerald-950/50 border-emerald-700/70 text-emerald-300' : 'bg-rose-950/50 border-rose-700/70 text-rose-300' }`}
                  >
                    <div className="font-bold flex items-center justify-between">
                      <span>
                        {testResult.ok
                          ? `✅ Respuesta ${testResult.statusCode} ${testResult.statusText || 'OK'}`
                          : `❌ Error ${testResult.statusCode || ''} ${testResult.error || testResult.statusText || ''}`}
                      </span>
                      {testResult.durationMs !== undefined && (
                        <span className="font-mono text-[10px] opacity-80">{testResult.durationMs} ms</span>
                      )}
                    </div>
                    {testResult.responseBody && (
                      <pre className="text-[10px] font-mono opacity-85 truncate pt-1">
                        {testResult.responseBody}
                      </pre>
                    )}
                  </div>
                )}

                {webhooksSuccess && (
                  <div className="p-3 bg-emerald-950/80 border border-emerald-800/80 rounded-xl text-xs font-bold text-emerald-400">
                    ✓ Configuración de Webhooks guardada exitosamente.
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleTestWebhook}
                    disabled={testingWebhook || !webhookSettings.outgoingWebhookUrl}
                    className="sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold bg-white dark:bg-[#1E293B] hover:bg-slate-200/80 dark:hover:bg-slate-700 disabled:opacity-50 text-sky-300 border border-slate-200 dark:border-slate-700 transition-all flex items-center justify-center gap-1.5"
                  >
                    <span>⚡</span>
                    <span>{testingWebhook ? 'Enviando...' : 'Enviar prueba'}</span>
                  </button>
                  <button
                    type="submit"
                    disabled={savingWebhooks}
                    className="flex-1 py-2.5 px-5 bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-lg transition-all"
                  >
                    {savingWebhooks ? 'Guardando...' : 'Guardar Configuración de Webhooks'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: Correo Corporativo (SMTP) */}
      {activeTab === 'email' && isAdmin && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 lg:p-8 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📧</span> Correo Corporativo (SMTP)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Conecta tu cuenta corporativa para enviar correos y adjuntar cotizaciones PDF directamente desde el CRM.
              </p>
            </div>
            <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-400 dark:border-emerald-800 self-start">
              AES-256-GCM
            </span>
          </div>

          {/* Presets rápidos de 1 clic */}
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
              Presets Rápidos de Un Clic
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applySmtpPreset('gmail')}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition"
              >
                Gmail / Google Workspace (465 SSL)
              </button>
              <button
                type="button"
                onClick={() => applySmtpPreset('outlook')}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition"
              >
                Outlook / Office 365 (587 STARTTLS)
              </button>
              <button
                type="button"
                onClick={() => applySmtpPreset('cpanel')}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 transition"
              >
                Servidor Propio (cPanel 465 SSL)
              </button>
            </div>
          </div>

          {loadingEmailCfg ? (
            <div className="py-8 text-center text-xs text-slate-400">Cargando configuración SMTP...</div>
          ) : (
            <form onSubmit={handleSaveEmailSettings} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Servidor SMTP (Host) *
                  </label>
                  <input
                    type="text"
                    required
                    value={emailConfig.smtpHost}
                    onChange={(e) => setEmailConfig({ ...emailConfig, smtpHost: e.target.value })}
                    placeholder="smtp.gmail.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Puerto *
                  </label>
                  <input
                    type="number"
                    required
                    value={emailConfig.smtpPort}
                    onChange={(e) => setEmailConfig({ ...emailConfig, smtpPort: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Usuario SMTP *
                  </label>
                  <input
                    type="text"
                    required
                    value={emailConfig.smtpUser}
                    onChange={(e) => setEmailConfig({ ...emailConfig, smtpUser: e.target.value })}
                    placeholder="ventas@tuempresa.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      Contraseña / App Password
                    </label>
                    {emailConfig.hasPassword && (
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        ✓ Cifrado AES-256
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={smtpPass}
                    onChange={(e) => setSmtpPass(e.target.value)}
                    placeholder={emailConfig.hasPassword ? '•••••••••••• (sin cambios)' : 'Contraseña SMTP o App Password'}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Nombre Remitente
                  </label>
                  <input
                    type="text"
                    value={emailConfig.fromName}
                    onChange={(e) => setEmailConfig({ ...emailConfig, fromName: e.target.value })}
                    placeholder="Equipo Comercial"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                    Correo Remitente (From) *
                  </label>
                  <input
                    type="email"
                    required
                    value={emailConfig.fromEmail}
                    onChange={(e) => setEmailConfig({ ...emailConfig, fromEmail: e.target.value })}
                    placeholder="ventas@tuempresa.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailConfig.smtpSecure}
                    onChange={(e) => setEmailConfig({ ...emailConfig, smtpSecure: e.target.checked })}
                    className="w-4 h-4 rounded"
                  />
                  <span>Usar SSL/TLS directo (Puerto 465)</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailConfig.isActive}
                    onChange={(e) => setEmailConfig({ ...emailConfig, isActive: e.target.checked })}
                    className="w-4 h-4 rounded"
                  />
                  <span>Servicio SMTP Activo</span>
                </label>
              </div>

              {emailCfgMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold border ${
                    emailCfgMsg.type === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {emailCfgMsg.text}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleTestEmailSettings}
                  disabled={testingEmailCfg || !emailConfig.smtpHost}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 disabled:opacity-50"
                >
                  {testingEmailCfg ? 'Enviando prueba...' : '⚡ Enviar correo de prueba'}
                </button>
                <button
                  type="submit"
                  disabled={savingEmailCfg}
                  style={{ backgroundColor: primaryColor }}
                  className="flex-1 py-2.5 px-5 text-white font-bold text-xs rounded-xl shadow-md hover:opacity-95 disabled:opacity-50"
                >
                  {savingEmailCfg ? 'Guardando...' : 'Guardar Configuración SMTP'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB: RESPUESTAS RÁPIDAS (/) */}
      {activeTab === 'quickReplies' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              ⚡ Respuestas Rápidas con Comandos (/)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Crea atajos para que tu equipo responda en 1 segundo escribiendo <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">/comando</code> en el chat. Puedes usar <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">{'{{contact.name}}'}</code> para insertar el nombre del cliente.
            </p>

            <form onSubmit={handleSaveQuickReply} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Comando (sin espacios) *
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] overflow-hidden">
                    <span className="px-3 text-sm font-mono font-bold text-slate-400">/</span>
                    <input
                      type="text"
                      required
                      value={qrForm.shortcut}
                      onChange={(e) => setQrForm({ ...qrForm, shortcut: e.target.value.replace(/\s+/g, '') })}
                      placeholder="pagomovil"
                      className="w-full py-2 pr-3 bg-transparent text-xs font-mono text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Título descriptivo *
                  </label>
                  <input
                    type="text"
                    required
                    value={qrForm.title}
                    onChange={(e) => setQrForm({ ...qrForm, title: e.target.value })}
                    placeholder="Datos Pago Móvil BDV"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Categoría
                  </label>
                  <select
                    value={qrForm.category}
                    onChange={(e) => setQrForm({ ...qrForm, category: e.target.value })}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs text-slate-900 dark:text-white outline-none"
                  >
                    <option value="PAGOS">💳 PAGOS</option>
                    <option value="VENTAS">💼 VENTAS</option>
                    <option value="SOPORTE">🛠️ SOPORTE</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Contenido del mensaje *
                </label>
                <textarea
                  rows={4}
                  required
                  value={qrForm.content}
                  onChange={(e) => setQrForm({ ...qrForm, content: e.target.value })}
                  placeholder="Hola {{contact.name}}, nuestros datos de Pago Móvil son..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F172A] text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              {qrMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold border ${
                    qrMsg.type === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {qrMsg.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                {qrForm.id && (
                  <button
                    type="button"
                    onClick={() => setQrForm({ id: null, shortcut: '', title: '', category: 'VENTAS', content: '' })}
                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    Cancelar edición
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingQr}
                  style={{ backgroundColor: primaryColor }}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-90 disabled:opacity-50"
                >
                  {savingQr ? 'Guardando...' : qrForm.id ? 'Actualizar Atajo' : '+ Crear Atajo'}
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              Atajos Configurados ({quickReplies.length})
            </h3>
            {loadingQr ? (
              <p className="text-xs text-slate-500">Cargando respuestas rápidas...</p>
            ) : quickReplies.length === 0 ? (
              <p className="text-xs text-slate-500">No hay respuestas rápidas configuradas todavía.</p>
            ) : (
              <div className="space-y-2.5">
                {quickReplies.map((qr) => (
                  <div
                    key={qr.id}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F172A] border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                          /{qr.shortcut}
                        </span>
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {qr.title}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {qr.category}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                        {qr.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setQrForm({
                            id: qr.id,
                            shortcut: qr.shortcut,
                            title: qr.title,
                            category: qr.category || 'VENTAS',
                            content: qr.content,
                          })
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                      >
                        ✏️ Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuickReply(qr.id)}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
