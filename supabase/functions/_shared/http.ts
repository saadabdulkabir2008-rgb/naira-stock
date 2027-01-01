// Shared helpers for NairaStock Academy server functions.
// Written with web-standard APIs only, so each function runs unchanged on
// Supabase Edge Functions (Deno) and under Node in the automated tests.

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });

/** A message the public can see: never a stack trace, a key or an internal address. */
export const PUBLIC_ERROR = "Something went wrong on our side. Please try again.";

export function toResponse(error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.code, message: error.message }, error.status);
  console.error(error);
  return json({ error: "server_error", message: PUBLIC_ERROR }, 500);
}

/**
 * Wraps a handler with CORS handling and a single, safe error path.
 * `WEBSITE_ORIGIN` lists the exact origins allowed to call the functions (comma
 * separated). Any other origin is refused, so the functions cannot be driven from
 * a page the academy did not publish.
 */
export function withCors(handler: (request: Request, env: Record<string, string>) => Promise<Response>) {
  return async (request: Request, env: Record<string, string>): Promise<Response> => {
    const origin = request.headers.get("origin") || "";
    const allowed = (env.WEBSITE_ORIGIN || "").split(",").map((item) => item.trim()).filter(Boolean);
    const cors: Record<string, string> = {
      // "null" is never a real origin, so an unlisted page cannot read any response.
      "access-control-allow-origin": allowed.includes(origin) ? origin : "null",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-max-age": "86400",
      vary: "origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let response: Response;
    try {
      response = await handler(request, env);
    } catch (error) {
      response = toResponse(error);
    }
    for (const [name, value] of Object.entries(cors)) response.headers.set(name, value);
    return response;
  };
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new HttpError(400, "invalid_body", "Send a JSON object.");
    }
    return value as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "invalid_body", "The request body is not valid JSON.");
  }
}

export const text = (value: unknown, field: string, { min = 1, max = 500, optional = false } = {}): string | null => {
  if (value === undefined || value === null || value === "") {
    if (optional) return null;
    throw new HttpError(400, "invalid_request", `${field} is required.`);
  }
  if (typeof value !== "string") throw new HttpError(400, "invalid_request", `${field} must be text.`);
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(400, "invalid_request", `${field} must be between ${min} and ${max} characters.`);
  }
  return trimmed;
};

export const uuid = (value: unknown, field: string): string => {
  const value_ = text(value, field, { max: 36 });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value_!)) {
    throw new HttpError(400, "invalid_request", `${field} is not a valid identifier.`);
  }
  return value_!;
};

export const boolean = (value: unknown, field: string): boolean | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "boolean") throw new HttpError(400, "invalid_request", `${field} must be true or false.`);
  return value;
};

export const integer = (value: unknown, field: string, { min = 0, max = Number.MAX_SAFE_INTEGER, optional = false } = {}): number | null => {
  if (value === undefined || value === null) {
    if (optional) return null;
    throw new HttpError(400, "invalid_request", `${field} is required.`);
  }
  const number = typeof value === "string" ? Number(value) : value;
  if (typeof number !== "number" || !Number.isInteger(number) || number < min || number > max) {
    throw new HttpError(400, "invalid_request", `${field} must be a whole number between ${min} and ${max}.`);
  }
  return number;
};
