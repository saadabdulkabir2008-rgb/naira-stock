// Cloudflare R2 private storage, through its S3-compatible API.
// Links are signed locally with AWS Signature Version 4, so no dependency is needed.
// Nothing here ever makes a bucket public: every download is a short-lived signed link.

const encoder = new TextEncoder();
const UNSIGNED_PAYLOAD = "UNSIGNED-PAYLOAD";
const ALGORITHM = "AWS4-HMAC-SHA256";

export interface StorageConfig {
  /** For example `https://<account id>.r2.cloudflarestorage.com`. May carry a path prefix for local development. */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** R2 uses `auto`. */
  region: string;
}

export interface PresignOptions {
  method: "GET" | "PUT" | "HEAD";
  key: string;
  /** Seconds until the link stops working. R2 allows one second to seven days. */
  expiresInSeconds: number;
  /** Headers the caller must send exactly as given, for example `content-type` on an upload. */
  requireHeaders?: Record<string, string>;
  now?: Date;
}

export interface ObjectInfo {
  exists: boolean;
  size: number | null;
  contentType: string | null;
  etag: string | null;
}

/** AWS requires these extra characters to be escaped, which encodeURIComponent leaves alone. */
export const encodeRfc3986 = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);

export const storageConfig = (env: { R2_ACCOUNT_ID?: string; R2_ACCESS_KEY_ID?: string; R2_SECRET_ACCESS_KEY?: string; VIDEO_BUCKET?: string; R2_ENDPOINT?: string }): StorageConfig => {
  const endpoint = (env.R2_ENDPOINT || `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).replace(/\/$/, "");
  return {
    endpoint,
    bucket: env.VIDEO_BUCKET || "nairastock-videos",
    accessKeyId: env.R2_ACCESS_KEY_ID || "",
    secretAccessKey: env.R2_SECRET_ACCESS_KEY || "",
    region: "auto",
  };
};

async function hmac(key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
}

async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(message));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** Refuses keys that could escape the folder or smuggle a query string. */
export function assertSafeKey(key: string) {
  if (!/^[a-z0-9][a-z0-9/_\-.]*$/.test(key) || key.includes("..") || key.includes("//")) {
    throw new Error("Unsafe storage key");
  }
}

export function objectPath(config: StorageConfig, key: string): string {
  assertSafeKey(key);
  const prefix = new URL(config.endpoint).pathname.replace(/\/$/, "");
  return `${prefix}/${[config.bucket, ...key.split("/")].map(encodeRfc3986).join("/")}`;
}

/**
 * Builds a signed link for one object. The signature covers the method, the object, the
 * expiry, the host and any required headers, so a link cannot be altered to fetch
 * something else, nor reused with a different method or content type.
 */
export async function presign(config: StorageConfig, options: PresignOptions): Promise<{ url: string; expiresAt: number }> {
  if (!config.accessKeyId || !config.secretAccessKey) throw new Error("R2 credentials are not configured");
  const now = options.now || new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const expires = Math.min(604_800, Math.max(1, Math.floor(options.expiresInSeconds)));
  const { host, protocol } = new URL(config.endpoint);
  const path = objectPath(config, options.key);

  const headers: Record<string, string> = { host };
  for (const [name, value] of Object.entries(options.requireHeaders ?? {})) headers[name.toLowerCase()] = value.trim();
  const signedHeaderNames = Object.keys(headers).sort();
  const signedHeaders = signedHeaderNames.join(";");
  const canonicalHeaders = signedHeaderNames.map((name) => `${name}:${headers[name]}\n`).join("");

  const credential = `${config.accessKeyId}/${date}/${config.region}/s3/aws4_request`;
  const query: Record<string, string> = {
    "X-Amz-Algorithm": ALGORITHM,
    "X-Amz-Content-Sha256": UNSIGNED_PAYLOAD,
    "X-Amz-Credential": credential,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": signedHeaders,
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((name) => `${encodeRfc3986(name)}=${encodeRfc3986(query[name])}`)
    .join("&");

  const canonicalRequest = [options.method, path, canonicalQuery, canonicalHeaders, signedHeaders, UNSIGNED_PAYLOAD].join("\n");
  const scope = `${date}/${config.region}/s3/aws4_request`;
  const stringToSign = [ALGORITHM, amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");

  const keyDate = await hmac(encoder.encode(`AWS4${config.secretAccessKey}`), date);
  const keyRegion = await hmac(keyDate, config.region);
  const keyService = await hmac(keyRegion, "s3");
  const keySigning = await hmac(keyService, "aws4_request");
  const signature = hex(await hmac(keySigning, stringToSign));

  return {
    url: `${protocol}//${host}${path}?${canonicalQuery}&X-Amz-Signature=${signature}`,
    expiresAt: now.getTime() + expires * 1_000,
  };
}

