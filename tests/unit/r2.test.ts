import { describe, it, expect } from "vitest";
import { createHmac, createHash } from "node:crypto";
import { presign, headObject, readRange, readTail, objectPath, assertSafeKey, encodeRfc3986, type StorageConfig } from "../../supabase/functions/_shared/r2.ts";

const CONFIG: StorageConfig = { endpoint: "https://acct.r2.cloudflarestorage.com", bucket: "nairastock-videos", accessKeyId: "key-id", secretAccessKey: "top-secret", region: "auto" };

/** AWS Signature Version 4, computed again here with Node's own crypto library. */
function referenceSignature(config: StorageConfig, { method, key, expires, amzDate, headers }: { method: string; key: string; expires: number; amzDate: string; headers: Record<string, string> }) {
  const path = `/${config.bucket}/${key}`;
  const date = amzDate.slice(0, 8);
  const scope = `${date}/${config.region}/s3/aws4_request`;
  const all = { host: new URL(config.endpoint).host, ...headers };
  const names = Object.keys(all).sort();
  const signed = names.join(";");
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Content-Sha256": "UNSIGNED-PAYLOAD",
    "X-Amz-Credential": `${config.accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": signed,
  };
  const canonicalQuery = Object.keys(query).sort().map((name) => `${encodeRfc3986(name)}=${encodeRfc3986(query[name])}`).join("&");
  const canonicalRequest = [method, path, canonicalQuery, names.map((name) => `${name}:${all[name]}\n`).join(""), signed, "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
  const hmac = (key: Buffer | string, message: string) => createHmac("sha256", key).update(message).digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${config.secretAccessKey}`, date), config.region), "s3"), "aws4_request");
  return { signature: createHmac("sha256", signingKey).update(stringToSign).digest("hex"), canonicalQuery };
}

const NOW = new Date("2026-12-25T10:30:00.000Z");

describe("signed storage links", () => {
  it("produces the signature AWS Signature Version 4 requires", async () => {
    const options = { method: "PUT" as const, key: "videos/abc.mp4", expiresInSeconds: 900, requireHeaders: { "Content-Type": "video/mp4" }, now: NOW };
    const link = await presign(CONFIG, options);
    const expected = referenceSignature(CONFIG, { method: "PUT", key: options.key, expires: 900, amzDate: "20261225T103000Z", headers: { "content-type": "video/mp4" } });
    const url = new URL(link.url);
    expect(url.origin + url.pathname).toBe("https://acct.r2.cloudflarestorage.com/nairastock-videos/videos/abc.mp4");
    expect(url.search.slice(1)).toBe(`${expected.canonicalQuery}&X-Amz-Signature=${expected.signature}`);
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(link.expiresAt).toBe(NOW.getTime() + 900_000);
  });

  it("binds each link to its object, method, content type and expiry", async () => {
    const base = { key: "videos/one.mp4", expiresInSeconds: 600, now: NOW };
    const signatures = new Set(
      (await Promise.all([
        presign(CONFIG, { ...base, method: "GET" }),
        presign(CONFIG, { ...base, method: "PUT" }),
        presign(CONFIG, { ...base, method: "HEAD" }),
        presign(CONFIG, { ...base, method: "GET", key: "videos/two.mp4" }),
        presign(CONFIG, { ...base, method: "GET", expiresInSeconds: 601 }),
        presign(CONFIG, { ...base, method: "GET", requireHeaders: { "content-type": "video/mp4" } }),
        presign({ ...CONFIG, secretAccessKey: "another-secret" }, { ...base, method: "GET" }),
      ])).map((link) => new URL(link.url).searchParams.get("X-Amz-Signature")),
    );
    // Seven links, seven different signatures: no link can be reused for another purpose.
    expect(signatures.size).toBe(7);
    for (const value of signatures) expect(value).toMatch(/^[0-9a-f]{64}$/);
  });

  it("limits expiry to what storage allows", async () => {
    expect(new URL((await presign(CONFIG, { method: "GET", key: "videos/a.mp4", expiresInSeconds: 99_999_999, now: NOW })).url).searchParams.get("X-Amz-Expires")).toBe("604800");
    expect(new URL((await presign(CONFIG, { method: "GET", key: "videos/a.mp4", expiresInSeconds: 0, now: NOW })).url).searchParams.get("X-Amz-Expires")).toBe("1");
  });

  it("refuses keys that could escape the video folder", () => {
    for (const key of ["../secret", "videos/../../x", "Videos/A.mp4", "videos/a.mp4?x=1", "https://evil.test/x", "videos//a.mp4", ""]) {
      expect(() => assertSafeKey(key), key).toThrow("Unsafe storage key");
    }
    expect(() => assertSafeKey("videos/2026/intro-lesson.mp4")).not.toThrow();
  });

  it("encodes special characters the way the signature requires", () => {
    expect(encodeRfc3986("a b&c=d/e")).toBe("a%20b%26c%3Dd%2Fe");
    expect(encodeRfc3986("!'()*")).toBe("%21%27%28%29%2A");
  });

  it("supports a local endpoint prefix for development", () => {
    expect(objectPath({ ...CONFIG, endpoint: "http://127.0.0.1:54321/r2/" }, "videos/a.mp4")).toBe("/r2/nairastock-videos/videos/a.mp4");
  });

  it("will not sign anything without credentials", async () => {
    await expect(presign({ ...CONFIG, secretAccessKey: "" }, { method: "GET", key: "videos/a.mp4", expiresInSeconds: 60 })).rejects.toThrow("not configured");
  });
});

