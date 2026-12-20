/**
 * Minimaler Client für S3-kompatiblen Objektspeicher (Backblaze B2, Cloudflare R2, AWS S3 …)
 * mit AWS-Signatur Version 4, ohne zusätzliche Abhängigkeiten.
 * Es werden keine Schlüssel oder Dateiinhalte geloggt.
 */
import { createHash, createHmac } from 'node:crypto';
import { RemoteConflictError, type RemoteFile, type RemoteStore, type UploadOptions } from './onedrive.js';

export interface S3Config {
  /** z. B. https://s3.eu-central-003.backblazeb2.com */
  endpoint: string;
  /** z. B. eu-central-003 (B2) oder auto (R2) */
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Ordner (Präfix) im Bucket, ohne führenden oder abschließenden Schrägstrich. */
  prefix: string;
}

type FetchFn = typeof fetch;

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();

/** URI-Kodierung nach RFC 3986, wie sie die AWS-Signatur verlangt. */
function encodeSegment(s: string): string {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export class S3Store implements RemoteStore {
  constructor(
    private config: S3Config,
    private fetchFn: FetchFn = fetch,
    private now: () => Date = () => new Date(),
  ) {}

  get description(): string {
    return `Objektspeicher (${this.config.bucket}/${this.config.prefix})`;
  }

  private objectUrl(name: string): URL {
    const key = [this.config.prefix, name].filter(Boolean).join('/');
    const segments = [this.config.bucket, ...key.split('/').filter(Boolean)].map(encodeSegment);
    const base = this.config.endpoint.replace(/\/+$/, '');
    return new URL(`${base}/${segments.join('/')}`);
  }

  /** Signiert eine Anfrage (AWS Signature Version 4) und liefert die Header. */
  signedHeaders(method: string, url: URL, body: Buffer = Buffer.alloc(0)): Record<string, string> {
    const amzDate = this.now().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const date = amzDate.slice(0, 8);
    const payloadHash = sha256(body);
    const headers: Record<string, string> = {
      host: url.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    const names = Object.keys(headers).sort();
    const canonical = [
      method,
      url.pathname,
      '',
      names.map((n) => `${n}:${headers[n]}\n`).join(''),
      names.join(';'),
      payloadHash,
    ].join('\n');
    const scope = `${date}/${this.config.region}/s3/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
    const kDate = hmac(`AWS4${this.config.secretAccessKey}`, date);
    const kSigning = hmac(hmac(hmac(kDate, this.config.region), 's3'), 'aws4_request');
    const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
    const { host: _host, ...rest } = headers;
    return {
      ...rest,
      authorization: `AWS4-HMAC-SHA256 Credential=${this.config.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
    };
  }

  private async request(method: 'GET' | 'HEAD' | 'PUT', name: string, body?: Buffer): Promise<Response> {
    const url = this.objectUrl(name);
    return this.fetchFn(url, { method, headers: this.signedHeaders(method, url, body), body });
  }

  /** Hinweise zu S3-Fehlercodes. Der Code stammt aus der XML-Antwort und enthält keine Geheimnisse. */
  private static readonly HINTS: Record<string, string> = {
    InvalidAccessKeyId: 'S3_ACCESS_KEY_ID (keyID) ist unbekannt. Der Master Application Key funktioniert nicht, es braucht einen eigenen Application Key',
    SignatureDoesNotMatch: 'S3_SECRET_ACCESS_KEY (applicationKey) passt nicht zur keyID',
    AccessDenied: 'der Application Key hat keinen Zugriff auf diesen Bucket (Bucket-Beschränkung und Read and Write prüfen)',
    AuthorizationHeaderMalformed: 'Region passt nicht zum Endpoint (S3_ENDPOINT bzw. S3_REGION prüfen)',
    RequestTimeTooSkewed: 'Uhrzeit des Servers weicht zu stark ab',
  };

  private static async describeError(res: Response): Promise<string> {
    const text = res.status >= 400 ? await res.text().catch(() => '') : '';
    const code = /<Code>([A-Za-z]+)<\/Code>/.exec(text)?.[1];
    const hint = code ? S3Store.HINTS[code] : undefined;
    if (code) return `HTTP ${res.status}, ${code}${hint ? `: ${hint}` : ''}`;
    if (res.status === 401 || res.status === 403) return `HTTP ${res.status}, Schlüssel oder Bucket-Berechtigung prüfen`;
    return `HTTP ${res.status}`;
  }

  async download(name: string): Promise<RemoteFile | null> {
    const res = await this.request('GET', name);
    if (res.status === 404) {
      // 404 heißt bei S3 entweder „Datei fehlt“ (NoSuchKey) oder „Bucket fehlt“ (NoSuchBucket).
      const text = await res.text().catch(() => '');
      if (text.includes('NoSuchBucket')) throw new Error(`Objektspeicher: Bucket „${this.config.bucket}“ existiert nicht.`);
      return null;
    }
    if (!res.ok) throw new Error(`Objektspeicher: Datei „${name}“ konnte nicht gelesen werden (${await S3Store.describeError(res)}).`);
    return { data: Buffer.from(await res.arrayBuffer()), etag: res.headers.get('etag') ?? '' };
  }

  private async currentEtag(name: string): Promise<string | null> {
    const res = await this.request('HEAD', name);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Objektspeicher: Datei „${name}“ konnte nicht geprüft werden (${await S3Store.describeError(res)}).`);
    return res.headers.get('etag') ?? '';
  }

  async upload(name: string, data: Buffer, options: UploadOptions = {}): Promise<{ etag: string }> {
    // Bedingtes Schreiben per Vorabprüfung: funktioniert bei allen S3-kompatiblen Anbietern.
    // Das verbleibende Zeitfenster ist unkritisch, weil immer nur eine Instanz läuft.
    if (options.ifMatch || options.mustNotExist) {
      const etag = await this.currentEtag(name);
      if (options.mustNotExist && etag !== null) throw new RemoteConflictError('Die Datei im Objektspeicher existiert bereits.');
      if (options.ifMatch && etag !== options.ifMatch) throw new RemoteConflictError('Die Datei im Objektspeicher wurde zwischenzeitlich geändert.');
    }
    const res = await this.request('PUT', name, data);
    if (!res.ok) throw new Error(`Objektspeicher: Upload von „${name}“ fehlgeschlagen (${await S3Store.describeError(res)}).`);
    return { etag: res.headers.get('etag') ?? (await this.currentEtag(name)) ?? '' };
  }
}

/** Liest die S3-Konfiguration aus der Umgebung. Gibt undefined zurück, wenn nichts gesetzt ist. */
export function s3ConfigFromEnv(env: NodeJS.ProcessEnv): S3Config | undefined {
  const values = {
    endpoint: env.S3_ENDPOINT?.trim() ?? '',
    bucket: env.S3_BUCKET?.trim() ?? '',
    accessKeyId: env.S3_ACCESS_KEY_ID?.trim() ?? '',
    secretAccessKey: env.S3_SECRET_ACCESS_KEY?.trim() ?? '',
  };
  const names: Record<keyof typeof values, string> = {
    endpoint: 'S3_ENDPOINT',
    bucket: 'S3_BUCKET',
    accessKeyId: 'S3_ACCESS_KEY_ID',
    secretAccessKey: 'S3_SECRET_ACCESS_KEY',
  };
  const missing = (Object.keys(values) as Array<keyof typeof values>).filter((k) => values[k] === '');
  if (missing.length === 4) return undefined;
  if (missing.length > 0) throw new Error(`Der Objektspeicher ist nur teilweise konfiguriert. Es fehlt: ${missing.map((k) => names[k]).join(', ')}.`);
  let endpoint = values.endpoint.replace(/\/+$/, '');
  if (!/^https?:\/\//.test(endpoint)) endpoint = `https://${endpoint}`;
  let host: string;
  try {
    host = new URL(endpoint).host;
  } catch {
    throw new Error('S3_ENDPOINT ist keine gültige Adresse.');
  }
  // Region aus dem Endpunkt ableiten (s3.<region>.backblazeb2.com, s3.<region>.amazonaws.com), sonst „auto“ (R2).
  const region = env.S3_REGION?.trim() || /^s3[.-]([a-z0-9-]+)\./.exec(host)?.[1] || 'auto';
  const prefix = (env.S3_PREFIX?.trim() ?? 'valuechain').replace(/^\/+|\/+$/g, '');
  return { ...values, endpoint, region, prefix };
}
