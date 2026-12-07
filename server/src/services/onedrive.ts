/**
 * Minimaler Microsoft-Graph-Client für OneDrive for Business (App-only, Client-Credentials).
 * Es werden keine Tokens, Secrets oder Dateiinhalte geloggt.
 */

export interface RemoteFile {
  data: Buffer;
  etag: string;
}

export interface UploadOptions {
  /** Nur überschreiben, wenn die Datei auf OneDrive noch diesen eTag hat. */
  ifMatch?: string;
  /** Fehlschlagen, wenn die Datei bereits existiert. */
  mustNotExist?: boolean;
}

/** Abstraktion des entfernten Speichers, damit die Synchronisation ohne Netzwerk testbar ist. */
export interface RemoteStore {
  readonly description: string;
  download(name: string): Promise<RemoteFile | null>;
  upload(name: string, data: Buffer, options?: UploadOptions): Promise<{ etag: string }>;
}

/** Die Datei auf OneDrive wurde inzwischen von jemand anderem geändert (HTTP 412/409). */
export class RemoteConflictError extends Error {
  constructor(message = 'Die Datei auf OneDrive wurde zwischenzeitlich geändert.') {
    super(message);
    this.name = 'RemoteConflictError';
  }
}

export interface OneDriveConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  /** Benutzer (UPN, z. B. office@firma.at) oder Objekt-ID, in dessen OneDrive gespeichert wird. */
  user: string;
  /** Ordner im OneDrive, relativ zum Stammordner. */
  folder: string;
}

type FetchFn = typeof fetch;

const GRAPH = 'https://graph.microsoft.com/v1.0';
// Vielfaches von 320 KiB, wie von Graph für Upload-Sessions verlangt.
const CHUNK_SIZE = 320 * 1024 * 32;

function encodePath(p: string): string {
  return p
    .split('/')
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
}

export class OneDriveStore implements RemoteStore {
  private token?: { value: string; expiresAt: number };

  constructor(
    private config: OneDriveConfig,
    private fetchFn: FetchFn = fetch,
  ) {}

  get description(): string {
    return `OneDrive (${this.config.folder})`;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const body = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    });
    const res = await this.fetchFn(`https://login.microsoftonline.com/${encodeURIComponent(this.config.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) {
      const info = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(`OneDrive-Anmeldung fehlgeschlagen (HTTP ${res.status}${info.error ? `, ${info.error}` : ''}).`);
    }
    const json = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return json.access_token;
  }

  private itemUrl(name: string): string {
    const user = encodeURIComponent(this.config.user);
    return `${GRAPH}/users/${user}/drive/root:/${encodePath(`${this.config.folder}/${name}`)}:`;
  }

  async download(name: string): Promise<RemoteFile | null> {
    const token = await this.accessToken();
    const meta = await this.fetchFn(this.itemUrl(name), { headers: { authorization: `Bearer ${token}` } });
    if (meta.status === 404) return null;
    if (!meta.ok) throw new Error(`OneDrive: Datei „${name}“ konnte nicht gelesen werden (HTTP ${meta.status}).`);
    const item = (await meta.json()) as { eTag: string; '@microsoft.graph.downloadUrl'?: string };
    const url = item['@microsoft.graph.downloadUrl'];
    if (!url) throw new Error(`OneDrive: keine Download-Adresse für „${name}“.`);
    // Die Download-Adresse ist vorab signiert und braucht keinen Authorization-Header.
    const content = await this.fetchFn(url);
    if (!content.ok) throw new Error(`OneDrive: Download von „${name}“ fehlgeschlagen (HTTP ${content.status}).`);
    return { data: Buffer.from(await content.arrayBuffer()), etag: item.eTag };
  }

  async upload(name: string, data: Buffer, options: UploadOptions = {}): Promise<{ etag: string }> {
    const token = await this.accessToken();
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    if (options.ifMatch) headers['if-match'] = options.ifMatch;
    const session = await this.fetchFn(`${this.itemUrl(name)}/createUploadSession`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': options.mustNotExist ? 'fail' : 'replace' } }),
    });
    if (session.status === 412 || session.status === 409) throw new RemoteConflictError();
    if (!session.ok) throw new Error(`OneDrive: Upload von „${name}“ konnte nicht gestartet werden (HTTP ${session.status}).`);
    const { uploadUrl } = (await session.json()) as { uploadUrl: string };

    let offset = 0;
    for (;;) {
      const end = Math.min(offset + CHUNK_SIZE, data.length);
      const chunk = data.subarray(offset, end);
      // Die Upload-URL ist vorab signiert; ein Authorization-Header ist dort nicht erlaubt.
      const res = await this.fetchFn(uploadUrl, {
        method: 'PUT',
        headers: {
          'content-length': String(chunk.length),
          'content-range': `bytes ${offset}-${Math.max(end - 1, 0)}/${data.length}`,
        },
        body: chunk,
      });
      if (res.status === 409 || res.status === 412) throw new RemoteConflictError();
      if (!res.ok) throw new Error(`OneDrive: Upload von „${name}“ fehlgeschlagen (HTTP ${res.status}).`);
      if (res.status === 200 || res.status === 201) {
        const item = (await res.json()) as { eTag: string };
        return { etag: item.eTag };
      }
      offset = end;
      if (offset >= data.length) throw new Error(`OneDrive: Upload von „${name}“ wurde nicht abgeschlossen.`);
    }
  }
}

/** Liest die OneDrive-Konfiguration aus der Umgebung. Gibt undefined zurück, wenn nichts gesetzt ist. */
export function oneDriveConfigFromEnv(env: NodeJS.ProcessEnv): OneDriveConfig | undefined {
  const values = {
    tenantId: env.ONEDRIVE_TENANT_ID?.trim() ?? '',
    clientId: env.ONEDRIVE_CLIENT_ID?.trim() ?? '',
    clientSecret: env.ONEDRIVE_CLIENT_SECRET?.trim() ?? '',
    user: env.ONEDRIVE_USER?.trim() ?? '',
  };
  const set = Object.entries(values).filter(([, v]) => v !== '');
  if (set.length === 0) return undefined;
  if (set.length < 4) {
    const missing = Object.entries(values)
      .filter(([, v]) => v === '')
      .map(([k]) => `ONEDRIVE_${k.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`);
    throw new Error(`OneDrive ist nur teilweise konfiguriert. Es fehlt: ${missing.join(', ')}.`);
  }
  const folder = (env.ONEDRIVE_FOLDER?.trim() || 'Valuechain').replace(/^\/+|\/+$/g, '');
  return { ...values, folder };
}