/** A tiny fake object store that understands the small part of S3 these functions use. */
function fakeStore(objects: Map<string, { bytes: Uint8Array; contentType: string }>) {
  const calls: { method: string; path: string; range: string | null; signed: boolean }[] = [];
  const fetchImpl = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/"));
    calls.push({ method: init.method || "GET", path: url.pathname, range: (init.headers as Record<string, string>)?.range ?? null, signed: url.searchParams.has("X-Amz-Signature") });
    const object = objects.get(key);
    if (!object) return new Response("Not Found", { status: 404 });
    if ((init.method || "GET") === "HEAD") {
      return new Response(null, { status: 200, headers: { "content-length": String(object.bytes.length), "content-type": object.contentType, etag: '"abc"' } });
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec((init.headers as Record<string, string>)?.range || "");
    if (!range) return new Response(object.bytes, { status: 200, headers: { "content-type": object.contentType } });
    const start = Number(range[1]);
    const end = range[2] === "" ? object.bytes.length - 1 : Number(range[2]);
    if (start >= object.bytes.length) return new Response(null, { status: 416 });
    return new Response(object.bytes.subarray(start, end + 1), { status: 206, headers: { "content-range": `bytes ${start}-${end}/${object.bytes.length}` } });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe("reading objects", () => {
  const payload = new Uint8Array(1_000).map((_, index) => index % 251);
  const objects = new Map([["videos/a.mp4", { bytes: payload, contentType: "video/mp4" }]]);

  it("reports an object's size and type", async () => {
    const store = fakeStore(objects);
    expect(await headObject(CONFIG, "videos/a.mp4", store.fetchImpl)).toEqual({ exists: true, size: 1_000, contentType: "video/mp4", etag: '"abc"' });
    expect(await headObject(CONFIG, "videos/missing.mp4", store.fetchImpl)).toEqual({ exists: false, size: null, contentType: null, etag: null });
    expect(store.calls.every((call) => call.method === "HEAD" && call.signed)).toBe(true);
  });

  it("reads a byte range and the tail without downloading the whole file", async () => {
    const store = fakeStore(objects);
    const head = await readRange(CONFIG, "videos/a.mp4", 0, 255, store.fetchImpl);
    expect([...head.bytes]).toEqual([...payload.subarray(0, 256)]);
    expect(head.totalSize).toBe(1_000);
    const tail = await readTail(CONFIG, "videos/a.mp4", 1_000, 300, store.fetchImpl);
    expect([...tail.bytes]).toEqual([...payload.subarray(700)]);
    expect(store.calls.map((call) => call.range)).toEqual(["bytes=0-255", "bytes=700-999"]);
    const beyond = await readRange(CONFIG, "videos/a.mp4", 5_000, 5_100, store.fetchImpl);
    expect(beyond).toMatchObject({ beyondEnd: true, bytes: new Uint8Array(0) });
  });
});
