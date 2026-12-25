import {
  Bell,
  CalendarPlus,
  Check,
  ChevronDown,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Share,
  Sun,
  Trash2,
  TrendingUp,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { getStandaloneBrowserUrl } from '../lib/firebase';
import {
  getDriveKeyDiagnostics,
  loadManualGoogleKeys,
  saveManualGoogleKeys,
} from '../lib/googleDrivePicker';
import { validateImportedData } from '../store/useFinanceStore';
import type {
  AppIconVariant,
  ColorSchemePreference,
  FinanceState,
  StreamingCatalog,
} from '../types/finance';
import { BottomSheetDialog } from './BottomSheetDialog';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  state: FinanceState;
  user: User | null;
  showOpenInBrowser: boolean;
  colorScheme: ColorSchemePreference;
  appIcon: AppIconVariant;
  catalog: StreamingCatalog | null;
  remoteCatalogUrl: string;
  usdToMxnRate: number;
  onSignIn: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onSetColorScheme: (scheme: ColorSchemePreference) => void;
  onSetAppIcon: (variant: AppIconVariant) => void;
  onChangeRemoteCatalogUrl: (url: string) => void;
  onSyncCatalogNow: () => Promise<void>;
  onSimulatePriceIncrease: () => void;
  onOpenSpreadsheetImport: () => void;
  onOpenReminders: () => void;
  onExportAllCalendar: () => void;
  onImportState: (next: FinanceState) => Promise<boolean>;
  onLoadSeed: () => Promise<boolean>;
  onResetAll: () => Promise<boolean>;
  onToast: (message: string) => void;
}

