// The public contact form's server function: anyone can reach it, so it must be careful.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { handleRequest } from "../../supabase/functions/contact/index.ts";
import { withCors } from "../../supabase/functions/_shared/http.ts";

const KEYS = { anon: "anon-key", service: "service-key" };
const ENV = { SUPABASE_URL: "https://db.local", SUPABASE_ANON_KEY: KEYS.anon, SUPABASE_SERVICE_ROLE_KEY: KEYS.service };
const MESSAGE = { name: "Prospective Student", email: "Person@Example.org", phone: "0801 234 5678", subject: "Question about Cohort 2", message: "Could you tell me whether the live sessions are recorded?", page: "/contact" };

let calls: Array<{ url: string; method: string; auth: string; body: any }>;
let inserts: any[];
const SUPPORT = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4111-8111-222222222222"];

async function standIn(input: string | URL | Request, init: RequestInit = {}) {
  const url = new URL(String(input));
  const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
  const auth = new Headers(init.headers).get("authorization")?.replace("Bearer ", "") ?? "";
  calls.push({ url: url.pathname + url.search, method: (init.method as string) || "GET", auth, body });
  const reply = (status: number, value: unknown) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
  if (url.pathname.endsWith("/rest/v1/contact_messages")) {
    inserts.push(body);
    return reply(201, [{ id: "abc" }]);
  }
  if (url.pathname.endsWith("/rest/v1/profiles")) return reply(200, SUPPORT.map((id) => ({ id })));
  if (url.pathname.endsWith("/rest/v1/rpc/notify_users")) return reply(200, null);
  throw new Error(`Unexpected request ${url.pathname}`);
}

const send = (body: unknown, headers: Record<string, string> = {}) => withCors(handleRequest)(new Request("https://db.local/functions/v1/contact", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }), ENV);
const answer = async (...args: Parameters<typeof send>) => {
  const response = await send(...args);
  return { status: response.status, body: await response.json() };
};

beforeEach(() => {
  calls = [];
  inserts = [];
  vi.stubGlobal("fetch", vi.fn(standIn));
});
afterEach(() => vi.unstubAllGlobals());

describe("contact form", () => {
  it("stores a valid message and tells support staff, using the service key for both", async () => {
    const result = await answer(MESSAGE, { "cf-connecting-ip": "196.1.1.1" });
    expect(result.status).toBe(201);
    expect(result.body.message).toContain("Thank you");
    expect(inserts).toEqual([{ ...MESSAGE, email: "person@example.org" }]);
    expect(calls.every((call) => call.auth === KEYS.service)).toBe(true);
    const notified = calls.find((call) => call.url.endsWith("/rpc/notify_users"));
    expect(notified.body).toMatchObject({ p_user_ids: SUPPORT, p_title: "New message from the contact page", p_body: "Prospective Student: Question about Cohort 2", p_link: "/support/messages" });
    expect(calls.find((call) => call.url.includes("/rest/v1/profiles"))?.url).toContain("role=in.(support,admin,ceo)");
  });

  it("answers robots as if they succeeded, but stores nothing", async () => {
    const result = await answer({ ...MESSAGE, company: "Cheap SEO Services Ltd" });
    expect(result.status).toBe(201);
    expect(inserts).toHaveLength(0);
    expect(calls).toHaveLength(0); // not even a lookup
  });

  it("refuses malformed input without touching the database", async () => {
    for (const patch of [{ name: "A" }, { email: "nope" }, { subject: "hi" }, { message: "too short" }, { message: "x".repeat(4_001) }, { name: 42 }]) {
      const result = await answer({ ...MESSAGE, ...patch }, { "cf-connecting-ip": "196.1.1.2" });
      expect(result.status, JSON.stringify(patch).slice(0, 30)).toBe(400);
    }
    expect(inserts).toHaveLength(0);
  });

  it("limits how often one connection may send", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) expect((await answer({ ...MESSAGE, subject: `Message ${attempt}` }, { "cf-connecting-ip": "196.1.1.3" })).status).toBe(201);
    const sixth = await answer(MESSAGE, { "cf-connecting-ip": "196.1.1.3" });
    expect(sixth.status).toBe(429);
    expect(inserts).toHaveLength(5);
    // A different connection is not affected.
    expect((await answer(MESSAGE, { "cf-connecting-ip": "196.1.1.4" })).status).toBe(201);
  });

  it("works with no sign-in at all and never returns anything stored", async () => {
    const result = await answer(MESSAGE, { "cf-connecting-ip": "196.1.1.9" });
    expect(Object.keys(result.body).sort()).toEqual(["message", "ok"]);
    expect(result.body).not.toHaveProperty("id");
  });
});
