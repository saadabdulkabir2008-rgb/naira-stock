import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, createPeople, seedIds, SERVICE } from "../helpers/api";

let api: TestApi;
let people: Awaited<ReturnType<typeof createPeople>>;
let ids: Awaited<ReturnType<typeof seedIds>>;

beforeAll(async () => {
  api = await TestApi.create();
  people = await createPeople(api);
  ids = await seedIds(api);
});

afterAll(async () => {
  await api.close();
});

const denied = (result: { error: { code: string; status: number } | null }, status: number) => {
  expect(result.error, `expected a refusal but got data: ${JSON.stringify(result.error ? "" : result)}`).not.toBeNull();
  expect(result.error!.status).toBe(status);
};

describe("identity and roles", () => {
  it("always creates a student on sign-up, whatever the metadata claims", async () => {
    const user = await api.auth.createUser({
      email: "sneaky@local.test",
      password: "LocalPass123!",
      user_metadata: { full_name: "Sneaky", role: "ceo", app_role: "ceo" },
    });
    const profile = (await api.asService("GET", "profiles", { eq: { id: user.id } })).data[0];
    expect(profile.role).toBe("student");
    expect(profile.full_name).toBe("Sneaky");
  });

  it("never reveals other students' private profile rows to a student", async () => {
    const mine = await people.student.get("profiles", { select: "id,full_name,role", eq: { id: people.student.id } });
    expect(mine.data).toHaveLength(1);
    const theirs = await people.student.get("profiles", { select: "id", eq: { id: people.otherStudent.id } });
    expect(theirs.data).toEqual([]);
    const all = await people.student.get("profiles", { select: "id" });
    expect(all.data.map((row: any) => row.id)).not.toContain(people.otherStudent.id);
  });

  it("lets a user edit only their own safe profile fields", async () => {
    const ok = await people.student.update("profiles", { phone: "08012345678", full_name: "Ada Standard" }, { eq: { id: people.student.id } });
    expect(ok.error).toBeNull();
    expect(ok.data[0].phone).toBe("08012345678");
    // Someone else's row is silently out of reach: no error, nothing changed.
    const theirs = await people.student.update("profiles", { phone: "x" }, { eq: { id: people.otherStudent.id } });
    expect(theirs.data).toEqual([]);
    expect((await api.asService("GET", "profiles", { select: "phone", eq: { id: people.otherStudent.id } })).data[0].phone).toBeNull();
    expect((await people.student.get("profiles", { select: "phone", eq: { id: people.otherStudent.id } })).data).toEqual([]);
  });

  it("refuses every client-side attempt to grant a role", async () => {
    denied(await people.student.update("profiles", { role: "ceo" }, { eq: { id: people.student.id } }), 403);
    denied(await people.student.update("profiles", { is_active: true, role: "admin" }, { eq: { id: people.student.id } }), 403);
    denied(await people.student.insert("profiles", { id: people.student.id, full_name: "x", email: "x@x.test", role: "ceo" }), 403);
    denied(await people.student.delete("profiles", { eq: { id: people.instructor.id } }), 403);
    denied(await people.student.rpc("admin_set_role", { p_user_id: people.student.id, p_role: "ceo" }), 403);
    denied(await people.student.rpc("claim_invited_staff", { p_user_id: people.student.id, p_role: "admin" }), 403);
    denied(await people.student.rpc("bootstrap_first_ceo", { p_user_id: people.student.id }), 403);
    const role = (await api.asService("GET", "profiles", { select: "role", eq: { id: people.student.id } })).data[0].role;
    expect(role).toBe("student");
  });

  it("does not let instructors, finance or support grant themselves privileges", async () => {
    for (const actor of [people.instructor, people.finance, people.support]) {
      denied(await actor.rpc("admin_set_role", { p_user_id: actor.id, p_role: "ceo" }), 403);
      denied(await actor.rpc("claim_invited_staff", { p_user_id: actor.id, p_role: "admin" }), 403);
      denied(await actor.rpc("admin_set_active", { p_user_id: people.ceo.id, p_active: false }), 403);
      denied(await actor.update("profiles", { role: "ceo" }, { eq: { id: actor.id } }), 403);
    }
    const roles = (await api.asService("GET", "profiles", { select: "id,role", in: { id: [people.instructor.id, people.finance.id, people.support.id] } })).data;
    expect(roles.map((row: any) => row.role).sort()).toEqual(["finance", "instructor", "support"]);
  });

  it("lets only the CEO change roles, never their own", async () => {
    denied(await people.admin.rpc("admin_set_role", { p_user_id: people.support.id, p_role: "instructor" }), 403);
    denied(await people.ceo.rpc("admin_set_role", { p_user_id: people.ceo.id, p_role: "student" }), 400);
    const promoted = await people.ceo.rpc("admin_set_role", { p_user_id: people.support.id, p_role: "instructor" });
    expect(promoted.error).toBeNull();
    expect(promoted.data.role).toBe("instructor");
    const audit = await people.ceo.get("audit_logs", { select: "action,actor_id,details", eq: { action: "profile.role_changed" }, order: [["id", "desc"]], limit: 1 });
    expect(audit.data[0]).toMatchObject({ actor_id: people.ceo.id, details: { from: "support", to: "instructor" } });
    await people.ceo.rpc("admin_set_role", { p_user_id: people.support.id, p_role: "support" });
  });

  it("keeps the audit trail readable by the CEO only, and append-only", async () => {
    expect((await people.ceo.get("audit_logs", { select: "id", limit: 1 })).error).toBeNull();
    // Staff hold no grant path to the log: every row is hidden from them.
    for (const actor of [people.admin, people.finance, people.instructor, people.student]) {
      const attempt = await actor.get("audit_logs", { select: "id" });
      expect(attempt.data ?? []).toEqual([]);
    }
    expect((await api.asAnon("GET", "audit_logs", { select: "id" })).error!.status).toBe(403);
    const before = (await api.asService("GET", "audit_logs", { select: "id,action", count: "exact" })).data;
    denied(await people.ceo.delete("audit_logs", {}), 403);
    denied(await people.ceo.update("audit_logs", { action: "tampered" }, {}), 403);
    expect((await api.asService("GET", "audit_logs", { select: "id,action", count: "exact" })).data).toEqual(before);
    expect(before.length).toBeGreaterThan(3);
  });

  it("protects the last CEO and blocks self-deactivation", async () => {
    denied(await people.ceo.rpc("admin_set_active", { p_user_id: people.ceo.id, p_active: false }), 400);
    denied(await people.admin.rpc("admin_set_active", { p_user_id: people.ceo.id, p_active: false }), 403);
    await expect(api.sql("update public.profiles set role = 'student' where id = $1", [people.ceo.id])).rejects.toThrow(/active CEO/);
    const second = await api.person("ceo", "ceo2@local.test");
    const deactivated = await people.ceo.rpc("admin_set_active", { p_user_id: second.id, p_active: false });
    expect(deactivated.data.is_active).toBe(false);
  });

  it("cuts off a deactivated account completely", async () => {
    const suspended = await api.signup("suspended@local.test");
    expect((await suspended.get("profiles", { select: "id" })).error).toBeNull();
    await people.ceo.rpc("admin_set_active", { p_user_id: suspended.id, p_active: false });
    const after = await suspended.get("profiles", { select: "id" });
    expect(after.data).toEqual([]);
    const refused = await suspended.rpc("submit_payment", { p_application_id: people.student.id, p_reference: "abcdefgh", p_payer_name: "x y" });
    expect(refused.error).not.toBeNull();
    expect((await api.asService("GET", "payments", { select: "id" })).data).toEqual([]);
  });

  it("only the service key can run the CEO bootstrap, and it refuses a second CEO", async () => {
    const fresh = await TestApi.create(); // an empty academy, as on first deployment
    const first = await fresh.signup("first.ceo@local.test");
    const bootstrapped = await fresh.rpc(SERVICE, "bootstrap_first_ceo", { p_user_id: first.id });
    expect(bootstrapped.error).toBeNull();
    expect((await fresh.asService("GET", "profiles", { select: "role", eq: { id: first.id } })).data[0].role).toBe("ceo");
    // A normal user holding only their own token cannot run it, even for themselves.
    const second = await fresh.signup("second.ceo@local.test");
    expect((await second.rpc("bootstrap_first_ceo", { p_user_id: second.id })).error!.status).toBe(403);

    const refused = await fresh.rpc(SERVICE, "bootstrap_first_ceo", { p_user_id: second.id });
    expect(refused.error!.status).toBe(400);
    expect((await fresh.asService("GET", "profiles", { select: "role", eq: { id: second.id } })).data[0].role).toBe("student");
    // A second CEO needs the explicit flag, so duplicates never happen by accident.
    const allowed = await fresh.rpc(SERVICE, "bootstrap_first_ceo", { p_user_id: second.id, p_allow_additional: true });
    expect(allowed.error).toBeNull();
    await fresh.close();
  });

  it("keeps notifications private to their recipient", async () => {
    await api.sql("insert into public.notifications (user_id, title, body) values ($1, 'Private finance note', 'secret')", [people.finance.id]);
    await api.sql("insert into public.notifications (user_id, title, body) values ($1, 'For Ada only', 'hello')", [people.student.id]);
    const others = await people.student.get("notifications", { select: "id" });
    const idsVisible = others.data.map((row: any) => row.id);
    const financeInbox = (await api.asService("GET", "notifications", { select: "user_id,id" })).data;
    expect(idsVisible).toHaveLength(1);
    for (const row of financeInbox) {
      if (row.user_id !== people.student.id) expect(idsVisible).not.toContain(row.id);
    }
    const otherInbox = await people.otherStudent.get("notifications", { select: "id" });
    expect(otherInbox.data).toEqual([]);
    denied(await people.student.insert("notifications", { user_id: people.otherStudent.id, title: "fake", body: "x" }), 403);
  });
});

