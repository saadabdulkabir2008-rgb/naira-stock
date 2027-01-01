import { json, readJson, HttpError } from "../_shared/http.ts";
import { serve } from "../_shared/serve.ts";

type ActivationEnv = Record<string, string>;

async function post(base: string, key: string, path: string, data: unknown): Promise<Response> {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(data),
  });
}

function authFailure(response: Response, body: Record<string, unknown>): HttpError {
  const code = String(body.code ?? body.error_code ?? "");
  const message = String(body.message ?? body.msg ?? body.error_description ?? "");
  if (/email_exists|user_already_exists|already_registered/i.test(code) ||
    /email.*already (?:exists|registered|in use)|user.*already registered/i.test(message)) {
    return new HttpError(409, "email_already_registered", "That email already has a Supabase account. Sign in with that account or use a different email address.");
  }
  if (response.status === 429) {
    return new HttpError(429, "rate_limited", "Too many setup attempts. Wait a few minutes, then try again.");
  }
  if (response.status === 401 || response.status === 403) {
    return new HttpError(503, "auth_service_configuration", "Account setup is not authorised by the server. The academy administrator needs to check the Supabase Edge Function service-role configuration.");
  }
  if (/weak_password|password.*(?:weak|short|strength)/i.test(`${code} ${message}`)) {
    return new HttpError(400, "password_policy_rejected", "Supabase rejected this password. Choose a longer password that meets the project's password policy, then try again.");
  }
  if (response.status === 422) {
    return new HttpError(400, "account_details_rejected", "Supabase rejected the account details. Check the email and password, then try again.");
  }
  if (response.status >= 500 || /database error|trigger|schema|relation .* does not exist/i.test(message)) {
    return new HttpError(503, "account_setup_database", "Supabase could not save the new account. The academy administrator needs to check the account-setup database SQL and Auth trigger in Supabase.");
  }
  return new HttpError(502, "account_creation_failed", "Supabase could not create the account. Check the email address and try again; if it continues, the academy administrator should inspect the activate-account Edge Function logs.");
}

export async function handleRequest(request: Request, env: ActivationEnv): Promise<Response> {
  if (request.method !== "POST") throw new HttpError(405, "method_not_allowed", "POST required.");
  const base = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!base || !key) {
    console.error("activate-account is missing server-side Supabase configuration");
    throw new HttpError(503, "account_setup_configuration", "Account setup is not configured on the server. The academy administrator needs to check the activate-account Edge Function secrets.");
  }

  const input = await readJson(request);
  const email = String(input.email ?? "").trim().toLowerCase();
  const initial = String(input.initial ?? "").trim().toLowerCase();
  const name = String(input.name ?? "").trim();
  const temporary = String(input.temporary ?? "");
  const password = String(input.password ?? "");
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
    temporary.length < 20 || temporary.length > 100 ||
    password === temporary || password.length < 12 ||
    new TextEncoder().encode(password).length > 72 ||
    !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)
  ) {
    throw new HttpError(400, "invalid_setup", "Check the email and use a new password with 12–72 characters, uppercase, lowercase and a number.");
  }

  const pending = await post(base, key, "/rest/v1/rpc/pending_login", { p_email: initial, p_password: temporary });
  if (!pending.ok) {
    console.error("activate-account pending credential check failed", pending.status);
    throw new HttpError(503, "account_setup_unavailable", "The setup credential could not be checked. The academy administrator needs to check the account-setup database SQL.");
  }
  const kind = await pending.json();
  if (!(kind === "owner" ? email !== initial && name.length >= 2 && name.length <= 120 : kind === "member" && email === initial)) {
    throw new HttpError(403, "invalid_setup_credential", "The temporary login or account details are not valid. Sign in again and retry the setup.");
  }

  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(temporary));
  const digest = Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, "0")).join("");
  const created = await post(base, key, "/auth/v1/admin/users", {
    email,
    password,
    email_confirm: true,
    app_metadata: { academy_digest: digest },
    user_metadata: { full_name: name },
  });
  if (!created.ok) {
    const details = await created.json().catch(() => ({})) as Record<string, unknown>;
    const failure = authFailure(created, details);
    console.error("activate-account Auth user creation failed", created.status, String(details.code ?? details.error_code ?? "unknown"));
    throw failure;
  }
  return json({ message: "Account ready." }, 201);
}

serve(handleRequest);
