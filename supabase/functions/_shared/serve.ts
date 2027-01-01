// Boots a function on Supabase Edge Functions. Under Node (the automated tests and the
// local environment) `handleRequest` is imported and called directly instead.
import { withCors } from "./http.ts";

const KEYS = [
  "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY",
  "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "VIDEO_BUCKET", "R2_ENDPOINT",
  "PUBLIC_SITE_URL", "ACADEMY_NAME", "MAX_VIDEO_BYTES", "WEBSITE_ORIGIN",
] as const;

type Handler = (request: Request, env: Record<string, string>) => Promise<Response>;

export function serve(handler: Handler) {
  const wrapped = withCors(handler);
  const runtime = (globalThis as { Deno?: { serve?: (responder: (request: Request) => Promise<Response>) => void; env?: { get?: (key: string) => string | undefined } } }).Deno;
  if (runtime?.serve) {
    const env = Object.fromEntries(KEYS.map((key) => [key, runtime.env?.get?.(key) ?? undefined]));
    runtime.serve((request) => wrapped(request, env));
  }
  return wrapped;
}
