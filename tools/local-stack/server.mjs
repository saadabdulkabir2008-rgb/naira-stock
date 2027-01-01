// The local environment: the real migrations, sign-in, data API, server functions
// and private object storage, running on this machine in one Node process.
//
//   npm run dev
//
// Everything in this folder is for development and the automated tests only. None of
// it is deployed: the deployed application talks to Supabase and Cloudflare R2.
import http from "node:http";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDatabase, ROOT, withClaims } from "./db.mjs";
import { executeRest, loadSchema, RestError } from "./postgrest.mjs";
import { createAuth, AuthError, LOCAL_KEYS } from "./auth.mjs";
import { loadFixtures } from "./fixtures.mjs";

export const LOCAL_DIR = path.join(ROOT, ".local-stack");
const R2_DIR = path.join(LOCAL_DIR, "r2");
const BUCKET = "nairastock-videos";
const FUNCTIONS = ["video-upload", "video-complete", "video-playback", "staff-invite", "certificate-pdf", "market-data", "contact"];
// Stand-in credentials that exist only on this machine.
const R2_KEYS = { accessKeyId: "local-r2-key", secretAccessKey: "local-r2-secret" };

const safeKey = (key) => /^[a-z0-9][a-z0-9/_\-.]*$/.test(key) && !key.includes("..") && !key.includes("//");

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

/** Builds the three parts of an outgoing response. Anything that is not a file is JSON. */
const send = (status, body, headers = {}) => {
  if (body === null || body === undefined) return { status, headers, body: null };
  if (Buffer.isBuffer(body)) return { status, headers, body };
  const payload = JSON.stringify(body);
  return { status, headers: { "content-type": "application/json; charset=utf-8", ...headers }, body: payload };
};

/** Parses the timestamp format signed links carry: 20261225T103000Z. */
const fromAmzDate = (value) => {
  if (!/^\d{8}T\d{6}Z$/.test(value ?? "")) return new Date("invalid");
  return new Date(`${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(9, 11)}:${value.slice(11, 13)}:${value.slice(13, 15)}Z`);
};

/**
 * Starts the local stack.
 * @param {{ port?: number, websiteOrigin?: string, log?: (line: string) => void }} [options]
 */
