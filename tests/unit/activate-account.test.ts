import { afterEach, describe, expect, it, vi } from "vitest";
import { handleRequest } from "../../supabase/functions/activate-account/index.ts";
import { withCors } from "../../supabase/functions/_shared/http.ts";

const BASE = "https://project.example";
const SERVICE_KEY = "service-role-test-key";
const ENV = {
  SUPABASE_URL: BASE,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  WEBSITE_ORIGIN: "https://nairastock-academy.pages.dev",
};
const INPUT = {
  initial: "temporary@example.test",
  temporary: "temporary-secret-long-enough-for-test",
  email: "new-owner@example.test",
  password: "A-secure-owner-password-123",
  name: "Academy Owner",
};

function mockFetch(createResponse: Response) {
  const calls: Array<{ url: string; authorization: string | null; body: Record<string, unknown> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (request: string | URL | Request, init?: RequestInit) => {
    const url = String(request);
    const headers = new Headers(init?.headers);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ url, authorization: headers.get("authorization"), body });
    if (url.endsWith("/rest/v1/rpc/pending_login")) return Response.json("owner");
    if (url.endsWith("/auth/v1/admin/users")) return createResponse;
    throw new Error(`Unexpected request: ${url}`);
  }));
  return calls;
}

async function invoke(input = INPUT) {
  const handler = withCors(handleRequest);
  const response = await handler(new Request(`${BASE}/functions/v1/activate-account`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  }), ENV);
  return { response, body: await response.json() as { error?: string; message: string } };
}

afterEach(() => vi.unstubAllGlobals());

describe("activate-account", () => {
  it("explains when the selected email is already registered", async () => {
    const calls = mockFetch(Response.json({ code: "email_exists", msg: "User already registered" }, { status: 422 }));
    const { response, body } = await invoke();
    expect(response.status).toBe(409);
    expect(body).toMatchObject({ error: "email_already_registered" });
    expect(body.message).toContain("use a different email");
    expect(calls[1].authorization).toBe(`Bearer ${SERVICE_KEY}`);
  });

  it("does not mistake other Auth validation failures for an email conflict", async () => {
    mockFetch(Response.json({ code: "weak_password", msg: "Password should be longer" }, { status: 422 }));
    const { response, body } = await invoke();
    expect(response.status).toBe(400);
    expect(body).toMatchObject({ error: "password_policy_rejected" });
  });

  it("points to the database setup when the Auth trigger rejects account creation", async () => {
    mockFetch(Response.json({ code: "unexpected_failure", msg: "Database error creating new user" }, { status: 500 }));
    const { response, body } = await invoke();
    expect(response.status).toBe(503);
    expect(body).toMatchObject({ error: "account_setup_database" });
    expect(body.message).toContain("Auth trigger");
  });

  it("creates an account with the one-time credential proof on success", async () => {
    const calls = mockFetch(Response.json({ id: "new-user-id" }, { status: 201 }));
    const { response, body } = await invoke();
    expect(response.status).toBe(201);
    expect(body.message).toBe("Account ready.");
    expect(calls[1].body).toMatchObject({
      email: INPUT.email,
      email_confirm: true,
      user_metadata: { full_name: INPUT.name },
    });
    expect(calls[1].body.password).toBe(INPUT.password);
    expect(calls[1].body.app_metadata).toMatchObject({ academy_digest: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  it("does not attempt creation when the temporary setup credential is invalid", async () => {
    const calls = mockFetch(Response.json({ id: "must-not-be-created" }, { status: 201 }));
    const { response, body } = await invoke({ ...INPUT, email: INPUT.initial });
    expect(response.status).toBe(403);
    expect(body.error).toBe("invalid_setup_credential");
    expect(calls).toHaveLength(1);
  });
});
