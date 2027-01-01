// A very small client for Supabase's data API (PostgREST) and sign-in service (GoTrue),
// built on fetch. Only what the server functions need.
import { HttpError, PUBLIC_ERROR } from "./http.ts";

type Fetch = typeof fetch;

export interface RestCall {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Path after `/rest/v1/`, for example `videos?id=eq.…` or `rpc/current_role`. */
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export function createRest(env: { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; SUPABASE_SERVICE_ROLE_KEY: string }, fetchImpl: Fetch = fetch) {
  const call = async (key: string, token: string, { method, path, body, headers }: RestCall): Promise<any> => {
    const response = await fetchImpl(`${env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: key,
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        prefer: headers?.prefer || (body !== undefined ? "return=representation" : ""),
        accept: "application/json",
        ...Object.fromEntries(Object.entries(headers ?? {}).filter(([name]) => name !== "prefer")),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let data: any = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!response.ok) {
      const code = data?.code || `http_${response.status}`;
      // Database rules raise messages written for people ("This cohort is full"); pass those on.
      const message = typeof data?.message === "string" && data.code ? data.message : PUBLIC_ERROR;
      throw new HttpError(response.status === 401 ? 401 : response.status === 403 ? 403 : response.status < 500 ? response.status : 502, code, message);
    }
    return data;
  };

  const wrap = (key: string, token: string) => ({
    select: async (table: string, query = "", headers?: Record<string, string>) => call(key, token, { method: "GET", path: `${table}${query ? `?${query}` : ""}`, headers }),
    insert: async (table: string, row: unknown, query = "") => call(key, token, { method: "POST", path: `${table}${query ? `?${query}` : ""}`, body: row }),
    update: async (table: string, patch: Record<string, unknown>, query: string) =>
      call(key, token, { method: "PATCH", path: `${table}?${query}`, body: patch, headers: { prefer: "return=representation" } }),
    rpc: async (name: string, args: Record<string, unknown> = {}) => call(key, token, { method: "POST", path: `rpc/${name}`, body: args }),
  });

  return {
    service: wrap(env.SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_SERVICE_ROLE_KEY),
    user: (token: string) => wrap(env.SUPABASE_ANON_KEY, token),
  };
}

export function createAuth(env: { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; SUPABASE_SERVICE_ROLE_KEY: string }, fetchImpl: Fetch = fetch) {
  const base = env.SUPABASE_URL.replace(/\/$/, "");
  const request = async (method: "GET" | "POST" | "PUT" | "DELETE", path: string, { token, body, admin = false }: { token?: string; body?: unknown; admin?: boolean }) => {
    const response = await fetchImpl(`${base}/auth/v1${path}`, {
      method,
      headers: {
        apikey: admin ? env.SUPABASE_SERVICE_ROLE_KEY : env.SUPABASE_ANON_KEY,
        ...(admin || token ? { authorization: `Bearer ${admin ? env.SUPABASE_SERVICE_ROLE_KEY : token}` } : {}),
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let data: any = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    return { status: response.status, ok: response.ok, data };
  };
  return {
    /** Asks the sign-in service who this token belongs to. */
    who: (token: string) => request("GET", "/user", { token }),
    invite: (email: string, data: Record<string, unknown>) => request("POST", "/admin/invite", { body: { email, data }, admin: true }),
  };
}

export type Rest = ReturnType<typeof createRest>;