async function requestObject(
  config: StorageConfig,
  method: "GET" | "HEAD",
  key: string,
  range: [number, number | null] | null,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const { url } = await presign(config, { method, key, expiresInSeconds: 120 });
  return fetchImpl(url, {
    method,
    headers: range ? { range: range[1] === null ? `bytes=${range[0]}-` : `bytes=${range[0]}-${range[1]}` } : {},
    // Signed links are deliberately cacheable only for their short lifetime.
    cache: "no-store",
  });
}

export async function headObject(config: StorageConfig, key: string, fetchImpl: typeof fetch = fetch): Promise<ObjectInfo> {
  const response = await requestObject(config, "HEAD", key, null, fetchImpl);
  if (response.status === 404) return { exists: false, size: null, contentType: null, etag: null };
  if (!response.ok) throw new Error(`Storage returned ${response.status}`);
  const size = Number(response.headers.get("content-length"));
  return {
    exists: true,
    size: Number.isFinite(size) ? size : null,
    contentType: response.headers.get("content-type"),
    etag: response.headers.get("etag"),
  };
}

export interface Range {
  bytes: Uint8Array;
  /** Total size of the object, from the content-range header. */
  totalSize: number | null;
  /** True when the requested range lies beyond the end of the file. */
  beyondEnd: boolean;
}

export async function readRange(config: StorageConfig, key: string, start: number, end: number, fetchImpl: typeof fetch = fetch): Promise<Range> {
  const response = await requestObject(config, "GET", key, [start, end], fetchImpl);
  if (response.status === 416) return { bytes: new Uint8Array(0), totalSize: null, beyondEnd: true };
  if (!response.ok) throw new Error(`Storage returned ${response.status}`);
  const total = /\/(\d+|\*)$/.exec(response.headers.get("content-range") || "");
  const totalSize = total && total[1] !== "*" ? Number(total[1]) : null;
  return { bytes: new Uint8Array(await response.arrayBuffer()), totalSize, beyondEnd: false };
}

/** Reads the last `length` bytes of an object of known size. */
export async function readTail(config: StorageConfig, key: string, size: number, length: number, fetchImpl: typeof fetch = fetch) {
  return readRange(config, key, Math.max(0, size - length), size - 1, fetchImpl);
}

export function createStorage(env: { R2_ACCOUNT_ID?: string; R2_ACCESS_KEY_ID?: string; R2_SECRET_ACCESS_KEY?: string; VIDEO_BUCKET?: string; R2_ENDPOINT?: string }) {
  const config = storageConfig(env);
  return {
    config,
    presign: (options: PresignOptions) => presign(config, options),
    head: (key: string, fetchImpl: typeof fetch = fetch) => headObject(config, key, fetchImpl),
    readRange: (key: string, start: number, end: number, fetchImpl: typeof fetch = fetch) => readRange(config, key, start, end, fetchImpl),
    readTail: (key: string, size: number, length: number, fetchImpl: typeof fetch = fetch) => readTail(config, key, size, length, fetchImpl),
  };
}