export async function startLocalStack(options = {}) {
  const port = options.port ?? 54321;
  const websiteOrigin = options.websiteOrigin ?? "http://localhost:5173";
  // Set once the server is listening, so port 0 (choose for me) works too.
  let base = "";
  const moduleAt = (relative) => import(pathToFileURL(path.join(ROOT, relative)).href);

  let db;
  let schema;
  let auth;
  let accounts = [];
  let invited = [];
  const accepted = new Set();

  // The database starts empty each time and the local fixtures are loaded afresh, so a
  // change to a migration is always reflected and nothing stale is carried over.
  const reset = async () => {
    if (db) await db.close().catch(() => {});
    await rm(R2_DIR, { recursive: true, force: true });
    db = await createDatabase();
    schema = await loadSchema(db);
    invited = [];
    auth = await createAuth(db, {
      iterations: 1_000,
      // Stands in for the invitation email, which this machine cannot send.
      onInvite: (email, password) => invited.push({ email, password }),
    });
    accounts = await loadFixtures({ db, auth, executeRest, schema });
    return { accounts, invited };
  };
  ({ accounts } = await reset());

  /** What Supabase gives each deployed function as environment variables. */
  const envForFunctions = () => ({
    SUPABASE_URL: base,
    SUPABASE_ANON_KEY: LOCAL_KEYS.anon,
    SUPABASE_SERVICE_ROLE_KEY: LOCAL_KEYS.service,
    R2_ACCOUNT_ID: "local",
    R2_ACCESS_KEY_ID: R2_KEYS.accessKeyId,
    R2_SECRET_ACCESS_KEY: R2_KEYS.secretAccessKey,
    R2_ENDPOINT: `${base}/r2`,
    VIDEO_BUCKET: BUCKET,
    PUBLIC_SITE_URL: websiteOrigin,
    ACADEMY_NAME: "NairaStock Academy",
    MAX_VIDEO_BYTES: String(500 * 1024 * 1024),
    WEBSITE_ORIGIN: `${websiteOrigin},${websiteOrigin.replace("localhost", "127.0.0.1")}`,
  });

  // Private object storage. As with real R2, a request is only honoured when it
  // carries a signature that matches it exactly and has not expired.
  async function handleStorage(req, url) {
    // The path is /r2/<bucket>/<key>.
    const [, , bucket, ...rest] = url.pathname.split("/");
    const key = decodeURIComponent(rest.join("/"));
    if (bucket !== BUCKET || !safeKey(key)) return send(404, { code: "NoSuchKey", message: "No such object" });
    const { presign } = await moduleAt("supabase/functions/_shared/r2.ts");
    const signedAt = url.searchParams.get("X-Amz-Date");
    const expected = await presign(
      { endpoint: `${base}/r2`, bucket, ...R2_KEYS, region: "auto" },
      {
        method: req.method,
        key,
        expiresInSeconds: Number(url.searchParams.get("X-Amz-Expires")) || 0,
        requireHeaders: req.method === "PUT" ? { "content-type": String(req.headers["content-type"] ?? "") } : {},
        now: fromAmzDate(signedAt),
      },
    );
    const valid = Number.isFinite(expected.expiresAt) && expected.expiresAt >= Date.now()
      && url.searchParams.get("X-Amz-Signature") === new URL(expected.url).searchParams.get("X-Amz-Signature");
    if (!valid) return send(403, { code: "AccessDenied", message: "The link is invalid, has expired or does not match this request" });

    const file = path.join(R2_DIR, bucket, key);
    const metadata = `${file}.meta.json`;
    if (req.method === "PUT") {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, await readBody(req));
      await writeFile(metadata, JSON.stringify({ contentType: req.headers["content-type"] ?? "application/octet-stream" }));
      return send(200, null, { etag: `"local-${Date.now()}"` });
    }
    let info;
    try {
      info = await stat(file);
    } catch {
      return send(404, { code: "NoSuchKey", message: "No such object" });
    }
    const { contentType } = JSON.parse(await readFile(metadata, "utf8"));
    const headers = { "content-type": contentType, "content-length": String(info.size), "accept-ranges": "bytes", etag: `"local-${info.size}"` };
    if (req.method === "HEAD") return send(200, null, headers);
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
    if (range) {
      const start = Number(range[1]);
      const end = range[2] === "" ? info.size - 1 : Math.min(Number(range[2]), info.size - 1);
      if (start >= info.size) return send(416, null, { "content-range": `bytes */${info.size}` });
      const slice = (await readFile(file)).subarray(start, end + 1); // only the requested part is read out
      return send(206, slice, { ...headers, "content-length": String(slice.length), "content-range": `bytes ${start}-${end}/${info.size}` });
    }
    return send(200, await readFile(file), headers);
  }

  // The data API. The caller is identified from the same headers supabase-js always sends.
  async function handleRest(req, url) {
    const { auth: caller, error } = auth.authenticate({ apikey: req.headers.apikey, authorization: req.headers.authorization });
    if (error) return send(error.status, { code: error.code, message: error.message });
    const [, , version, kind, ...rest] = url.pathname.split("/");
    if (version !== "v1") return send(404, { code: "42P01", message: "Unknown API version" });
    const method = req.method.toUpperCase();
    const raw = ["POST", "PATCH", "PUT", "DELETE"].includes(method) ? (await readBody(req)).toString("utf8") : "";
    const result = await executeRest(db, schema, {
      auth: { role: caller.role, sub: caller.sub },
      method,
      ...(kind === "rpc" ? { fn: rest[0] } : { table: [kind, ...rest].join("/") }),
      params: url.searchParams,
      headers: { prefer: req.headers.prefer ?? "", accept: req.headers.accept ?? "", range: req.headers.range ?? "" },
      body: raw ? JSON.parse(raw) : undefined,
    });
    const headers = {};
    if (method === "GET" && Array.isArray(result.body)) {
      const size = result.body.length;
      headers["content-range"] = `0-${Math.max(0, size - 1)}/${result.total === null ? "*" : result.total}`;
      headers["content-range-unit"] = "items";
    }
    return send(result.status, result.body, headers);
  }

  const handler = async (req, res) => {
    const url = new URL(req.url, base);
    // Local development only: the website runs on another local port.
    const cors = {
      "access-control-allow-origin": websiteOrigin,
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info, prefer, accept, range, origin",
      "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, HEAD, OPTIONS",
      "access-control-max-age": "86400",
      "access-control-expose-headers": "content-range, content-range-unit, x-total-count",
    };
    try {
      if (req.method === "OPTIONS") {
        res.writeHead(204, cors);
        res.end();
        return;
      }
      let outgoing;
      if (url.pathname === "/health") {
        outgoing = send(200, { ok: true, tables: Object.keys(schema.tables).length });
      } else if (url.pathname === "/__local/reset" && req.method === "POST") {
        const fresh = await reset();
        outgoing = send(200, { ok: true, accounts: fresh.accounts });
      } else if (url.pathname === "/__local/invitations") {
        // What the invitation emails would have contained, for testing staff invitations locally.
        outgoing = send(200, invited.map(({ email, password }) => ({ email, password, accepted: Boolean(accepted.has(email)) })));
      } else if (url.pathname === "/__local/invitations/accept" && req.method === "POST") {
        // Stands in for the invited person clicking the link in their email.
        const { email } = JSON.parse((await readBody(req)).toString("utf8") || "{}");
        const changed = await db.query("update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where lower(email) = lower($1)", [String(email ?? "")]);
        if (changed.rowCount) accepted.add(String(email).toLowerCase());
        outgoing = send(changed.rowCount ? 200 : 404, changed.rowCount ? { ok: true } : { message: "No such invitation" });
      } else if (url.pathname === "/.well-known/jwks.json") {
        outgoing = send(200, auth.jwks);
      } else if (url.pathname.startsWith("/auth/v1/")) {
        const raw = ["POST", "PUT", "PATCH"].includes(req.method) ? (await readBody(req)).toString("utf8") : "";
        const answer = await auth.handle({
          method: req.method,
          path: url.pathname.slice("/auth/v1".length),
          searchParams: url.searchParams,
          headers: req.headers,
          body: raw ? JSON.parse(raw) : {},
        });
        outgoing = send(answer.status, answer.body);
      } else if (url.pathname.startsWith("/rest/v1/")) {
        outgoing = await handleRest(req, url);
      } else if (url.pathname.startsWith("/r2/")) {
        outgoing = await handleStorage(req, url);
      } else if (url.pathname.startsWith("/functions/v1/")) {
        const name = url.pathname.split("/")[3];
        if (!FUNCTIONS.includes(name)) throw new RestError(404, "PGRST202", `Unknown function "${name}"`);
        const [module, shared] = await Promise.all([moduleAt(`supabase/functions/${name}/index.ts`), moduleAt("supabase/functions/_shared/http.ts")]);
        const headers = Object.fromEntries(Object.entries(req.headers).filter(([header]) => !["host", "connection", "content-length"].includes(header)));
        const request = new Request(url, {
          method: req.method,
          headers,
          ...(req.method === "GET" || req.method === "HEAD" ? {} : { body: await readBody(req) }),
        });
        outgoing = await shared.withCors(module.handleRequest)(request, envForFunctions());
      } else {
        outgoing = send(404, { code: "not_found", message: `No local endpoint for ${req.method} ${url.pathname}` });
      }
      // Responses built by a server function are passed through as they are.
      if (outgoing instanceof Response) {
        const { status, headers } = outgoing;
        res.writeHead(status, { ...cors, ...Object.fromEntries(headers.entries()) });
        return res.end(req.method === "HEAD" ? undefined : Buffer.from(await outgoing.arrayBuffer()));
      }
      res.writeHead(outgoing.status, { ...cors, ...outgoing.headers });
      res.end(req.method === "HEAD" || outgoing.body === null ? undefined : outgoing.body);
    } catch (error) {
      const known = error instanceof RestError || error instanceof AuthError;
      if (!known) console.error(error);
      res.writeHead(known ? error.status : 500, { ...cors, "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(known ? { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } : { code: "server_error", message: "Local stack error (see terminal)" }));
    }
  };

  const server = http.createServer(handler);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  const listeningOn = typeof address === "object" && address ? address.port : port;
  base = `http://127.0.0.1:${listeningOn}`;

  return {
    port: listeningOn,
    base,
    server,
    accounts,
    db: () => db,
    auth: () => auth,
    /** Brings the database and object storage back to the state they started in. */
    reset: async () => {
      accepted.clear();
      return reset();
    },
    /** Stands in for an invited person clicking the link in their invitation email. */
    acceptInvitation: async (email) => {
      const changed = await db.query("update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where lower(email) = lower($1)", [email]);
      if (changed.rowCount) accepted.add(email.toLowerCase());
      return changed.rowCount > 0;
    },
    /** What Supabase Edge Functions are given as environment variables. */
    env: envForFunctions,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await db.close().catch(() => {});
    },
    sql: (text, params = []) => db.query(text, params),
    asUser: (sub, run) => withClaims(db, { sub, role: "authenticated" }, run),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stack = await startLocalStack({ websiteOrigin: process.env.LOCAL_SITE_ORIGIN || "http://localhost:5173" });
  console.log(`\n  Local environment running at ${stack.base}`);
  console.log("  Everything here is make-believe and lives only on this machine.");
  console.log("  Sign-in, data, functions and private storage reset each time it starts.\n");
  for (const account of stack.accounts) console.log(`  ${account.role.padEnd(12)} ${account.email.padEnd(42)} ${account.password}`);
  console.log("");
}
