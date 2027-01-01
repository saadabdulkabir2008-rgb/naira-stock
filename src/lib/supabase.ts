import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, FUNCTIONS } from "./config";

/** One client for the whole application. Row-level security does the authorising. */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/**
 * Calls a server function with the signed-in user's own session, so the function
 * (and the database rules it relies on) see exactly who is asking.
 */
export async function callFunction<T>(name: string, body: unknown = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const response = await fetch(`${FUNCTIONS}/${name}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(data.session ? { authorization: `Bearer ${data.session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload?.message === "string" ? payload.message : "That did not work. Please try again.";
    const error = new Error(message) as Error & { status?: number; code?: string };
    error.status = response.status;
    error.code = payload?.error;
    throw error;
  }
  return payload as T;
}

/** Turns a database or network error into something a person can act on. */
export function friendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const text = raw.trim();
  if (!text) return "Something went wrong. Please try again.";
  if (/fetch|network|failed to fetch|load failed/i.test(text)) return "Could not reach the server. Check your connection and try again.";
  if (/row-level security policy|permission denied for/i.test(text)) return "You do not have permission to do that.";
  if (/JWT|token expired|Invalid token|not_authenticated/i.test(text)) return "Your session has expired. Please sign in again.";
  if (/violates unique constraint|duplicate key/i.test(text)) return "That has already been added.";
  if (/violates (a )?check constraint|invalid input value/i.test(text)) return "Some of the values entered are not valid. Please check and try again.";
  if (/invalid input syntax|invalid uuid|is not present|PGRST/i.test(text)) return "Some of the values entered are not valid. Please check and try again.";
  if (/Could not find the function|schema cache/i.test(text)) return "That action is not available right now.";
  // Database rules raise messages written for people ("This cohort is full"). Pass those on.
  if (/^[A-Z][^.]{6,}$/.test(text.replace(/[.!?]$/, "")) && !/["';=]|select |insert |update |relation|column|syntax|constraint|null value/i.test(text)) {
    return text.endsWith(".") ? text : `${text}.`;
  }
  return "That did not work. Please try again.";
}
