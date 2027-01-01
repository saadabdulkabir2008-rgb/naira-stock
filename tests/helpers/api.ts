// Test harness: a fresh PGlite database with the real migrations, plus clients
// that build requests exactly as supabase-js does and return the same
// { data, error, count } shape, so tests read like application code.
import { expect } from "vitest";
import { createDatabase } from "../../tools/local-stack/db.mjs";
import { loadSchema, executeRest } from "../../tools/local-stack/postgrest.mjs";
import { createAuth } from "../../tools/local-stack/auth.mjs";

export const PASSWORD = "LocalPass123!";
export const SERVICE = { role: "service_role" as const };
export const ANON = { role: "anon" as const };

export type AuthContext = { role: "anon" | "service_role"; sub?: undefined } | { role: "authenticated"; sub: string };
export type RestError = { status: number; code: string; message: string; details?: string | null };
export type RestResult<T = any> = { data: T | null; error: RestError | null; count: number | null; status: number };

export type Query = {
  select?: string;
  eq?: Record<string, unknown>;
  neq?: Record<string, unknown>;
  gt?: Record<string, unknown>;
  gte?: Record<string, unknown>;
  lt?: Record<string, unknown>;
  lte?: Record<string, unknown>;
  is?: Record<string, string>;
  in?: Record<string, unknown[]>;
  order?: Array<[string, "asc" | "desc"]>;
  limit?: number;
  offset?: number;
  single?: boolean;
  count?: "exact";
};

const serialise = (value: unknown) => {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
};

export function buildQuery(query: Query = {}) {
  const params = new URLSearchParams();
  if (query.select) params.set("select", query.select);
  for (const [operator, mapping] of [["eq", query.eq], ["neq", query.neq], ["gt", query.gt], ["gte", query.gte], ["lt", query.lt], ["lte", query.lte]] as const) {
    for (const [column, value] of Object.entries(mapping ?? {})) params.set(column, `${operator}.${serialise(value)}`);
  }
  for (const [column, value] of Object.entries(query.is ?? {})) params.set(column, `is.${value}`);
  for (const [column, values] of Object.entries(query.in ?? {})) {
    params.set(column, `in.(${values.map((value) => `"${serialise(value).replace(/"/g, '\\"')}"`).join(",")})`);
  }
  if (query.order?.length) params.set("order", query.order.map(([column, direction]) => `${column}.${direction}`).join(","));
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.offset !== undefined) params.set("offset", String(query.offset));
  const headers: Record<string, string> = { accept: "", prefer: "" };
  if (query.single) headers.accept = "application/vnd.pgrst.object+json";
  if (query.count) headers.prefer = `count=${query.count}`;
  return { params, headers };
}

export class TestClient {
  constructor(
    readonly api: TestApi,
    readonly id: string,
    readonly token: string,
  ) {}

  private async call(method: string, table: string, query: Query, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<RestResult> {
    const { params, headers } = buildQuery(query);
    try {
      const result = await executeRest(this.api.db, this.api.schema, {
        auth: { role: "authenticated", sub: this.id },
        method, table, params,
        headers: { ...headers, ...extraHeaders },
        body,
      });
      return { data: result.body, error: null, count: result.total ?? null, status: result.status };
    } catch (error: any) {
      return { data: null, error: { status: error.status, code: error.code, message: error.message, details: error.details }, count: null, status: error.status };
    }
  }

  get<T = any>(table: string, query: Query = {}) {
    return this.call("GET", table, query) as Promise<RestResult<T>>;
  }
  getOne<T = any>(table: string, query: Query = {}) {
    return this.get<T>(table, { ...query, single: true });
  }
  insert<T = any>(table: string, body: unknown, query: Query = {}) {
    return this.call("POST", table, query, body, { prefer: `return=representation${query.count ? `,count=${query.count}` : ""}` }) as Promise<RestResult<T>>;
  }
  update<T = any>(table: string, body: unknown, query: Query = {}) {
    return this.call("PATCH", table, query, body, { prefer: "return=representation" }) as Promise<RestResult<T>>;
  }
  delete<T = any>(table: string, query: Query = {}) {
    return this.call("DELETE", table, query, undefined, { prefer: "return=representation" }) as Promise<RestResult<T>>;
  }
  async rpc<T = any>(fn: string, args: Record<string, unknown>): Promise<RestResult<T>> {
    return this.api.rpc<T>({ role: "authenticated", sub: this.id }, fn, args);
  }
}

export class TestApi {
  private constructor(
    readonly db: any,
    readonly schema: any,
    readonly auth: any,
  ) {}

  static async create(): Promise<TestApi> {
    const db = await createDatabase();
    const schema = await loadSchema(db);
    const auth = await createAuth(db, { iterations: 1_000 });
    return new TestApi(db, schema, auth);
  }

  async close() {
    await this.db.close();
  }

  // Runs raw SQL as the owner (what a migration or the service key could do).
  sql(text: string, params: unknown[] = []) {
    return this.db.query(text, params);
  }

  async rpc<T = any>(ctx: AuthContext, fn: string, args: Record<string, unknown>): Promise<RestResult<T>> {
    try {
      const result = await executeRest(this.db, this.schema, { auth: ctx, method: "POST", fn, params: new URLSearchParams(), headers: {}, body: args });
      return { data: result.body, error: null, count: null, status: result.status };
    } catch (error: any) {
      return { data: null, error: { status: error.status, code: error.code, message: error.message, details: error.details }, count: null, status: error.status };
    }
  }