export function SettingsModal({
  open,
  onClose,
  state,
  user,
  showOpenInBrowser,
  colorScheme,
  appIcon,
  catalog,
  remoteCatalogUrl,
  usdToMxnRate,
  onSignIn,
  onSignOut,
  onSetColorScheme,
  onSetAppIcon,
  onChangeRemoteCatalogUrl,
  onSyncCatalogNow,
  onSimulatePriceIncrease,
  onOpenSpreadsheetImport,
  onOpenReminders,
  onExportAllCalendar,
  onImportState,
  onLoadSeed,
  onResetAll,
  onToast,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmMode, setConfirmMode] = useState<'seed' | 'reset' | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [googleKeysOpen, setGoogleKeysOpen] = useState(false);
  const [manualClientId, setManualClientId] = useState('');
  const [manualApiKey, setManualApiKey] = useState('');
  const [copiedDomain, setCopiedDomain] = useState(false);

  useEffect(() => {
    if (!open) return;
    const saved = loadManualGoogleKeys();
    setManualClientId(saved.clientId);
    setManualApiKey(saved.apiKey);
    setCopiedDomain(false);
  }, [open]);

  const driveDiag = getDriveKeyDiagnostics();

  const handleSaveGoogleKeys = () => {
    saveManualGoogleKeys({ clientId: manualClientId, apiKey: manualApiKey });
    onToast('Llaves de Google guardadas como respaldo local');
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(driveDiag.currentOrigin);
      setCopiedDomain(true);
      onToast('Dominio copiado al portapapeles');
      window.setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      onToast('Copia el dominio mostrado manualmente');
    }
  };

  const handleExport = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'money-respaldo.json';
    a.click();
    URL.revokeObjectURL(url);
    onToast('Respaldo JSON exportado');
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const valid = validateImportedData(parsed);
        if (!valid) {
          setImportError('El archivo no tiene un formato de respaldo válido de Money.');
          return;
        }
        setBusy(true);
        const ok = await onImportState(valid);
        setBusy(false);
        if (ok) {
          onToast('Respaldo importado en tu cuenta');
          onClose();
        }
      } catch {
        setBusy(false);
        setImportError('No se pudo leer el archivo JSON seleccionado.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <>
      <BottomSheetDialog
        open={open}
        onClose={onClose}
        title="Ajustes"
        subtitle="Cuenta, icono de inicio, apariencia e importación"
      >
        <div className="space-y-5">
          {/* Account Section */}
          <section className="space-y-2">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.05em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Cuenta y sincronización
            </h2>
            <div
              className="rounded-[18px] p-4 space-y-3"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {user ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName ?? 'Usuario'}
                        className="h-10 w-10 rounded-full object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span
                        className="h-10 w-10 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <UserIcon size={18} />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold truncate">
                        {user.displayName || 'Cuenta personal'}
                      </p>
                      <p className="text-[12px] truncate" style={{ color: 'var(--text-secondary)' }}>
                        {user.email}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await onSignOut();
                      onToast('Sesión cerrada');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold shrink-0 cursor-pointer active:scale-95"
                    style={{ backgroundColor: 'var(--bg-grouped)', color: 'var(--text-primary)' }}
                  >
                    <LogOut size={13} />
                    Salir
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-[13px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                    Inicia sesión con tu cuenta de Google para guardar tus movimientos, tarjetas,
                    suscripciones y presupuestos.
                  </p>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await onSignIn();
                      if (ok) {
                        onToast('Sesión iniciada');
                        onClose();
                      }
                    }}
                    className="w-full h-11 rounded-[13px] text-[14px] font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <LogIn size={16} />
                    Sign in with Google
                  </button>
                  {showOpenInBrowser && (
                    <a
                      href={getStandaloneBrowserUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-10 rounded-[12px] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <ExternalLink size={14} />
                      Open in Browser to Sign In
                    </a>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* App Icon Visual Selector ($ Dark / $ Light) */}
          <section className="space-y-2">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.05em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Icono de la App
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'dark',
                    label: 'Variante Negra',
                    sub: 'Mate oscuro · $ blanco',
                    src: '/icon-dark.svg',
                  },
                  {
                    id: 'light',
                    label: 'Variante Blanca',
                    sub: 'Blanco puro · $ negro',
                    src: '/icon-light.svg',
                  },
                ] as const
              ).map((opt) => {
                const selected = appIcon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onSetAppIcon(opt.id);
                      onToast(`Icono cambiado a ${opt.label}`);
                    }}
                    className="relative rounded-[18px] p-3.5 flex flex-col items-center text-center gap-2 transition-all active:scale-95 cursor-pointer"
                    style={{
                      backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                      border: selected
                        ? '1.5px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
                    }}
                  >
                    {selected && (
                      <span
                        className="absolute top-2.5 right-2.5 h-5 w-5 rounded-full flex items-center justify-center text-white"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                    <img
                      src={opt.src}
                      alt={opt.label}
                      className="h-14 w-14 rounded-[14px] shadow-md"
                    />
                    <div>
                      <p className="text-[13px] font-semibold">{opt.label}</p>
                      <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {opt.sub}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Theme 3-state selector */}
          <section className="space-y-2">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.05em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Apariencia
            </h2>
            <div
              className="grid grid-cols-3 p-1 rounded-[14px]"
              style={{ backgroundColor: 'var(--bg-grouped)' }}
            >
              {(
                [
                  { value: 'dark', label: 'Oscuro', Icon: Moon },
                  { value: 'light', label: 'Claro', Icon: Sun },
                  { value: 'light dark', label: 'Sistema', Icon: Monitor },
                ] as const
              ).map(({ value, label, Icon }) => {
                const active = colorScheme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => onSetColorScheme(value)}
                    className="flex items-center justify-center gap-1.5 py-2.5 rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: active ? '0 1px 4px rgba(0,0,0,0.18)' : 'none',
                    }}
                  >
                    <Icon size={14} />
                    {label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Reminders & Apple Calendar Section */}
          <section className="space-y-2">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.05em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Recordatorios y Apple Calendar
            </h2>
            <div
              className="rounded-[18px] overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  onClose();
                  window.setTimeout(() => onOpenReminders(), 180);
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75 transition-opacity cursor-pointer"
              >
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                >
                  <Bell size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">Configurar Recordatorios</p>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Elige pagos, cortes, suscripciones y anticipación de alertas
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onExportAllCalendar()}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75 transition-opacity cursor-pointer"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <CalendarPlus size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold" style={{ color: 'var(--accent)' }}>
                    Agregar todo al Calendario (.ics)
                  </p>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Descarga money-recordatorios.ics compatible con iOS
                  </p>
                </div>
              </button>
            </div>
          </section>

          {/* Mexico Streaming Catalog Sync & Price Hike Simulation */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2
                className="text-[12px] font-semibold uppercase tracking-[0.05em]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Catálogo de precios (México)
              </h2>
              <span className="text-[10.5px] tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                1 USD ≈ ${usdToMxnRate.toFixed(2)} MXN
              </span>
            </div>

            <div
              className="rounded-[18px] p-4 space-y-3"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div>
                <label
                  htmlFor="remote-catalog-url"
                  className="flex items-center gap-1.5 text-[12px] font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Globe size={13} />
                  URL de catálogo remoto (JSON, opcional)
                </label>
                <input
                  id="remote-catalog-url"
                  type="url"
                  placeholder="https://raw.githubusercontent.com/.../streaming-catalog-mx.json"
                  value={remoteCatalogUrl}
                  onChange={(e) => onChangeRemoteCatalogUrl(e.target.value)}
                  className="w-full rounded-[11px] px-3 py-2 text-[12.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
                {catalog && (
                  <p className="text-[11px] mt-1" style={{ color: 'var(--text-tertiary)' }}>
                    Catálogo activo: v{catalog.version} · {catalog.platforms.length} plataformas (
                    {catalog.lastUpdated})
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={syncingCatalog}
                  onClick={async () => {
                    setSyncingCatalog(true);
                    try {
                      await onSyncCatalogNow();
                    } finally {
                      setSyncingCatalog(false);
                    }
                  }}
                  className="btn-primary w-full text-[13.5px]"
                >
                  {syncingCatalog ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <RefreshCw size={15} />
                  )}
                  {syncingCatalog ? 'Sincronizando precios...' : 'Sincronizar precios ahora'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSimulatePriceIncrease();
                    onClose();
                  }}
                  className="btn-secondary w-full text-[12.5px]"
                  style={{ color: 'var(--warning)' }}
                >
                  <TrendingUp size={14} />
                  Simular aumento de precio
                </button>
              </div>
            </div>
          </section>

          {/* Collapsible Manual Google Drive Keys Backup */}
          <section className="space-y-2">
            <div
              className="rounded-[18px] overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <button
                type="button"
                onClick={() => setGoogleKeysOpen((v) => !v)}
                aria-expanded={googleKeysOpen}
                className="w-full px-4 min-h-[48px] flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <KeyRound size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold truncate">
                      Configurar llaves de Google manualmente
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {driveDiag.isConfigured
                        ? `Activas (${driveDiag.clientIdSource === 'env' ? '.env' : 'respaldo local'})`
                        : 'Respaldo local para Google Drive Picker'}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  size={16}
                  className={`shrink-0 transition-transform ${googleKeysOpen ? 'rotate-180' : ''}`}
                  style={{ color: 'var(--text-secondary)' }}
                />
              </button>

              {googleKeysOpen && (
                <div
                  className="px-4 pb-4 pt-3 space-y-3"
                  style={{ borderTop: '1px solid var(--border-hairline)' }}
                >
                  <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Se usan las variables <code>.env</code> por prioridad; si no están definidas,
                    Money usará las llaves que guardes aquí en tu dispositivo.
                  </p>

                  {/* Live status + current origin copy */}
                  <div
                    className="rounded-[12px] p-2.5 space-y-1.5 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span>{driveDiag.hasClientId ? '✅ Client ID detectado' : '❌ Falta Client ID'}</span>
                      <span style={{ color: 'var(--text-tertiary)' }}>{driveDiag.clientIdSource}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{driveDiag.hasApiKey ? '✅ API Key detectada' : '❌ Falta API Key'}</span>
                      <span style={{ color: 'var(--text-tertiary)' }}>{driveDiag.apiKeySource}</span>
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <code
                        className="flex-1 text-[10.5px] px-2 py-1 rounded-[7px] truncate"
                        style={{ backgroundColor: 'var(--bg-grouped)' }}
                      >
                        {driveDiag.currentOrigin}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyOrigin}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold shrink-0 cursor-pointer"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        {copiedDomain ? <Check size={12} /> : <Copy size={12} />}
                        {copiedDomain ? 'Copiado' : 'Copiar dominio'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="manual-google-client-id"
                      className="block text-[11.5px] font-medium mb-1"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Google OAuth Client ID
                    </label>
                    <input
                      id="manual-google-client-id"
                      type="text"
                      placeholder="1234567890-xxxx.apps.googleusercontent.com"
                      value={manualClientId}
                      onChange={(e) => setManualClientId(e.target.value)}
                      className="w-full rounded-[11px] px-3 py-2 text-[12.5px] font-mono outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="manual-google-api-key"
                      className="block text-[11.5px] font-medium mb-1"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Google Picker API Key
                    </label>
                    <input
                      id="manual-google-api-key"
                      type="text"
                      placeholder="AIzaSy..."
                      value={manualApiKey}
                      onChange={(e) => setManualApiKey(e.target.value)}
                      className="w-full rounded-[11px] px-3 py-2 text-[12.5px] font-mono outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveGoogleKeys}
                    className="btn-primary w-full text-[13px]"
                  >
                    <Check size={15} />
                    Guardar llaves de Google
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Data & Backup Actions */}
          <section className="space-y-2">
            <h2
              className="text-[12px] font-semibold uppercase tracking-[0.05em]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Importar y respaldos
            </h2>

            <div
              className="rounded-[18px] overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
                opacity: busy ? 0.65 : 1,
              }}
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onClose();
                  window.setTimeout(() => onOpenSpreadsheetImport(), 180);
                }}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75 transition-opacity cursor-pointer"
              >
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--positive-soft)', color: 'var(--positive)' }}
                >
                  <FileSpreadsheet size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">Importar desde Google Sheets / Drive</p>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Excel (.xlsx), CSV, enlace de Sheets o Google Drive
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleExport}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75 transition-opacity cursor-pointer"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Download size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">Exportar respaldo en JSON</p>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Descarga tus movimientos, tarjetas, suscripciones y topes
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75 transition-opacity cursor-pointer"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Upload size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">Importar respaldo desde JSON</p>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Restaura un archivo exportado anteriormente
                  </p>
                </div>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />

              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmMode('seed')}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75 transition-opacity cursor-pointer"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                >
                  <Database size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">Cargar datos de ejemplo (MXN)</p>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Carga tarjetas, MSI, suscripciones y gastos de muestra
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmMode('reset')}
                className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:opacity-75 transition-opacity cursor-pointer"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <span
                  className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  <Trash2 size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold" style={{ color: 'var(--danger)' }}>
                    Borrar todos los datos
                  </p>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    Limpia tu historial y empieza desde cero
                  </p>
                </div>
              </button>
            </div>

            {importError && (
              <p
                role="alert"
                className="text-[12.5px] font-medium px-3 py-2 rounded-[11px]"
                style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
              >
                {importError}
              </p>
            )}
          </section>

          {/* iPhone PWA Install Tip */}
          <div
            className="rounded-[16px] p-3.5 flex items-start gap-3"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <span
              className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Share size={15} />
            </span>
            <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Instala Money en tu iPhone:</strong>{' '}
              en Safari toca <strong>Compartir</strong> y elige{' '}
              <strong>Agregar a inicio</strong> para abrirla en pantalla completa con el icono
              elegido.
            </p>
          </div>
        </div>
      </BottomSheetDialog>

      <ConfirmDialog
        open={confirmMode === 'seed'}
        title="¿Cargar datos de ejemplo?"
        message="Esto reemplazará tus registros actuales con datos realistas en MXN para probar todas las pantallas."
        confirmLabel="Cargar demo"
        onCancel={() => setConfirmMode(null)}
        onConfirm={async () => {
          setConfirmMode(null);
          setBusy(true);
          const ok = await onLoadSeed();
          setBusy(false);
          if (ok) {
            onToast('Datos de ejemplo MXN cargados');
            onClose();
          }
        }}
      />

      <ConfirmDialog
        open={confirmMode === 'reset'}
        title="¿Borrar todos los datos?"
        message="Se eliminarán todos tus movimientos, tarjetas y suscripciones guardados en tu cuenta."
        confirmLabel="Borrar todo"
        destructive
        onCancel={() => setConfirmMode(null)}
        onConfirm={async () => {
          setConfirmMode(null);
          setBusy(true);
          const ok = await onResetAll();
          setBusy(false);
          if (ok) {
            onToast('Todos los datos fueron borrados');
            onClose();
          }
        }}
      />
    </>
  );
}
