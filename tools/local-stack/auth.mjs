// Emulates the Supabase Auth (GoTrue) endpoints the application uses: email and
// password sign-up and sign-in, refresh tokens, the current-user endpoint and
// the admin user API used by `create:ceo` and the staff-invite function.
//
// Access tokens are real RS256 JWTs signed with a key generated for this run and
// published at /.well-known/jwks.json, so Edge Functions verify them exactly as
// they verify hosted tokens.
import { generateKeyPairSync, pbkdf2Sync, randomBytes, randomUUID, sign, timingSafeEqual, verify } from "node:crypto";

// Harmless placeholders that exist only in the local stack.
export const LOCAL_KEYS = { anon: "local-anon-key", service: "local-service-key" };

const ACCESS_SECONDS = 3600;
const REFRESH_SECONDS = 60 * 60 * 24 * 30;

export class AuthError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const base64url = (input) => Buffer.from(input).toString("base64url");
const hashPassword = (password, salt, iterations) =>
  `pbkdf2$${iterations}$${salt}$${pbkdf2Sync(password, salt, iterations, 32, "sha256").toString("hex")}`;

export function passwordProblem(password) {
  if (typeof password !== "string" || password.length < 8) return "Password must be at least 8 characters.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "Password must include an uppercase letter, a lowercase letter and a number.";
  }
  return null;
}

