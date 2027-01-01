// Who is calling. The sign-in service is asked directly who a token belongs to, so
// nothing here ever trusts a value supplied by the browser.
import { HttpError } from "./http.ts";
import { createAuth, createRest } from "./supabase.ts";

export interface Actor {
  /** The user's id from the sign-in service, or null for an anonymous caller. */
  id: string | null;
  email: string | null;
  role: "anon" | "authenticated";
  /** The caller's own token, used for calls that must respect row security. */
  token: string | null;
}

export async function getActor(
  env: { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; SUPABASE_SERVICE_ROLE_KEY: string },
  request: Request,
  fetchImpl: typeof fetch = fetch,
): Promise<Actor> {
  const header = request.headers.get("authorization") || "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  if (!token || token === env.SUPABASE_ANON_KEY) return { id: null, email: null, role: "anon", token: null };
  // The service key must never reach a browser. If one is presented, it is treated as anonymous
  // rather than honoured: no function should ever act with the service key on a user's behalf.
  if (token === env.SUPABASE_SERVICE_ROLE_KEY) return { id: null, email: null, role: "anon", token: null };
  const answer = await createAuth(env, fetchImpl).who(token);
  if (!answer.ok || !answer.data?.id) {
    throw new HttpError(401, "not_signed_in", "Please sign in again.");
  }
  return { id: String(answer.data.id), email: typeof answer.data.email === "string" ? answer.data.email : null, role: "authenticated", token };
}

export function requireSignIn(actor: Actor): string {
  if (actor.role !== "authenticated" || !actor.id || !actor.token) {
    throw new HttpError(401, "not_signed_in", "Please sign in to continue.");
  }
  return actor.id;
}

/** Staff roles that operate the academy: the CEO and Administrators. */
export const OPS = ["ceo", "admin"];

/**
 * Reads the caller's role through the database, where it is stored, using the caller's
 * own token. A deactivated account is refused here as well.
 */
export async function requireRole(
  env: { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; SUPABASE_SERVICE_ROLE_KEY: string },
  actor: Actor,
  allowed: readonly string[],
  what: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  requireSignIn(actor);
  const client = createRest(env, fetchImpl).user(actor.token!);
  let role: unknown;
  let active: unknown;
  try {
    role = await client.rpc("current_role");
    active = await client.rpc("is_active_account");
  } catch (error) {
    if (error instanceof HttpError && error.status === 401) throw new HttpError(401, "not_signed_in", "Please sign in again.");
    throw error;
  }
  if (active !== true) throw new HttpError(403, "inactive_account", "This account is not active.");
  if (typeof role !== "string" || !allowed.includes(role)) {
    throw new HttpError(403, "forbidden", `You do not have permission to ${what}.`);
  }
  return role;
}
