import {
  Bell,
  CalendarPlus,
  Check,
  ChevronDown,
  Cloud,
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
  Palette,
  RefreshCw,
  Share,
  SlidersHorizontal,
  Sun,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { getStandaloneBrowserUrl } from '../lib/firebase';
import {
  getDriveKeyDiagnostics,
  loadManualGoogleKeys,
  openGoogleDriveSpreadsheetPicker,
  saveManualGoogleKeys,
} from '../lib/googleDrivePicker';
import { validateImportedData } from '../store/useFinanceStore';
import type {
  AppIconVariant,
  ColorSchemePreference,
  FinanceState,
  StreamingCatalog,
} from '../types/finance';
import { parseWorkbookBuffer, type ParsedWorkbook } from '../utils/spreadsheetImport';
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
  onOpenDriveWorkbook: (wb: ParsedWorkbook) => void;
  onOpenReminders: () => void;
  onExportAllCalendar: () => void;
  onImportState: (next: FinanceState) => Promise<boolean>;
  onLoadSeed: () => Promise<boolean>;
  onResetAll: () => Promise<boolean>;
  onToast: (message: string) => void;
}

function SettingsAccordion({
  title,
  subtitle,
  icon,
  open,
  onToggle,
  children,
}: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section
      className="rounded-[18px] overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-card-subtle)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-2.5 text-left active:opacity-75 cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span
            className="h-8 w-8 rounded-[10px] flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-semibold truncate">{title}</p>
            <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
              {subtitle}
            </p>
          </div>
        </div>
        <ChevronDown
          size={16}
          style={{ color: 'var(--text-tertiary)' }}
          className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="px-4 pb-4 pt-3 space-y-3" style={{ borderTop: '1px solid var(--border-hairline)' }}>
          {children}
        </div>
      )}
    </section>
  );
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
  onOpenDriveWorkbook,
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
  const [driveError, setDriveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  // 6 clean accordions — ALL CLOSED BY DEFAULT
  const [openAppearance, setOpenAppearance] = useState(false);
  const [openReminders, setOpenReminders] = useState(false);
  const [openImport, setOpenImport] = useState(false);
  const [openCatalog, setOpenCatalog] = useState(false);
  const [openAdvanced, setOpenAdvanced] = useState(false);
  const [openPwaInstall, setOpenPwaInstall] = useState(false);

  // Sub-toggle inside Avanzado for manual Google Drive keys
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
    setDriveError(null);
    setImportError(null);
    // Reset all 6 accordions closed each time Settings opens
    setOpenAppearance(false);
    setOpenReminders(false);
    setOpenImport(false);
    setOpenCatalog(false);
    setOpenAdvanced(false);
    setOpenPwaInstall(false);
    setGoogleKeysOpen(false);
  }, [open]);

  const driveDiag = getDriveKeyDiagnostics();

  const handleSaveGoogleKeys = () => {
    saveManualGoogleKeys({ clientId: manualClientId, apiKey: manualApiKey });
    setDriveError(null);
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

  const handleLaunchDrivePicker = async () => {
    setDriveError(null);
    setDriveBusy(true);
    try {
      const picked = await openGoogleDriveSpreadsheetPicker();
      if (picked) {
        const wb = parseWorkbookBuffer(picked.buffer, picked.fileName);
        if (wb.sheets.length === 0) {
          setDriveError('No se encontraron tablas con datos en el archivo de Google Drive.');
          return;
        }
        onClose();
        window.setTimeout(() => onOpenDriveWorkbook(wb), 180);
      }
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'No se pudo abrir Google Drive Picker.');
    } finally {
      setDriveBusy(false);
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
        subtitle="Cuenta, apariencia, recordatorios e importación"
      >
        <div className="space-y-3">
          {/* Visible Top Account Card */}
          <section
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
                  Inicia sesión con Google para guardar y sincronizar tus tarjetas, cortes, MSI y
                  movimientos.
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
          </section>

          {/* Accordion 1: Apariencia e icono de app */}
          <SettingsAccordion
            title="Apariencia e icono de app"
            subtitle={`Tema ${colorScheme === 'dark' ? 'Oscuro' : colorScheme === 'light' ? 'Claro' : 'Sistema'} · Icono ${appIcon === 'dark' ? 'Negro' : 'Blanco'}`}
            icon={<Palette size={15} />}
            open={openAppearance}
            onToggle={() => setOpenAppearance((v) => !v)}
          >
            <div className="space-y-3">
              <div
                className="grid grid-cols-3 p-1 rounded-[12px]"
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
                      className="flex items-center justify-center gap-1.5 py-2 rounded-[9px] text-[12.5px] font-semibold transition-all cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        boxShadow: active ? '0 1px 4px rgba(0,0,0,0.18)' : 'none',
                      }}
                    >
                      <Icon size={13} />
                      {label}
                    </button>
                  );
                })}
              </div>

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
                      className="relative rounded-[15px] p-3 flex flex-col items-center text-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        border: selected
                          ? '1.5px solid var(--accent)'
                          : '1px solid var(--border-hairline)',
                      }}
                    >
                      {selected && (
                        <span
                          className="absolute top-2 right-2 h-4.5 w-4.5 rounded-full flex items-center justify-center text-white"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          <Check size={11} strokeWidth={3} />
                        </span>
                      )}
                      <img src={opt.src} alt={opt.label} className="h-12 w-12 rounded-[12px] shadow-sm" />
                      <div>
                        <p className="text-[12.5px] font-semibold">{opt.label}</p>
                        <p className="text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                          {opt.sub}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </SettingsAccordion>

          {/* Accordion 2: Recordatorios y Apple Calendar (.ics) */}
          <SettingsAccordion
            title="Recordatorios y Apple Calendar (.ics)"
            subtitle="Alertas de cortes, pagos y suscripciones"
            icon={<Bell size={15} />}
            open={openReminders}
            onToggle={() => setOpenReminders((v) => !v)}
          >
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  window.setTimeout(() => onOpenReminders(), 180);
                }}
                className="btn-secondary w-full justify-start px-3.5 text-[13.5px]"
              >
                <Bell size={15} style={{ color: 'var(--warning)' }} />
                Configurar recordatorios y anticipación
              </button>
              <button
                type="button"
                onClick={() => onExportAllCalendar()}
                className="btn-secondary w-full justify-start px-3.5 text-[13.5px]"
                style={{ color: 'var(--accent)' }}
              >
                <CalendarPlus size={15} />
                Exportar todo a Apple Calendar (.ics)
              </button>
            </div>
          </SettingsAccordion>

          {/* Accordion 3: Importar y respaldos */}
          <SettingsAccordion
            title="Importar y respaldos"
            subtitle="Excel (.xlsx), Google Sheets y respaldo JSON"
            icon={<FileSpreadsheet size={15} />}
            open={openImport}
            onToggle={() => setOpenImport((v) => !v)}
          >
            <div className="space-y-2" style={{ opacity: busy ? 0.65 : 1 }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onClose();
                  window.setTimeout(() => onOpenSpreadsheetImport(), 180);
                }}
                className="btn-secondary w-full justify-start px-3.5 text-[13.5px]"
              >
                <FileSpreadsheet size={15} style={{ color: 'var(--positive)' }} />
                Importar Excel / CSV o Google Sheets
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleExport}
                className="btn-secondary w-full justify-start px-3.5 text-[13.5px]"
              >
                <Download size={15} style={{ color: 'var(--accent)' }} />
                Exportar respaldo en JSON
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="btn-secondary w-full justify-start px-3.5 text-[13.5px]"
              >
                <Upload size={15} style={{ color: 'var(--accent)' }} />
                Importar respaldo desde JSON
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />

              {importError && (
                <p
                  role="alert"
                  className="text-[12px] font-medium px-3 py-2 rounded-[10px]"
                  style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  {importError}
                </p>
              )}
            </div>
          </SettingsAccordion>

          {/* Accordion 4: Catálogo de precios (México) */}
          <SettingsAccordion
            title="Catálogo de precios (México)"
            subtitle={`1 USD ≈ $${usdToMxnRate.toFixed(2)} MXN${catalog ? ` · v${catalog.version}` : ''}`}
            icon={<Tag size={15} />}
            open={openCatalog}
            onToggle={() => setOpenCatalog((v) => !v)}
          >
            <div className="space-y-3">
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
                  className="w-full rounded-[11px] px-3 py-2 text-[14px] outline-none"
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
            </div>
          </SettingsAccordion>

          {/* Accordion 5: Avanzado */}
          <SettingsAccordion
            title="Avanzado"
            subtitle="Google Drive Picker, pruebas, datos demo y reinicio"
            icon={<SlidersHorizontal size={15} />}
            open={openAdvanced}
            onToggle={() => setOpenAdvanced((v) => !v)}
          >
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  onSimulatePriceIncrease();
                  onClose();
                }}
                className="btn-secondary w-full justify-start px-3.5 text-[13px]"
                style={{ color: 'var(--warning)' }}
              >
                <TrendingUp size={15} />
                Simular aumento de precio
              </button>

              {/* Google Drive Picker + Manual Keys moved cleanly inside Avanzado */}
              <div
                className="rounded-[14px] overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setGoogleKeysOpen((v) => !v)}
                  aria-expanded={googleKeysOpen}
                  className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <KeyRound size={14} style={{ color: 'var(--accent)' }} className="shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold truncate">
                        Google Drive Picker / Llaves manuales
                      </p>
                      <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {driveDiag.isConfigured ? 'Llaves activas' : 'Sin llaves configuradas'}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    size={15}
                    className={`shrink-0 transition-transform ${googleKeysOpen ? 'rotate-180' : ''}`}
                    style={{ color: 'var(--text-tertiary)' }}
                  />
                </button>

                {googleKeysOpen && (
                  <div
                    className="px-3.5 pb-3.5 pt-2.5 space-y-2.5"
                    style={{ borderTop: '1px solid var(--border-hairline)' }}
                  >
                    <div
                      className="rounded-[11px] p-2.5 space-y-1 text-[11px]"
                      style={{ backgroundColor: 'var(--bg-card-subtle)' }}
                    >
                      <div className="flex items-center justify-between">
                        <span>{driveDiag.hasClientId ? 'Client ID activo' : 'Falta Client ID'}</span>
                        <span style={{ color: 'var(--text-tertiary)' }}>{driveDiag.clientIdSource}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>{driveDiag.hasApiKey ? 'API Key activa' : 'Falta API Key'}</span>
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
                          {copiedDomain ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      aria-label="Google OAuth Client ID"
                      placeholder="OAuth Client ID (1234567890-xxxx.apps.googleusercontent.com)"
                      value={manualClientId}
                      onChange={(e) => setManualClientId(e.target.value)}
                      className="w-full rounded-[10px] px-3 py-2 text-[12.5px] font-mono outline-none"
                      style={{
                        backgroundColor: 'var(--bg-card-subtle)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    />

                    <input
                      type="text"
                      aria-label="Google Picker API Key"
                      placeholder="Picker API Key (AIzaSy...)"
                      value={manualApiKey}
                      onChange={(e) => setManualApiKey(e.target.value)}
                      className="w-full rounded-[10px] px-3 py-2 text-[12.5px] font-mono outline-none"
                      style={{
                        backgroundColor: 'var(--bg-card-subtle)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleSaveGoogleKeys}
                        className="btn-secondary text-[12px]"
                      >
                        <Check size={14} />
                        Guardar llaves
                      </button>
                      <button
                        type="button"
                        disabled={!driveDiag.isConfigured || driveBusy}
                        onClick={handleLaunchDrivePicker}
                        className="btn-primary text-[12px]"
                      >
                        {driveBusy ? <Loader2 size={14} className="animate-spin" /> : <Cloud size={14} />}
                        Abrir Drive
                      </button>
                    </div>

                    {driveError && (
                      <p
                        role="alert"
                        className="text-[11.5px] px-2.5 py-1.5 rounded-[9px]"
                        style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                      >
                        {driveError}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmMode('seed')}
                className="btn-secondary w-full justify-start px-3.5 text-[13px]"
              >
                <Database size={15} style={{ color: 'var(--warning)' }} />
                Cargar datos de ejemplo (MXN)
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmMode('reset')}
                className="btn-destructive w-full justify-start px-3.5 text-[13px]"
              >
                <Trash2 size={15} />
                Borrar todos los datos
              </button>
            </div>
          </SettingsAccordion>

          {/* Accordion 6: Instalar en iPhone (PWA) */}
          <SettingsAccordion
            title="Instalar en iPhone (PWA)"
            subtitle="Pantalla completa en inicio de Safari"
            icon={<Share size={15} />}
            open={openPwaInstall}
            onToggle={() => setOpenPwaInstall((v) => !v)}
          >
            <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              En Safari toca <strong style={{ color: 'var(--text-primary)' }}>Compartir</strong> y
              elige <strong style={{ color: 'var(--text-primary)' }}>Agregar a inicio</strong> para
              abrir Money en pantalla completa con el icono elegido.
            </p>
          </SettingsAccordion>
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
