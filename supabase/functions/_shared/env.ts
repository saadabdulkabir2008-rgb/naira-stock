// Minimum interfaces for Supabase (database, sign-in) and Cloudflare R2 (private video storage).
import { createRest, createAuth } from "./supabase.ts";
import { createStorage } from "./r2.ts";

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  VIDEO_BUCKET: string;
  /** Where the public website is served, used for the certificate verification link. */
  PUBLIC_SITE_URL: string;
  ACADEMY_NAME?: string;
  /** Largest upload accepted, in bytes. Defaults to 500 MB. */
  MAX_VIDEO_BYTES?: string;
  /** Local development only: overrides the R2 endpoint. Never set in production. */
  R2_ENDPOINT?: string;
  [key: string]: string | undefined;
}

export const ACADEMY = (env: Env) => (env.ACADEMY_NAME || "NairaStock Academy").trim();

export interface Context {
  env: Env;
  /** Calls made with the service key. Never expose anything from here to the browser unchecked. */
  admin: ReturnType<typeof createRest>;
  /** Calls made as the signed-in user, so row security applies. */
  asUser: (token: string) => ReturnType<typeof createRest>;
  auth: ReturnType<typeof createAuth>;
  storage: ReturnType<typeof createStorage>;
  maxVideoBytes: number;
}

export function context(env: Env): Context {
  const base = createRest(env);
  return {
    env,
    admin: base.service,
    asUser: (token) => base.user(token),
    auth: createAuth(env),
    storage: createStorage(env),
    maxVideoBytes: Number(env.MAX_VIDEO_BYTES) > 0 ? Number(env.MAX_VIDEO_BYTES) : 500 * 1024 * 1024,
  };
}
