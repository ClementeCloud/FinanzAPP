/**
 * Google Drive Picker (OAuth + Picker API) client with environment variable priority,
 * localStorage manual key fallback, live diagnostics, and actionable error hints.
 */

const MANUAL_CLIENT_ID_KEY = 'money_google_client_id';
const MANUAL_API_KEY_KEY = 'money_google_api_key';
const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

export type KeySource = 'env' | 'local' | 'missing';

export interface DriveKeyDiagnostics {
  clientId: string;
  apiKey: string;
  hasClientId: boolean;
  hasApiKey: boolean;
  clientIdSource: KeySource;
  apiKeySource: KeySource;
  isConfigured: boolean;
  currentOrigin: string;
}

export function loadManualGoogleKeys(): { clientId: string; apiKey: string } {
  if (typeof window === 'undefined') return { clientId: '', apiKey: '' };
  try {
    return {
      clientId: (localStorage.getItem(MANUAL_CLIENT_ID_KEY) ?? '').trim(),
      apiKey: (localStorage.getItem(MANUAL_API_KEY_KEY) ?? '').trim(),
    };
  } catch {
    return { clientId: '', apiKey: '' };
  }
}

export function saveManualGoogleKeys(keys: { clientId: string; apiKey: string }): void {
  if (typeof window === 'undefined') return;
  try {
    const cid = keys.clientId.trim();
    const akey = keys.apiKey.trim();
    if (cid) localStorage.setItem(MANUAL_CLIENT_ID_KEY, cid);
    else localStorage.removeItem(MANUAL_CLIENT_ID_KEY);
    if (akey) localStorage.setItem(MANUAL_API_KEY_KEY, akey);
    else localStorage.removeItem(MANUAL_API_KEY_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getDriveKeyDiagnostics(): DriveKeyDiagnostics {
  const envClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
  const envApiKey = (import.meta.env.VITE_GOOGLE_API_KEY ?? '').trim();
  const manual = loadManualGoogleKeys();

  const clientId = envClientId || manual.clientId;
  const apiKey = envApiKey || manual.apiKey;

  const clientIdSource: KeySource = envClientId
    ? 'env'
    : manual.clientId
      ? 'local'
      : 'missing';
  const apiKeySource: KeySource = envApiKey ? 'env' : manual.apiKey ? 'local' : 'missing';

  return {
    clientId,
    apiKey,
    hasClientId: Boolean(clientId),
    hasApiKey: Boolean(apiKey),
    clientIdSource,
    apiKeySource,
    isConfigured: Boolean(clientId && apiKey),
    currentOrigin: typeof window !== 'undefined' ? window.location.origin : '',
  };
}

export function isGoogleDrivePickerConfigured(): boolean {
  return getDriveKeyDiagnostics().isConfigured;
}

export function getDrivePickerEnvStatus(): { hasClientId: boolean; hasApiKey: boolean } {
  const diag = getDriveKeyDiagnostics();
  return { hasClientId: diag.hasClientId, hasApiKey: diag.hasApiKey };
}

function loadScriptOnce(src: string, isReady: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    if (isReady()) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      const onLoad = () => resolve();
      const onErr = () => reject(new Error(`No se pudo cargar el script de Google (${src}).`));
      existing.addEventListener('load', onLoad, { once: true });
      existing.addEventListener('error', onErr, { once: true });
      // Safety check in case script already loaded before listener attached
      window.setTimeout(() => {
        if (isReady()) resolve();
      }, 400);
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(
        new Error(
          `No se pudo cargar ${src}. Verifica tu conexión a internet o desactiva bloqueadores de scripts de Google.`
        )
      );
    document.head.appendChild(script);
  });
}

function formatGoogleErrorHint(rawError: string, origin: string): string {
  const lower = rawError.toLowerCase();
  if (lower.includes('origin_mismatch') || lower.includes('redirect_uri_mismatch')) {
    return `Error de Google (${rawError}): agrega "${origin}" en "Orígenes de JavaScript autorizados" dentro de Google Cloud Console → Credenciales → tu Client ID OAuth.`;
  }
  if (lower.includes('popup_closed') || lower.includes('popup_failed_to_open')) {
    return `Error de Google (${rawError}): permite las ventanas emergentes (popups) para "${origin}" e intenta de nuevo.`;
  }
  if (lower.includes('access_denied')) {
    return `Acceso denegado (${rawError}): asegúrate de aceptar el permiso de solo lectura de Drive y que tu correo esté en "Usuarios de prueba" si tu app OAuth está en modo Prueba.`;
  }
  if (lower.includes('invalid_client') || lower.includes('client_id')) {
    return `Client ID inválido (${rawError}): verifica que copiaste el Client ID completo terminado en ".apps.googleusercontent.com".`;
  }
  if (lower.includes('key') || lower.includes('403') || lower.includes('picker')) {
    return `Error de Google Picker (${rawError}): habilita "Google Picker API" y "Google Drive API" en Google Cloud Console y verifica que tu API Key permita "${origin}".`;
  }
  return `Google devolvió: "${rawError}". Pista: confirma que "${origin}" esté autorizado en tu Client ID y que Google Picker API + Drive API estén habilitadas.`;
}

export interface DrivePickedFile {
  fileName: string;
  buffer: ArrayBuffer;
  isCsvText?: boolean;
}

export async function openGoogleDriveSpreadsheetPicker(): Promise<DrivePickedFile | null> {
  const diag = getDriveKeyDiagnostics();
  if (!diag.isConfigured) {
    const missing: string[] = [];
    if (!diag.hasClientId) missing.push('Client ID');
    if (!diag.hasApiKey) missing.push('API Key');
    throw new Error(
      `Faltan llaves de Google (${missing.join(' y ')}). Agrégalas en .env o configúralas manualmente en Ajustes.`
    );
  }

  const win = window as unknown as {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (resp: {
              access_token?: string;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
      picker?: {
        PickerBuilder: new () => {
          addView: (v: unknown) => unknown;
          setOAuthToken: (t: string) => unknown;
          setDeveloperKey: (k: string) => unknown;
          setOrigin: (o: string) => unknown;
          setLocale: (l: string) => unknown;
          setCallback: (cb: (data: Record<string, unknown>) => void) => unknown;
          build: () => { setVisible: (b: boolean) => void };
        };
        DocsView: new (viewId: unknown) => {
          setMimeTypes: (m: string) => unknown;
          setIncludeFolders: (b: boolean) => unknown;
        };
        ViewId: { DOCS: unknown };
        Action: { PICKED: string; CANCEL: string };
      };
    };
    gapi?: {
      load: (name: string, opts: { callback: () => void; onerror: () => void }) => void;
    };
  };

  await Promise.all([
    loadScriptOnce('https://accounts.google.com/gsi/client', () =>
      Boolean(win.google?.accounts?.oauth2)
    ),
    loadScriptOnce('https://apis.google.com/js/api.js', () => Boolean(win.gapi?.load)),
  ]);

  if (!win.gapi?.load) {
    throw new Error(
      'Google API (gapi) no terminó de inicializarse. Recarga la página e intenta nuevamente.'
    );
  }

  await new Promise<void>((resolve, reject) => {
    win.gapi!.load('picker', {
      callback: () => resolve(),
      onerror: () =>
        reject(
          new Error(
            formatGoogleErrorHint('No se pudo cargar el módulo Google Picker', diag.currentOrigin)
          )
        ),
    });
  });

  const accessToken = await new Promise<string>((resolve, reject) => {
    const oauth2 = win.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google Identity Services no está disponible en este navegador.'));
      return;
    }

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: diag.clientId,
        scope: DRIVE_READONLY_SCOPE,
        callback: (resp) => {
          if (resp.access_token) {
            resolve(resp.access_token);
          } else {
            const detail = resp.error_description || resp.error || 'access_denied';
            reject(new Error(formatGoogleErrorHint(detail, diag.currentOrigin)));
          }
        },
        error_callback: (err) => {
          const detail = err.message || err.type || 'popup_failed_to_open';
          reject(new Error(formatGoogleErrorHint(detail, diag.currentOrigin)));
        },
      });
      tokenClient.requestAccessToken({ prompt: 'consent' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error inicializando OAuth';
      reject(new Error(formatGoogleErrorHint(msg, diag.currentOrigin)));
    }
  });

  const pickedDoc = await new Promise<{ id: string; name: string; mimeType: string } | null>(
    (resolve, reject) => {
      const pickerNs = win.google?.picker;
      if (!pickerNs) {
        reject(
          new Error(
            formatGoogleErrorHint('google.picker no está disponible', diag.currentOrigin)
          )
        );
        return;
      }

      try {
        const view = new pickerNs.DocsView(pickerNs.ViewId.DOCS);
        view.setMimeTypes(
          'application/vnd.google-apps.spreadsheet,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv'
        );
        view.setIncludeFolders(true);

        const builder = new pickerNs.PickerBuilder();
        builder.addView(view);
        builder.setOAuthToken(accessToken);
        builder.setDeveloperKey(diag.apiKey);
        builder.setOrigin(diag.currentOrigin);
        builder.setLocale('es');
        builder.setCallback((data) => {
          if (data.action === pickerNs.Action.PICKED) {
            const docs = (data.docs as { id: string; name: string; mimeType: string }[]) ?? [];
            resolve(docs[0] ?? null);
          } else if (data.action === pickerNs.Action.CANCEL) {
            resolve(null);
          }
        });
        builder.build().setVisible(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'No se pudo abrir Google Picker';
        reject(new Error(formatGoogleErrorHint(msg, diag.currentOrigin)));
      }
    }
  );

  if (!pickedDoc) return null;

  const isGoogleSheet = pickedDoc.mimeType === 'application/vnd.google-apps.spreadsheet';
  // Export Google Sheets as .xlsx so ALL tabs/sheets are preserved cleanly in the sheet selector
  const downloadUrl = isGoogleSheet
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(pickedDoc.id)}/export?mimeType=${encodeURIComponent('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(pickedDoc.id)}?alt=media`;

  const response = await fetch(downloadUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      formatGoogleErrorHint(
        `Error HTTP ${response.status} al descargar de Drive${errText ? `: ${errText.slice(0, 120)}` : ''}`,
        diag.currentOrigin
      )
    );
  }

  return {
    fileName: pickedDoc.name,
    buffer: await response.arrayBuffer(),
  };
}
