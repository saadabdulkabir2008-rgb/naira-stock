// `npm run create:ceo`: the one command that appoints the first CEO.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createCeo, CreateCeoError, passwordProblem } from "../../scripts/create-ceo.mjs";

const INPUT = { url: "https://project.supabase.co", serviceKey: "service-role-key-0123456789abcdef", email: "Founder@Example.org", password: "A long and private passphrase 7", fullName: "Naira Founder" };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let calls;
const standIn = async (input, init = {}) => {
  const url = String(input);
  calls.push({ url, auth: new Headers(init.headers).get("authorization"), body: init.body ? JSON.parse(String(init.body)) : null });
  if (url.endsWith("/auth/v1/admin/users")) return reply(201, { id: "11111111-1111-4111-8111-111111111111", email: INPUT.email });
  if (url.endsWith("/rest/v1/rpc/bootstrap_first_ceo")) return reply(200, null);
  throw new Error(`Unexpected request to ${url}`);
};

beforeEach(() => {
  calls = [];
});

describe("create:ceo", () => {
  it("creates the account, then appoints it, using only the service key", async () => {
    const account = await createCeo({ ...INPUT, fetchImpl: standIn });
    expect(account).toEqual({ id: "11111111-1111-4111-8111-111111111111", email: "founder@example.org", role: "ceo" });
    expect(calls.map((call) => call.url.split("/").slice(-2).join("/"))).toEqual(["admin/users", "rpc/bootstrap_first_ceo"]);
    // Both calls are made with the service key, over the encrypted project address.
    expect(calls.every((call) => call.auth === `Bearer ${INPUT.serviceKey}`)).toBe(true);
    expect(calls.every((call) => call.url.startsWith("https://project.supabase.co/"))).toBe(true);
    expect(calls[1].body).toEqual({ p_user_id: "11111111-1111-4111-8111-111111111111" });
    // The account is created as an ordinary user. The role is granted only by the database function.
    expect(calls[0].body.user_metadata).toEqual({ full_name: "Naira Founder" });
    expect(calls[0].body).not.toHaveProperty("role");
    expect(calls[0].body).not.toHaveProperty("app_metadata");
  });

  it("refuses a weak password before contacting anything", async () => {
    for (const password of ["short", "all lower case words", "ALL UPPER CASE WORDS", "No Numbers Here At All", "nairastock2026", "Password12345678"]) {
      const attempt = createCeo({ ...INPUT, password, fetchImpl: standIn });
      await expect(attempt, password).rejects.toBeInstanceOf(CreateCeoError);
      await attempt.catch((error) => expect(error.code, password).toBe("weak_password"));
    }
    expect(calls).toHaveLength(0);
    expect(passwordProblem("A long and private passphrase 7")).toBeNull();
    expect(passwordProblem("Correct-Horse-Battery-9")).toBeNull();
  });

  it("never sends a password over an unencrypted connection", async () => {
    await expect(createCeo({ ...INPUT, url: "http://project.supabase.co", fetchImpl: standIn })).rejects.toMatchObject({ code: "insecure_url" });
    await expect(createCeo({ ...INPUT, url: "not an address", fetchImpl: standIn })).rejects.toMatchObject({ code: "invalid_url" });
    expect(calls).toHaveLength(0);
  });

  it("refuses incomplete or malformed input without touching the project", async () => {
    await expect(createCeo({ ...INPUT, serviceKey: "", fetchImpl: standIn })).rejects.toMatchObject({ code: "missing_key" });
    await expect(createCeo({ ...INPUT, email: "nope", fetchImpl: standIn })).rejects.toMatchObject({ code: "invalid_email" });
    await expect(createCeo({ ...INPUT, fullName: " ", fetchImpl: standIn })).rejects.toMatchObject({ code: "invalid_name" });
    expect(calls).toHaveLength(0);
  });

  it("explains plainly when the email is taken or a CEO already exists", async () => {
    await expect(createCeo({ ...INPUT, fetchImpl: async () => reply(422, { error_code: "email_exists", msg: "Already registered" }) }))
      .rejects.toMatchObject({ code: "user_exists" });

    const taken = await createCeo({ ...INPUT, fetchImpl: async (input, init) => (String(input).endsWith("/admin/users") ? standIn(input, init) : reply(400, { code: "P0004", message: "An active CEO already exists" })) }).catch((error) => error);
    expect(taken).toBeInstanceOf(CreateCeoError);
    expect(taken.code).toBe("ceo_exists");
    // It says what state things were left in, rather than leaving a mystery account behind.
    expect(taken.message).toContain("already has an active CEO");
    expect(taken.message).toContain("ordinary student account");
    expect(taken.userId).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("never lets the password or the service key appear in an error", async () => {
    const failure = await createCeo({ ...INPUT, fetchImpl: async () => reply(500, { message: "boom" }) }).catch((error) => error);
    expect(failure).toBeInstanceOf(CreateCeoError);
    const shown = JSON.stringify(failure) + failure.message + JSON.stringify(failure.userId ? { id: failure.userId } : {});
    expect(shown).not.toContain(INPUT.password);
    expect(shown).not.toContain(INPUT.serviceKey);
    expect(shown).not.toContain("service-role-key");
  });
});
