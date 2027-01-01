import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, createPeople, publishCurriculum, seedIds, refused, untouched } from "../helpers/api";

let api: TestApi;
let people: Awaited<ReturnType<typeof createPeople>>;
let ids: Awaited<ReturnType<typeof seedIds>>;

const SERVICE = { role: "service_role" as const };
const apply = (client: any, packageId: string) =>
  client.insert("applications", { student_id: client.id, cohort_id: ids.cohort, package_id: packageId });
const pay = (client: any, applicationId: string, reference: string) =>
  client.rpc("submit_payment", { p_application_id: applicationId, p_reference: reference, p_payer_name: "Payer Name" });
const lessonsVisible = (client: any) => client.get("lessons", { select: "id" });

beforeAll(async () => {
  api = await TestApi.create();
  people = await createPeople(api);
  ids = await seedIds(api);
  await publishCurriculum(api, ids.cohort, people.instructor.id);
});

afterAll(async () => {
  await api.close();
});

describe("application, payment and enrolment", () => {
  it("reaches an active enrolment only through a verified payment", async () => {
    const student = people.outsider;
    const application = await apply(student, ids.standard);
    expect(application.error).toBeNull();
    expect(application.data[0].status).toBe("submitted");
    refused(await people.student.insert("applications", { student_id: people.otherStudent.id, cohort_id: ids.cohort, package_id: ids.standard }), 403);
    expect((await student.get("enrolments")).data).toEqual([]);
    expect((await lessonsVisible(student)).data).toEqual([]);

    const payment = await pay(student, application.data[0].id, "GTB-2401-ABCD");
    expect(payment.error).toBeNull();
    // The amount is computed by the server from the catalogue; the client sent no amount.
    expect(payment.data).toMatchObject({ amount: 10000, currency: "NGN", status: "pending_verification", promotion_id: null });

    // Nothing a student does on their own moves the payment or the enrolment forward.
    refused(await student.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify" }), 403);
    refused(await student.rpc("decide_application", { p_application_id: application.data[0].id, p_decision: "admitted" }), 403);
    refused(await student.rpc("set_enrolment_status", { p_enrolment_id: application.data[0].id, p_status: "active" }), 403);
    refused(await student.insert("payments", {
      student_id: student.id, application_id: application.data[0].id, cohort_id: ids.cohort,
      package_id: ids.standard, amount: 1, reference: "FAKE-1", status: "verified",
    }), 403);
    refused(await student.update("payments", { status: "verified", amount: 1 }, { eq: { id: payment.data.id } }), 403);
    refused(await student.insert("enrolments", { student_id: student.id, cohort_id: ids.cohort, package_id: ids.standard, status: "active" }), 403);
    expect((await api.asService("GET", "enrolments", { select: "id" })).data).toEqual([]);
    expect((await student.get("enrolments")).data).toEqual([]);
    expect((await lessonsVisible(student)).data).toEqual([]);

    // Payment records are a finance matter: administrators, instructors and other students see none.
    expect((await people.finance.get("payments", { select: "id" })).data).toHaveLength(1);
    for (const actor of [people.admin, people.instructor, people.student, people.support]) {
      expect((await actor.get("payments", { select: "id" })).data).toEqual([]);
    }

    // Finance must confirm the exact billed amount, and only finance can.
    refused(await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify", p_amount_received: 9999 }), 400);
    refused(await people.admin.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify" }), 403);
    refused(await people.instructor.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify" }), 403);
    const verified = await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify", p_note: "Matched the bank statement" });
    expect(verified.error).toBeNull();
    expect(verified.data).toMatchObject({ status: "verified", amount_received: 10000, verification_note: "Matched the bank statement" });

    expect((await student.get("enrolments", { select: "status,activated_at" })).data[0].status).toBe("active");
    expect((await student.get("applications", { select: "status" })).data[0].status).toBe("admitted");
    expect((await lessonsVisible(student)).data).toHaveLength(69);
    expect((await student.get("notifications", { select: "title" })).data.map((row: any) => row.title)).toContain("Payment verified — you are enrolled");
    refused(await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify" }), 400);
  });

  it("requires an admission decision first when auto-admission is switched off", async () => {
    expect((await people.admin.update("academy_settings", { allow_auto_admit_on_payment: false }, { eq: { id: true } })).error).toBeNull();
    const student = people.premium;
    const application = await apply(student, ids.premium);
    const payment = await pay(student, application.data[0].id, "GTB-7777-PLAN");
    expect(payment.data).toMatchObject({ amount: 20000 });

    refused(await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify" }), 400);
    expect((await student.get("enrolments")).data).toEqual([]);

    expect((await people.admin.rpc("decide_application", { p_application_id: application.data[0].id, p_decision: "admitted" })).error).toBeNull();
    expect((await student.get("enrolments", { select: "status" })).data[0].status).toBe("pending_payment");
    expect((await lessonsVisible(student)).data).toEqual([]);
    expect((await student.rpc("has_package_feature", { p_feature: "mentorship" })).data).toBe(false);

    expect((await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify" })).error).toBeNull();
    expect((await student.get("enrolments", { select: "status" })).data[0].status).toBe("active");
    expect((await student.rpc("has_package_feature", { p_feature: "mentorship" })).data).toBe(true);
    expect((await api.rpc(SERVICE, "finance_summary", { p_from: "2000-01-01T00:00:00Z", p_to: "2100-01-01T00:00:00Z" })).data.verified_total).toBe(30000);
    expect((await people.admin.update("academy_settings", { allow_auto_admit_on_payment: true }, { eq: { id: true } })).error).toBeNull();
  });

  it("refuses to verify a payment for a rejected application, and suspends access on refund", async () => {
    const student = await api.signup("late@local.test", "Late Applicant");
    const application = await apply(student, ids.standard);
    const payment = await pay(student, application.data[0].id, "GTB-0000-LATE");
    expect((await people.admin.rpc("decide_application", { p_application_id: application.data[0].id, p_decision: "rejected", p_note: "Cohort full at review" })).error).toBeNull();
    refused(await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "verify" }), 400);
    refused(await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "reject" }), 400); // a reason is required
    expect((await people.finance.rpc("verify_payment", { p_payment_id: payment.data.id, p_action: "reject", p_note: "Reference not found on statement" })).error).toBeNull();
    expect((await student.get("payments", { select: "status" })).data[0].status).toBe("rejected");
    expect((await student.get("notifications", { select: "title" })).data.map((row: any) => row.title)).toContain("Payment could not be verified");
    // A rejected application is closed to further payments and to withdrawal.
    refused(await pay(student, application.data[0].id, "GTB-0000-LATE"), 400);
    refused(await student.rpc("withdraw_application", { p_application_id: application.data[0].id }), 400);

    const refunded = await people.finance.rpc("verify_payment", {
      p_payment_id: (await api.asService("GET", "payments", { select: "id", eq: { reference: "GTB-2401-ABCD" } })).data[0].id,
      p_action: "refund", p_note: "Student withdrew from the programme",
    });
    expect(refunded.error).toBeNull();
    expect(refunded.data.status).toBe("refunded");
    expect((await people.outsider.get("enrolments", { select: "status" })).data[0].status).toBe("suspended");
    expect((await lessonsVisible(people.outsider)).data).toEqual([]);
  });

  it("enforces cohort capacity, the registration deadline and one live application each", async () => {
    const programme = (await api.asService("GET", "programmes", { select: "id", eq: { code: "bootcamp" } })).data[0].id;
    const cohort = (await people.admin.insert("cohorts", { programme_id: programme, name: "Cohort 3", capacity: 1, is_published: true })).data[0].id;

    const first = await api.signup("first@local.test");
    const second = await api.signup("second@local.test");
    const firstApplication = await first.insert("applications", { student_id: first.id, cohort_id: cohort, package_id: ids.standard });
    expect(firstApplication.error).toBeNull();
    // An admitted-but-unpaid student holds the seat.
    expect((await people.admin.rpc("decide_application", { p_application_id: firstApplication.data[0].id, p_decision: "admitted" })).error).toBeNull();
    refused(await second.insert("applications", { student_id: second.id, cohort_id: cohort, package_id: ids.standard }), 400);
    // The same student cannot hold two live applications for one cohort.
    expect((await first.insert("applications", { student_id: first.id, cohort_id: ids.cohort, package_id: ids.standard })).error).toBeNull();
    refused(await first.insert("applications", { student_id: first.id, cohort_id: ids.cohort, package_id: ids.premium }), 409);

    // The deadline blocks new applications…
    expect((await people.admin.update("cohorts", { registration_deadline: "2020-01-01T00:00:00Z" }, { eq: { id: cohort } })).error).toBeNull();
    refused(await second.insert("applications", { student_id: second.id, cohort_id: cohort, package_id: ids.standard }), 400);
    // …and so does an unpublished cohort. Students cannot publish one themselves.
    expect((await people.admin.update("cohorts", { registration_deadline: null, is_published: false }, { eq: { id: cohort } })).error).toBeNull();
    refused(await second.insert("applications", { student_id: second.id, cohort_id: cohort, package_id: ids.standard }), 400);
    await untouched(await second.update("cohorts", { is_published: true, capacity: null }, { eq: { id: cohort } }), async () =>
      expect((await api.asService("GET", "cohorts", { select: "is_published,capacity", eq: { id: cohort } })).data[0])
        .toMatchObject({ is_published: false, capacity: 1 }));
  });

  it("reports finance only from persisted records, and only to finance", async () => {
    const summary = await people.finance.rpc("finance_summary", { p_from: "2000-01-01T00:00:00Z", p_to: "2100-01-01T00:00:00Z" });
    expect(summary.error).toBeNull();
    const rows = (await api.asService("GET", "payments", { select: "status,amount,package_id" })).data;
    const sum = (list: any[]) => list.reduce((total, row) => total + row.amount, 0);
    expect(summary.data.verified_total).toBe(sum(rows.filter((row) => row.status === "verified")));
    expect(summary.data.refunded_total).toBe(sum(rows.filter((row) => row.status === "refunded")));
    expect(summary.data.by_package.reduce((total: number, row: any) => total + row.total, 0)).toBe(summary.data.verified_total);
    expect(summary.data.pending_count).toBe(rows.filter((row) => row.status === "pending_verification").length);
    for (const actor of [people.student, people.instructor, people.admin, people.outsider]) {
      refused(await actor.rpc("finance_summary", { p_from: "2000-01-01T00:00:00Z", p_to: "2100-01-01T00:00:00Z" }), 403);
    }
  });

  it("keeps enrolment management with management, and gives instructors their own cohorts only", async () => {
    const enrolment = (await api.asService("GET", "enrolments", { select: "id", eq: { student_id: people.premium.id } })).data[0].id;
    refused(await people.instructor.rpc("set_enrolment_status", { p_enrolment_id: enrolment, p_status: "completed" }), 403);
    refused(await people.premium.rpc("set_enrolment_status", { p_enrolment_id: enrolment, p_status: "completed" }), 403);
    expect((await people.admin.rpc("set_enrolment_status", { p_enrolment_id: enrolment, p_status: "completed", p_note: "Finished early" })).error).toBeNull();
    expect((await lessonsVisible(people.premium)).data).toHaveLength(69); // alumni keep lesson access
    expect((await people.instructor.get("enrolments", { select: "student_id" })).data.map((row: any) => row.student_id)).toContain(people.premium.id);
    expect((await people.otherInstructor.get("enrolments", { select: "student_id" })).data).toEqual([]);
  });
});
