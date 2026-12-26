import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  Save,
  Building2,
  Download,
  Upload,
  Bell,
  CreditCard,
  Sparkles,
  ShieldCheck,
  Activity,
  AlertCircle,
  CheckCircle2,
  Calendar,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType, storage } from '../../lib/firebase';
import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  DEFAULT_PAYMENT_INSTRUCTIONS,
  logActivity,
} from '../../lib/bootstrap';
import { formatDateTime } from '../../lib/helpers';
import { AiModelId, CalendarSystem, NotificationEventType } from '../../types';

interface BusinessSettingsModuleProps {
  onNavigate?: (tab: string) => void;
}

export const BusinessSettingsModule: React.FC<BusinessSettingsModuleProps> = ({ onNavigate }) => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    settings,
    aiSettings,
    aiLogs,
    calendarSystem,
    setCalendarSystem,
    branches,
    clothingTypes,
    laundryServices,
    customers,
    orders,
    payments,
    paymentReceipts,
    expenses,
    pushToast,
  } = useApp();

  const [businessName, setBusinessName] = useState(settings?.businessName || 'Noh Laundry');
  const [tagline, setTagline] = useState(
    settings?.tagline || 'Multi-Branch Commercial & Residential Garment Care'
  );
  const [phone, setPhone] = useState(settings?.phone || '+251 11 662 4890');
  const [email, setEmail] = useState(settings?.email || 'info@nohlaundry.et');
  const [address, setAddress] = useState(
    settings?.address || 'Bole Medhanialem, Cameroon St, Addis Ababa, Ethiopia'
  );
  const [logoUrl, setLogoUrl] = useState(settings?.logoUrl || '');
  const [currencyCode, setCurrencyCode] = useState(settings?.currencyCode || 'ETB');
  const [currencySymbol, setCurrencySymbol] = useState(settings?.currencySymbol || 'ETB');
  const [loyaltyPer100, setLoyaltyPer100] = useState(settings?.loyaltyPointsPer100 ?? 5);
  const [loyaltyValue, setLoyaltyValue] = useState(settings?.loyaltyPointValue ?? 1);
  const [methodsText, setMethodsText] = useState(
    (settings?.paymentMethods || ['Telebirr', 'CBE Birr', 'Bank Transfer', 'Cash']).join(', ')
  );
  const [paymentInstructions, setPaymentInstructions] = useState(
    settings?.paymentInstructions || DEFAULT_PAYMENT_INSTRUCTIONS
  );
  const [smsEnabled, setSmsEnabled] = useState(settings?.notificationConfig?.smsEnabled ?? true);
  const [emailEnabled, setEmailEnabled] = useState(
    settings?.notificationConfig?.emailEnabled ?? true
  );
  const [providerName, setProviderName] = useState(
    settings?.notificationConfig?.providerName || 'AfroMessage SMS Gateway + SendGrid Email'
  );
  const [senderId, setSenderId] = useState(settings?.notificationConfig?.senderId || 'NOHLAUNDRY');
  const [templates, setTemplates] = useState<Record<NotificationEventType, string>>({
    ...DEFAULT_NOTIFICATION_TEMPLATES,
    ...(settings?.notificationConfig?.templates || {}),
  });

  const [defaultCalendar, setDefaultCalendar] = useState<CalendarSystem>(
    settings?.defaultCalendar || calendarSystem || 'gregorian'
  );
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Super Admin AI Assistant configuration state
  const [aiEnabled, setAiEnabled] = useState<boolean>(aiSettings?.enabled ?? true);
  const [aiModel, setAiModel] = useState<AiModelId>(aiSettings?.model || 'gemini-4-hydrogen');
  const [aiAssistantName, setAiAssistantName] = useState<string>(
    aiSettings?.assistantName || 'Noh Laundry AI Assistant'
  );
  const [aiSystemInstructions, setAiSystemInstructions] = useState<string>(
    aiSettings?.systemInstructions || ''
  );
  const [savingAi, setSavingAi] = useState(false);
  const [aiServerStatus, setAiServerStatus] = useState<{
    checked: boolean;
    configured: boolean;
    provider: string;
    error?: string;
  }>({ checked: false, configured: false, provider: 'Google Gemini (@google/genai)' });

  useEffect(() => {
    if (!settings) return;
    setBusinessName(settings.businessName || 'Noh Laundry');
    setTagline(settings.tagline || '');
    setPhone(settings.phone || '');
    setEmail(settings.email || '');
    setAddress(settings.address || '');
    setLogoUrl(settings.logoUrl || '');
    setCurrencyCode(settings.currencyCode || 'ETB');
    setCurrencySymbol(settings.currencySymbol || 'ETB');
    setLoyaltyPer100(settings.loyaltyPointsPer100 ?? 5);
    setLoyaltyValue(settings.loyaltyPointValue ?? 1);
    setMethodsText((settings.paymentMethods || []).join(', '));
    setPaymentInstructions(settings.paymentInstructions || DEFAULT_PAYMENT_INSTRUCTIONS);
    if (settings.defaultCalendar === 'ethiopian' || settings.defaultCalendar === 'gregorian') {
      setDefaultCalendar(settings.defaultCalendar);
    }
    if (settings.notificationConfig) {
      setSmsEnabled(settings.notificationConfig.smsEnabled);
      setEmailEnabled(settings.notificationConfig.emailEnabled);
      setProviderName(settings.notificationConfig.providerName);
      setSenderId(settings.notificationConfig.senderId);
      setTemplates({ ...DEFAULT_NOTIFICATION_TEMPLATES, ...settings.notificationConfig.templates });
    }
  }, [settings]);

  useEffect(() => {
    if (!aiSettings) return;
    setAiEnabled(aiSettings.enabled);
    setAiModel(aiSettings.model || 'gemini-4-hydrogen');
    setAiAssistantName(aiSettings.assistantName || 'Noh Laundry AI Assistant');
    setAiSystemInstructions(aiSettings.systemInstructions || '');
  }, [aiSettings]);

  useEffect(() => {
    let active = true;
    const loadAiStatus = async () => {
      if (!firebaseUser || !isSuperAdmin) return;
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/ai/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setAiServerStatus({
            checked: true,
            configured: false,
            provider: 'Google Gemini (@google/genai)',
            error: data.error || 'Unable to verify server AI status.',
          });
        } else {
          setAiServerStatus({
            checked: true,
            configured: Boolean(data.configured),
            provider: data.provider || 'Google Gemini (@google/genai)',
          });
        }
      } catch {
        if (!active) return;
        setAiServerStatus({
          checked: true,
          configured: false,
          provider: 'Google Gemini (@google/genai)',
          error: 'Backend AI service unreachable.',
        });
      }
    };
    void loadAiStatus();
    return () => {
      active = false;
    };
  }, [firebaseUser, isSuperAdmin]);

  const aiUsageMetrics = useMemo(() => {
    const total = aiLogs.length;
    const success = aiLogs.filter((l) => l.status === 'success').length;
    const errors = aiLogs.filter((l) => l.status === 'error' || l.status === 'blocked').length;
    const avgLatency =
      total > 0 ? Math.round(aiLogs.reduce((s, l) => s + (l.latencyMs || 0), 0) / total) : 0;
    return { total, success, errors, avgLatency };
  }, [aiLogs]);

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount || !isSuperAdmin) return;
    setSavingAi(true);
    try {
      await setDoc(
        doc(db, 'aiSettings', 'main'),
        {
          enabled: aiEnabled,
          provider: 'Google Gemini',
          model: aiModel,
          assistantName: (aiAssistantName.trim() || 'Noh Laundry AI Assistant').slice(0, 80),
          systemInstructions: aiSystemInstructions.trim().slice(0, 3000),
          readOnlyMode: true,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Updated AI Assistant Settings',
        entityType: 'aiSettings',
        entityId: 'main',
        details: `AI ${aiEnabled ? 'enabled' : 'disabled'} · Model: ${aiModel} · Read-Only Mode enforced`,
      });

      pushToast('success', 'AI Assistant configuration saved to Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'aiSettings/main');
    } finally {
      setSavingAi(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const storageRef = ref(storage, `branding/logo_${Date.now()}_${file.name}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setLogoUrl(url);
      pushToast('success', 'Logo uploaded to Firebase Storage. Click Save Settings to apply.');
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        if (result.length <= 48000) {
          setLogoUrl(result);
          pushToast('info', 'Logo encoded locally. Click Save Settings to apply.');
        } else {
          pushToast(
            'error',
            'Please choose a smaller logo image (under 35KB) or enable Firebase Storage rules.'
          );
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount || !isSuperAdmin) return;
    setSaving(true);
    try {
      const parsedMethods = methodsText
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean)
        .slice(0, 10);

      await setDoc(
        doc(db, 'businessSettings', 'main'),
        {
          businessName: businessName.trim().slice(0, 120),
          tagline: tagline.trim().slice(0, 200),
          phone: phone.trim().slice(0, 40),
          email: email.trim().slice(0, 200),
          address: address.trim().slice(0, 300),
          logoUrl: logoUrl.slice(0, 50000),
          currencyCode: (currencyCode.trim() || 'ETB').slice(0, 10).toUpperCase(),
          currencySymbol: (currencySymbol.trim() || 'ETB').slice(0, 10),
          taxRate: 0,
          defaultDiscountRate: 0,
          loyaltyPointsPer100: Math.max(0, Number(loyaltyPer100) || 0),
          loyaltyPointValue: Math.max(0, Number(loyaltyValue) || 0),
          paymentMethods:
            parsedMethods.length > 0
              ? parsedMethods
              : ['Telebirr', 'CBE Birr', 'Bank Transfer', 'Cash'],
          paymentInstructions: paymentInstructions.trim().slice(0, 1000),
          defaultCalendar,
          notificationConfig: {
            smsEnabled,
            emailEnabled,
            providerName,
            senderId,
            templates,
          },
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: false }
      );
      setCalendarSystem(defaultCalendar);

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Updated Business Settings',
        entityType: 'businessSettings',
        entityId: 'main',
        details: `Updated branding, currency (${currencyCode}), payment instructions, and notification templates.`,
      });

      pushToast('success', 'Noh Laundry system settings saved to Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'businessSettings/main');
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      settings,
      branches,
      clothingTypes,
      laundryServices,
      customers,
      orders,
      payments,
      paymentReceipts,
      expenses,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `noh-laundry-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', 'Full Noh Laundry JSON backup snapshot downloaded.');
  };

  const activeBranchCount = branches.filter((b) => b.isActive).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            System Settings &amp; Notification Templates
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure Noh Laundry branding, ETB currency, customer payment instructions, SMS
            templates, and backups.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportBackup}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Download JSON Backup
        </button>
      </div>

      {/* Main Business Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Laundry Business Name *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Tagline</label>
            <input
              type="text"
              maxLength={200}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Head Office Phone *</label>
            <input
              type="text"
              required
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Business Email *</label>
            <input
              type="email"
              required
              maxLength={200}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-semibold">Head Office Address (shown on receipts) *</label>
            <input
              type="text"
              required
              maxLength={300}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        {/* Logo + Currency + Loyalty */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Business Logo</label>
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer w-full justify-center">
              <Upload className="w-3.5 h-3.5" />
              {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            </label>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Currency Code *</label>
            <input
              type="text"
              required
              maxLength={10}
              value={currencyCode}
              onChange={(e) => {
                setCurrencyCode(e.target.value);
                setCurrencySymbol(e.target.value);
              }}
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Loyalty Pts / 100 {currencyCode}</label>
            <input
              type="number"
              min={0}
              max={1000}
              value={loyaltyPer100}
              onChange={(e) => setLoyaltyPer100(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">1 Point Value ({currencyCode})</label>
            <input
              type="number"
              min={0}
              max={1000}
              step="0.5"
              value={loyaltyValue}
              onChange={(e) => setLoyaltyValue(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        {/* Default Calendar Preference */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="font-display font-semibold text-sm">
                Default Dual Calendar Display
              </h3>
              <p className="text-[11px] text-slate-500">
                Users can still switch anytime between Gregorian (GC) and Ethiopian (EC) calendars from the top bar.
              </p>
            </div>
          </div>
          <select
            aria-label="Default Calendar"
            value={defaultCalendar}
            onChange={(e) => setDefaultCalendar(e.target.value as CalendarSystem)}
            className="px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
          >
            <option value="gregorian">Gregorian Calendar (GC)</option>
            <option value="ethiopian">Ethiopian Calendar (EC / Ge&apos;ez)</option>
          </select>
        </div>

        {/* Payment Methods & Customer Transfer Instructions */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display font-semibold text-sm">
              Payment Methods &amp; Customer Receipt Upload Instructions
            </h3>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold">
              Accepted Payment Methods (comma separated)
            </label>
            <input
              type="text"
              value={methodsText}
              onChange={(e) => setMethodsText(e.target.value)}
              placeholder="Telebirr, CBE Birr, Bank Transfer, Cash"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold">
              Bank / Telebirr Account Instructions (displayed in customer receipt upload modal)
            </label>
            <textarea
              rows={3}
              maxLength={1000}
              value={paymentInstructions}
              onChange={(e) => setPaymentInstructions(e.target.value)}
              placeholder="Telebirr: 0911-000-000 (Noh Laundry) | CBE: 1000123456789 (Noh Laundry PLC)"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        {/* Notification Provider & Message Templates */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display font-semibold text-sm">
              SMS &amp; In-App Notification Templates
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">SMS / Email Gateway Provider</label>
              <input
                type="text"
                value={providerName}
                onChange={(e) => setProviderName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">SMS Sender ID</label>
              <input
                type="text"
                value={senderId}
                onChange={(e) => setSenderId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex items-end gap-5 pb-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={smsEnabled}
                  onChange={(e) => setSmsEnabled(e.target.checked)}
                />
                SMS Alerts
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={emailEnabled}
                  onChange={(e) => setEmailEnabled(e.target.checked)}
                />
                Email Alerts
              </label>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Supported placeholders:{' '}
            <span className="font-mono">
              {'{customerName}'}, {'{orderId}'}, {'{trackingNumber}'}, {'{branchName}'},{' '}
              {'{totalAmount}'}, {'{amountPaid}'}, {'{reason}'}
            </span>
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(Object.keys(DEFAULT_NOTIFICATION_TEMPLATES) as NotificationEventType[]).map((key) => (
              <div key={key} className="space-y-1">
                <label className="text-[11px] font-semibold capitalize text-slate-600 dark:text-slate-400">
                  {key.replace(/_/g, ' ')} Template
                </label>
                <input
                  type="text"
                  value={templates[key] || ''}
                  onChange={(e) =>
                    setTemplates((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving || !isSuperAdmin}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save System Settings'}
          </button>
        </div>
      </form>

      {/* Centralized Branch Management Shortcut */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display font-semibold text-base">
              Branch Network ({activeBranchCount} Active / {branches.length} Total)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create, edit, deactivate, or review revenue and staff assignments for every Noh
              Laundry branch in the dedicated Branch Management module.
            </p>
          </div>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('branches')}
            className="px-4 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg shrink-0 cursor-pointer"
          >
            Manage Branches
          </button>
        )}
      </div>

      {/* Super Admin AI Assistant Configuration, Usage Monitoring & Error Logs */}
      {isSuperAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                  AI Assistant Configuration &amp; Usage Monitoring
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure the Noh Laundry AI Assistant model, custom prompt rules, and review
                  audit/error telemetry. API credentials stay strictly server-side.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {aiServerStatus.checked &&
                (aiServerStatus.configured ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Server Secret Connected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                    <AlertCircle className="w-3.5 h-3.5" />
                    GEMINI_API_KEY Missing
                  </span>
                ))}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Read-Only Enforced
              </span>
            </div>
          </div>

          <form onSubmit={handleSaveAiSettings} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">AI Provider (Server-Side)</label>
                <input
                  type="text"
                  disabled
                  value={aiServerStatus.provider}
                  className="w-full px-3 py-2 text-xs bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Gemini Model</label>
                <select
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value as AiModelId)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen (Recommended)</option>
                  <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Fast / Lite)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Assistant Display Name</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={aiAssistantName}
                  onChange={(e) => setAiAssistantName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <label className="inline-flex items-center gap-2.5 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiEnabled}
                  onChange={(e) => setAiEnabled(e.target.checked)}
                />
                Enable AI Assistant for Super Admins, Branch Admins, and Accountants
              </label>
              <span className="text-[11px] text-slate-500">
                API key managed via server environment (<code className="font-mono">GEMINI_API_KEY</code> in Settings &gt; Secrets)
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold">
                Additional Operational Prompt Instructions (optional)
              </label>
              <textarea
                rows={3}
                maxLength={3000}
                value={aiSystemInstructions}
                onChange={(e) => setAiSystemInstructions(e.target.value)}
                placeholder="Example: Always highlight unpaid balances over 500 ETB and summarize branch comparisons concisely."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingAi}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingAi ? 'Saving AI Settings...' : 'Save AI Configuration'}
              </button>
            </div>
          </form>

          {/* AI Usage & Error Monitoring */}
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display font-semibold text-sm">
                AI Usage &amp; Error Audit Log
              </h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Total Queries</p>
                <p className="font-mono text-lg font-bold mt-0.5">{aiUsageMetrics.total}</p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Successful</p>
                <p className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {aiUsageMetrics.success}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Errors / Blocked</p>
                <p className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                  {aiUsageMetrics.errors}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500">Avg Latency</p>
                <p className="font-mono text-lg font-bold mt-0.5">{aiUsageMetrics.avgLatency} ms</p>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                    <tr>
                      <th className="text-left font-semibold px-3 py-2.5">Time</th>
                      <th className="text-left font-semibold px-3 py-2.5">Admin</th>
                      <th className="text-left font-semibold px-3 py-2.5">Prompt Summary</th>
                      <th className="text-left font-semibold px-3 py-2.5">Tools / Model</th>
                      <th className="text-left font-semibold px-3 py-2.5">Status</th>
                      <th className="text-right font-semibold px-3 py-2.5">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {aiLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No AI queries logged yet. Ask a question in the AI Assistant tab to record telemetry.
                        </td>
                      </tr>
                    ) : (
                      aiLogs.slice(0, 25).map((log) => (
                        <tr key={log.logId}>
                          <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                            {log.createdAt?.toDate
                              ? formatDateTime(log.createdAt.toDate().toISOString())
                              : 'Just now'}
                          </td>
                          <td className="px-3 py-2">
                            <p className="font-medium">{log.actorName}</p>
                            <p className="text-[10px] text-slate-500">{log.actorRole}</p>
                          </td>
                          <td className="px-3 py-2 max-w-xs truncate" title={log.promptSummary}>
                            {log.promptSummary}
                            {log.errorMessage && (
                              <p className="text-[10px] text-rose-600 dark:text-rose-400 truncate">
                                {log.errorMessage}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-[10px] text-slate-500">
                            <div>{log.model}</div>
                            {log.toolsUsed.length > 0 && (
                              <div className="truncate max-w-[160px]">
                                {log.toolsUsed.join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                log.status === 'success'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              }`}
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{log.latencyMs} ms</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
