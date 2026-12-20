import { describe, expect, it } from 'vitest';
import { RemoteConflictError } from '../../server/src/services/onedrive';
import { S3Store, s3ConfigFromEnv, type S3Config } from '../../server/src/services/s3';
import { loadConfig } from '../../server/src/config';

const cfg: S3Config = {
  endpoint: 'https://s3.eu-central-003.backblazeb2.com',
  region: 'eu-central-003',
  bucket: 'mein-bucket',
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
  prefix: 'valuechain',
};

/** S3 im Arbeitsspeicher: speichert Objekte und vergibt eTags. */
function fakeS3() {
  const objects = new Map<string, { data: Buffer; etag: string }>();
  const calls: Array<{ method: string; url: string; headers: Record<string, string> }> = [];
  let n = 0;
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ method, url, headers });
    const key = new URL(url).pathname;
    const obj = objects.get(key);
    if (method === 'PUT') {
      const etag = `"etag-${++n}"`;
      objects.set(key, { data: Buffer.from(init!.body as Buffer), etag });
      return new Response(null, { status: 200, headers: { etag } });
    }
    if (!obj) return new Response('<Error><Code>NoSuchKey</Code></Error>', { status: 404 });
    return new Response(method === 'HEAD' ? null : new Uint8Array(obj.data), { status: 200, headers: { etag: obj.etag } });
  }) as typeof fetch;
  return { objects, calls, fetchFn };
}

describe('S3Store', () => {
  it('lädt hoch, lädt herunter und signiert jede Anfrage', async () => {
    const s3 = fakeS3();
    const store = new S3Store(cfg, s3.fetchFn, () => new Date('2026-12-20T12:00:00Z'));

    expect(await store.download('valuechain.sqlite')).toBeNull();
    const { etag } = await store.upload('valuechain.sqlite', Buffer.from('daten'), { mustNotExist: true });
    expect(etag).toBe('"etag-1"');
    const file = await store.download('valuechain.sqlite');
    expect(file?.data.toString()).toBe('daten');
    expect(file?.etag).toBe(etag);

    const put = s3.calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toBe('https://s3.eu-central-003.backblazeb2.com/mein-bucket/valuechain/valuechain.sqlite');
    expect(put.headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20261220\/eu-central-003\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
    expect(put.headers['x-amz-date']).toBe('20261220T120000Z');
    expect(JSON.stringify(s3.calls)).not.toContain(cfg.secretAccessKey);
  });

  it('erkennt Konflikte über den eTag', async () => {
    const s3 = fakeS3();
    const store = new S3Store(cfg, s3.fetchFn);
    await store.upload('a.sqlite', Buffer.from('1'));
    await expect(store.upload('a.sqlite', Buffer.from('2'), { mustNotExist: true })).rejects.toBeInstanceOf(RemoteConflictError);
    await expect(store.upload('a.sqlite', Buffer.from('2'), { ifMatch: '"veraltet"' })).rejects.toBeInstanceOf(RemoteConflictError);
    expect(await store.upload('a.sqlite', Buffer.from('2'), { ifMatch: '"etag-1"' })).toEqual({ etag: '"etag-2"' });
  });

  it('bricht bei fehlendem Bucket oder falschem Schlüssel ab, statt neu anzufangen', async () => {
    const noBucket = (async () => new Response('<Error><Code>NoSuchBucket</Code></Error>', { status: 404 })) as typeof fetch;
    await expect(new S3Store(cfg, noBucket).download('valuechain.sqlite')).rejects.toThrow(/Bucket „mein-bucket“ existiert nicht/);
    const forbidden = (async () => new Response(null, { status: 403 })) as typeof fetch;
    await expect(new S3Store(cfg, forbidden).download('valuechain.sqlite')).rejects.toThrow(/HTTP 403, Schlüssel/);
    const badKey = (async () =>
      new Response('<?xml version="1.0"?><Error><Code>InvalidAccessKeyId</Code><Message>x</Message></Error>', { status: 403 })) as typeof fetch;
    await expect(new S3Store(cfg, badKey).download('valuechain.sqlite')).rejects.toThrow(/HTTP 403, InvalidAccessKeyId: .*Master Application Key/);
  });
});

describe('S3-Konfiguration', () => {
  const full = { S3_ENDPOINT: 's3.eu-central-003.backblazeb2.com', S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's' };

  it('ist optional und meldet fehlende Werte', () => {
    expect(s3ConfigFromEnv({})).toBeUndefined();
    expect(() => s3ConfigFromEnv({ S3_BUCKET: 'b' })).toThrow(/S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY/);
  });

  it('leitet Region und Adresse ab', () => {
    expect(s3ConfigFromEnv(full)).toMatchObject({ endpoint: 'https://s3.eu-central-003.backblazeb2.com', region: 'eu-central-003', prefix: 'valuechain' });
    expect(s3ConfigFromEnv({ ...full, S3_ENDPOINT: 'https://abc.r2.cloudflarestorage.com' })?.region).toBe('auto');
    expect(s3ConfigFromEnv({ ...full, S3_REGION: 'us-west-004', S3_PREFIX: '/daten/' })).toMatchObject({ region: 'us-west-004', prefix: 'daten' });
  });

  it('erlaubt nicht S3 und OneDrive gleichzeitig', () => {
    expect(() =>
      loadConfig({ ...full, ONEDRIVE_TENANT_ID: 't', ONEDRIVE_CLIENT_ID: 'c', ONEDRIVE_CLIENT_SECRET: 's', ONEDRIVE_USER: 'u' }),
    ).toThrow(/nur einen Datenspeicher/);
  });
});