export const isEmail = (value) => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export async function createAuth(db, { iterations = 100_000, onInvite = null } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = publicKey.export({ format: "jwk" });
  const jwks = { keys: [{ kty: "RSA", n: jwk.n, e: jwk.e, kid: "local-stack", use: "sig", alg: "RS256" }] };

  await db.exec(`create schema if not exists local_auth;
    create table if not exists local_auth.refresh_tokens (
      token text primary key,
      user_id uuid not null,
      session_id text not null,
      expires_at timestamptz not null);`);

  function signJwt(payload) {
    const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const body = base64url(JSON.stringify(payload));
    const signature = sign("RSA-SHA256", Buffer.from(`${header}.${body}`), privateKey).toString("base64url");
    return `${header}.${body}.${signature}`;
  }

  function verifyJwt(token) {
    if (typeof token !== "string") return null;
    const [header, body, signature] = token.split(".");
    if (!header || !body || !signature) return null;
    try {
      const valid = verify("RSA-SHA256", Buffer.from(`${header}.${body}`), publicKey, Buffer.from(signature, "base64url"));
      if (!valid) return null;
      const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
      if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) return null;
      return payload;
    } catch {
      return null;
    }
  }

  function userJson(row) {
    return {
      id: row.id,
      aud: "authenticated",
      role: "authenticated",
      email: row.email,
      email_confirmed_at: row.email_confirmed_at ?? null,
      phone: "",
      confirmed_at: row.email_confirmed_at ?? null,
      last_sign_in_at: row.last_sign_in_at ?? null,
      app_metadata: row.raw_app_meta_data || { provider: "email", providers: ["email"] },
      user_metadata: row.raw_user_meta_data || {},
      identities: [{
        id: row.id,
        user_id: row.id,
        identity_data: { sub: row.id, email: row.email, email_verified: Boolean(row.email_confirmed_at) },
        provider: "email",
        last_sign_in_at: row.last_sign_in_at ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
      }],
      created_at: row.created_at,
      updated_at: row.updated_at,
      is_anonymous: false,
    };
  }

  const loadUser = async (id) => (await db.query("select * from auth.users where id = $1", [id])).rows[0] ?? null;
  const loadByEmail = async (email) => (await db.query("select * from auth.users where lower(email) = lower($1)", [email])).rows[0] ?? null;

  async function session(user) {
    const now = Math.floor(Date.now() / 1000);
    const sessionId = randomUUID();
    const refreshToken = randomBytes(32).toString("base64url");
    await db.query(
      `insert into local_auth.refresh_tokens (token, user_id, session_id, expires_at)
       values ($1, $2, $3, now() + make_interval(secs => ${REFRESH_SECONDS}))`,
      [refreshToken, user.id, sessionId],
    );
    const metadata = user.raw_user_meta_data || {};
    const payload = {
      aud: "authenticated",
      role: "authenticated",
      email: user.email,
      sub: user.id,
      iat: now,
      exp: now + ACCESS_SECONDS,
      session_id: sessionId,
      user_metadata: metadata,
      app_metadata: { provider: "email", providers: ["email"] },
      is_anonymous: false,
    };
    return {
      access_token: signJwt(payload),
      token_type: "bearer",
      expires_in: ACCESS_SECONDS,
      expires_at: now + ACCESS_SECONDS,
      refresh_token: refreshToken,
      user: userJson(user),
    };
  }

  async function createUser({ email, password, email_confirm = true, user_metadata = {} } = {}, { admin = false } = {}) {
    const normalised = String(email ?? "").trim().toLowerCase();
    if (!isEmail(normalised)) throw new AuthError(422, "validation_failed", "A valid email address is required.");
    if (password !== undefined && password !== null && password !== "") {
      const problem = passwordProblem(password);
      if (problem) throw new AuthError(422, "weak_password", problem);
    } else if (!admin) {
      throw new AuthError(422, "validation_failed", "Password should be at least 8 characters.");
    }
    if (await loadByEmail(normalised)) throw new AuthError(422, "user_already_exists", "User already registered");
    const salt = randomBytes(16).toString("hex");
    const { rows } = await db.query(
      `insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data, raw_app_meta_data)
       values ($1, $2, $3, $4, $5, $6) returning *`,
      [randomUUID(), normalised, password ? hashPassword(password, salt, iterations) : null,
        email_confirm ? new Date() : null, user_metadata, { provider: "email", providers: ["email"] }],
    );
    return userJson(rows[0]);
  }

  async function signIn(email, password) {
    const row = await loadByEmail(String(email ?? "").trim().toLowerCase());
    const parts = row?.encrypted_password?.split("$");
    const encoded = row && parts?.length === 4
      ? hashPassword(String(password ?? ""), parts[2], Number(parts[1]))
      : null;
    if (!row || !encoded || !timingSafeEqual(Buffer.from(encoded), Buffer.from(row.encrypted_password))) {
      throw new AuthError(400, "invalid_credentials", "Invalid login credentials");
    }
    if (!row.email_confirmed_at) throw new AuthError(400, "email_not_confirmed", "Email not confirmed");
    await db.query("update auth.users set last_sign_in_at = now() where id = $1", [row.id]);
    return session(await loadUser(row.id));
  }

  async function refresh(token) {
    const row = (await db.query("select * from local_auth.refresh_tokens where token = $1", [token])).rows[0];
    if (!row || new Date(row.expires_at) <= new Date()) {
      throw new AuthError(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
    }
    const user = await loadUser(row.user_id);
    if (!user) throw new AuthError(400, "refresh_token_not_found", "Invalid Refresh Token: Refresh Token Not Found");
    await db.query("delete from local_auth.refresh_tokens where token = $1", [token]);
    return session(user);
  }

  const revokeSession = (sessionId) => db.query("delete from local_auth.refresh_tokens where session_id = $1", [sessionId]);
  const revokeAll = (userId) => db.query("delete from local_auth.refresh_tokens where user_id = $1", [userId]);

  async function updateUser(id, patch) {
    const row = await loadUser(id);
    if (!row) throw new AuthError(404, "user_not_found", "User not found");
    if (patch.password !== undefined) {
      const problem = passwordProblem(patch.password);
      if (problem) throw new AuthError(422, "weak_password", problem);
    }
    if (patch.email !== undefined && !isEmail(patch.email)) {
      throw new AuthError(422, "validation_failed", "A valid email address is required.");
    }
    const metadata = patch.user_metadata !== undefined
      ? { ...(row.raw_user_meta_data || {}), ...patch.user_metadata }
      : row.raw_user_meta_data;
    await db.query(
      `update auth.users set
         email = coalesce($2, email),
         encrypted_password = case when $3::text is null then encrypted_password
                                   else $3::text end,
         email_confirmed_at = case when $4::boolean is null then email_confirmed_at
                                   when $4::boolean then coalesce(email_confirmed_at, now()) end,
         raw_user_meta_data = $5,
         updated_at = now()
       where id = $1`,
      [id, patch.email ?? null,
        patch.password ? hashPassword(patch.password, randomBytes(16).toString("hex"), iterations) : null,
        patch.email_confirm ?? null, metadata],
    );
    await revokeAll(id);
    return userJson(await loadUser(id));
  }

  async function removeUser(id) {
    const row = await loadUser(id);
    if (!row) throw new AuthError(404, "user_not_found", "User not found");
    await db.query("delete from auth.users where id = $1", [id]);
  }

  // Resolves the caller from the `apikey` and `Authorization` headers.
  function authenticate(headers = {}) {
    if (headers.apikey !== LOCAL_KEYS.anon && headers.apikey !== LOCAL_KEYS.service) {
      return { error: new AuthError(401, "invalid_api_key", "Invalid API key") };
    }
    const [scheme, value] = String(headers.authorization ?? "").split(" ");
    if (scheme?.toLowerCase() !== "bearer" || !value) return { auth: { role: "anon", sub: null } };
    if (value === LOCAL_KEYS.service) {
      if (headers.apikey !== LOCAL_KEYS.service) return { error: new AuthError(401, "invalid_claim", "Service key requires the service apikey") };
      return { auth: { role: "service_role", sub: null, service: true } };
    }
    if (value === LOCAL_KEYS.anon) return { auth: { role: "anon", sub: null } };
    const payload = verifyJwt(value);
    if (!payload) return { error: new AuthError(401, "bad_jwt", "Invalid JWT: token expired or signature invalid") };
    return { auth: { role: "authenticated", sub: payload.sub, payload } };
  }

  const requireService = (auth) => {
    if (!auth?.service) throw new AuthError(403, "insufficient_access_level", "The request is missing an API key or the key is restricted");
  };
  const requireUser = (auth) => {
    if (!auth?.sub) throw new AuthError(401, "not_authenticated", "The request lacks a valid user session");
    return auth.sub;
  };

  // req: { method, path, searchParams, body, headers }  ->  { status, body }
  async function handle(req) {
    const path = req.path.replace(/^\/+|\/+$/g, "");
    if (req.method === "GET" && path === ".well-known/jwks.json") return { status: 200, body: jwks };
    if (req.method === "GET" && path === "settings") {
      return { status: 200, body: { external: { anonymous_users: false, email: true }, disable_signup: false, mailer_autoconfirm: true } };
    }
    const { auth, error } = authenticate(req.headers);
    if (error) throw error;
    const body = req.body || {};
    const grant = req.searchParams?.get("grant_type");

    if (req.method === "POST" && path === "token") {
      if (grant === "password") return { status: 200, body: await signIn(body.email, body.password) };
      if (grant === "refresh_token") return { status: 200, body: await refresh(body.refresh_token) };
      throw new AuthError(400, "unsupported_grant_type", "Unsupported grant type");
    }
    if (req.method === "POST" && path === "signup") {
      const user = await createUser({
        email: body.email, password: body.password, email_confirm: true,
        user_metadata: body.options?.data ?? body.data ?? {},
      });
      // Shaped exactly as the hosted service answers when no confirmation is needed:
      // the session at the top level, with the user inside it.
      return { status: 200, body: await session(user) };
    }
    if (req.method === "POST" && path === "recover") return { status: 200, body: {} };
    if (req.method === "POST" && path === "logout") {
      if (auth.payload) await revokeSession(auth.payload.session_id);
      return { status: 204, body: null };
    }
    if (req.method === "GET" && path === "user") {
      const user = await loadUser(requireUser(auth));
      if (!user) throw new AuthError(401, "bad_jwt", "User no longer exists");
      return { status: 200, body: userJson(user) };
    }
    if (req.method === "PUT" && path === "user") {
      const patch = {};
      if (body.password !== undefined) patch.password = body.password;
      if (body.email !== undefined) patch.email = body.email;
      if (body.data !== undefined) patch.user_metadata = body.data;
      return { status: 200, body: await updateUser(requireUser(auth), patch) };
    }

    // Staff invitations. The hosted service emails an invitation link; this machine
    // has no mail server, so the invited person's temporary password is handed to
    // `onInvite` (the local server prints it in its terminal) and never returned to
    // the caller.
    if (req.method === "POST" && path === "admin/invite") {
      requireService(auth);
      const email = String(body.email ?? "").trim().toLowerCase();
      if (await loadByEmail(email)) throw new AuthError(422, "email_exists", "Already registered");
      const password = `${randomBytes(9).toString("base64url")}A1`;
      const user = await createUser({ email, password, email_confirm: false, user_metadata: body.data ?? {} }, { admin: true });
      if (onInvite) onInvite(user.email, password);
      return { status: 200, body: user };
    }

    const admin = path.match(/^admin\/users(?:\/([^/]+))?$/);
    if (admin) {
      requireService(auth);
      if (req.method === "POST" && !admin[1]) {
        return { status: 200, body: await createUser({
          email: body.email, password: body.password, email_confirm: body.email_confirm ?? true,
          user_metadata: body.user_metadata ?? {},
        }, { admin: true }) };
      }
      if (req.method === "GET" && !admin[1]) {
        const users = (await db.query("select * from auth.users order by created_at")).rows.map(userJson);
        return { status: 200, body: { users, page: 1, perPage: users.length, total: users.length, lastPage: 1, aud: "authenticated" } };
      }
      if (req.method === "GET") {
        const user = await loadUser(admin[1]);
        if (!user) throw new AuthError(404, "user_not_found", "User not found");
        return { status: 200, body: userJson(user) };
      }
      if (req.method === "PUT") {
        const patch = {};
        if (body.password !== undefined) patch.password = body.password;
        if (body.email !== undefined) patch.email = body.email;
        if (body.email_confirm !== undefined) patch.email_confirm = body.email_confirm;
        if (body.user_metadata !== undefined) patch.user_metadata = body.user_metadata;
        return { status: 200, body: await updateUser(admin[1], patch) };
      }
      if (req.method === "DELETE") {
        await removeUser(admin[1]);
        return { status: 204, body: null };
      }
    }
    throw new AuthError(404, "not_found", `No auth endpoint for ${req.method} /${path}`);
  }

  return { jwks, verifyJwt, authenticate, handle, createUser, signIn, revokeAll };
}
