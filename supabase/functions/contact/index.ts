// Receives a message from the public "Contact us" page.
//
// Anyone may use the contact page, so this function is careful: every field is
// checked, a hidden trap catches simple robots, and each address is limited to a
// handful of messages an hour. The message is stored and support staff are told.
import { HttpError, json, readJson, text } from "../_shared/http.ts";
import { context, type Env } from "../_shared/env.ts";
import { serve } from "../_shared/serve.ts";

const MAX_PER_HOUR = 5;
const WINDOW_MS = 60 * 60 * 1_000;

/** Best-effort, in memory: each instance of the function keeps its own short list. */
const sent = new Map<string, number[]>();

function limited(key: string): boolean {
  const now = Date.now();
  const recent = (sent.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_PER_HOUR) return true;
  recent.push(now);
  sent.set(key, recent);
  if (sent.size > 5_000) {
    for (const [address, times] of sent) if (!times.some((time) => now - time < WINDOW_MS)) sent.delete(address);
  }
  return false;
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const ctx = context(env);
  const body = await readJson(request);
  const accepted = () => json({ ok: true, message: "Thank you. Your message has been received and we will reply by email." }, 201);
  // The trap field is invisible to people. Anything that fills it is a robot: it gets
  // exactly the answer a person would, and nothing is stored.
  if (body.company || body.website) return accepted();

  const name = text(body.name, "Name", { min: 2, max: 120 })!;
  const email = text(body.email, "Email address", { max: 254 })!.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "invalid_request", "Enter a valid email address so we can reply.");
  const phone = text(body.phone, "Phone number", { max: 30, optional: true }) ?? "";
  const subject = text(body.subject, "Subject", { min: 3, max: 160 })!;
  const message = text(body.message, "Message", { min: 10, max: 4_000 })!;
  const page = text(body.page, "Page", { max: 200, optional: true }) ?? "";

  const address = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (limited(address)) {
    throw new HttpError(429, "too_many", "Several messages have already been sent from this connection. Please wait a while, or email us directly.");
  }

  await ctx.admin.insert("contact_messages", { name, email, phone, subject, message, page }, "select=id");

  // Tell support staff and management, so the message is seen rather than merely stored.
  const staff = (await ctx.admin.select("profiles", "select=id&role=in.(support,admin,ceo)&is_active=eq.true")) as Array<{ id: string }>;
  if (staff.length) {
    await ctx.admin.rpc("notify_users", {
      p_user_ids: staff.map((person) => person.id),
      p_title: "New message from the contact page",
      p_body: `${name}: ${subject}`,
      p_kind: "support",
      p_link: "/support/messages",
    });
  }
  return accepted();
}

serve(handleRequest);