  async asAnon<T = any>(method: string, table: string, query: Query = {}, body?: unknown): Promise<RestResult<T>> {
    const { params, headers } = buildQuery(query);
    try {
      const result = await executeRest(this.db, this.schema, { auth: { role: "anon" }, method, table, params, headers, body });
      return { data: result.body, error: null, count: result.total ?? null, status: result.status };
    } catch (error: any) {
      return { data: null, error: { status: error.status, code: error.code, message: error.message, details: error.details }, count: null, status: error.status };
    }
  }

  async asService<T = any>(method: string, table: string, query: Query = {}, body?: unknown): Promise<RestResult<T>> {
    const { params, headers } = buildQuery(query);
    try {
      const result = await executeRest(this.db, this.schema, { auth: { role: "service_role" }, method, table, params, headers: { ...headers, prefer: "return=representation" }, body });
      return { data: result.body, error: null, count: result.total ?? null, status: result.status };
    } catch (error: any) {
      return { data: null, error: { status: error.status, code: error.code, message: error.message, details: error.details }, count: null, status: error.status };
    }
  }

  /** Creates a real auth user (the signup trigger creates their student profile) and signs in. */
  async signup(email: string, fullName = "Test Person", password = PASSWORD): Promise<TestClient> {
    const user = await this.auth.createUser({ email, password, user_metadata: { full_name: fullName } });
    const session = await this.auth.signIn(email, password);
    return new TestClient(this, user.id, session.access_token);
  }

  /** Sets a role directly, as a trusted operator would. Tests that care about the role-change rules use the RPCs instead. */
  async setRole(client: TestClient, role: string) {
    await this.sql("update public.profiles set role = $2 where id = $1", [client.id, role]);
    return client;
  }

  async person(role: string, email: string): Promise<TestClient> {
    return this.setRole(await this.signup(email, roleName(role)), role);
  }
}

function roleName(role: string) {
  return `Local ${role[0].toUpperCase()}${role.slice(1)}`;
}

/** Standard and Premium accounts used across the suites. */
export async function createPeople(api: TestApi) {
  return {
    ceo: await api.person("ceo", "ceo@local.test"),
    admin: await api.person("admin", "admin@local.test"),
    finance: await api.person("finance", "finance@local.test"),
    instructor: await api.person("instructor", "tutor@local.test"),
    otherInstructor: await api.person("instructor", "tutor2@local.test"),
    support: await api.person("support", "support@local.test"),
    student: await api.signup("student@local.test", "Ada Standard"),
    otherStudent: await api.signup("other@local.test", "Bayo Standard"),
    premium: await api.signup("premium@local.test", "Chi Premium"),
    outsider: await api.signup("outsider@local.test", "Emeka Outsider"),
  };
}

export const ids = {
  programme: "md5('nsa:programme:bootcamp')",
  cohort: "md5('nsa:cohort:2')",
  standard: "md5('nsa:package:standard')",
  premium: "md5('nsa:package:premium')",
};

export async function seedIds(api: TestApi) {
  const row = (await api.sql(`
    select (select id from public.programmes where code = 'bootcamp') as programme,
           (select id from public.cohorts where name = 'Cohort 2') as cohort,
           (select id from public.packages where code = 'standard') as standard,
           (select id from public.packages where code = 'premium') as premium,
           (select id from public.lessons order by created_at limit 1) as lesson`)).rows[0];
  return row;
}

/**
 * The setup a real academy would do through the CEO portal before students can
 * learn: cohort dates, the curriculum published, an instructor assigned.
 */
export async function publishCurriculum(api: TestApi, cohortId: string, instructorId?: string) {
  await api.sql(`update public.courses set is_published = true where programme_id = (select id from public.programmes where code = 'bootcamp')`);
  await api.sql(`update public.modules set is_published = true where course_id in (select id from public.courses where programme_id = (select id from public.programmes where code = 'bootcamp'))`);
  await api.sql(`update public.lessons set is_published = true where module_id in (select id from public.modules where course_id in (select id from public.courses where programme_id = (select id from public.programmes where code = 'bootcamp')))`);
  await api.sql(`update public.cohorts set start_date = current_date - interval '7 days', end_date = current_date + interval '77 days' where id = $1`, [cohortId]);
  if (instructorId) await api.sql("insert into public.cohort_instructors (cohort_id, instructor_id) values ($1, $2) on conflict do nothing", [cohortId, instructorId]);
}

/** Enrols a student on an active enrolment directly (the payment suite tests the real route). */
export async function enrol(api: TestApi, studentId: string, cohortId: string, packageId: string, status = "active") {
  await api.sql(
    `insert into public.enrolments (student_id, cohort_id, package_id, status, activated_at)
     values ($1, $2, $3, $4, case when $4 = 'active' then now() end)`,
    [studentId, cohortId, packageId, status],
  );
}

/** The call was refused with one of the listed HTTP statuses. */
export function refused(result: RestResult, ...statuses: number[]) {
  expect(result.error, `expected a refusal, got data: ${JSON.stringify(result.data)}`).not.toBeNull();
  expect(statuses, result.error!.message).toContain(result.error!.status);
}

/** A role that holds a table grant but is hidden by row security writes nothing: no error, zero rows. */
export async function untouched(result: RestResult, verify: () => Promise<void>) {
  expect(result.error, result.error?.message ?? "").toBeNull();
  expect(result.data ?? []).toEqual([]);
  await verify();
}
