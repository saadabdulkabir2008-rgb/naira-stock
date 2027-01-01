import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, createPeople, publishCurriculum, enrol, seedIds } from "../helpers/api";

let api: TestApi;
let people: Awaited< ReturnType<typeof createPeople> >;
let ids: Awaited<ReturnType<typeof seedIds>>;

// A role that holds a table grant but is hidden by row security writes nothing:
// no error, zero rows. That is the guarantee, so assert it directly.
const untouched = async (result: { error: { message: string } | null; data: unknown }, verify: () => Promise<void>) => {
  expect(result.error, result.error?.message).toBeNull();
  expect(result.data ?? []).toEqual([]);
  await verify();
};

const refused = (result: { error: { status: number; message: string } | null }, ...statuses: number[]) => {
  expect(result.error, "expected a refusal").not.toBeNull();
  expect(statuses, result.error!.message).toContain(result.error!.status);
};

beforeAll(async () => {
  api = await TestApi.create();
  people = await createPeople(api);
  ids = await seedIds(api);
});

afterAll(async () => {
  await api.close();
});

describe("catalogue, pricing and publication", () => {
  it("advertises the flyer prices and only discounts while a campaign is published", async () => {
    const draft = (await api.asAnon("GET", "public_package_pricing", { order: [["order_index", "asc"]] })).data;
    expect(draft.map((row: any) => [row.code, row.original_price, row.price])).toEqual([["standard", 10000, 10000], ["premium", 20000, 20000]]);
    expect((await api.asAnon("GET", "public_active_promotion")).data).toEqual([]);

    // An administrator manages promotions but cannot confirm the partner on the CEO's behalf.
    const promotion = (await people.ceo.get("promotions", { select: "id,partner_name,partner_confirmed,status", single: true })).data;
    expect((await people.ceo.get("promotion_packages", { select: "package_id" })).data).toHaveLength(2);
    expect(promotion).toMatchObject({ partner_name: "PSA Investment", partner_confirmed: false, status: "draft" });
    refused(await people.admin.rpc("ceo_confirm_setting", { p_key: "promotion_partner", p_value: { promotion_id: promotion.id } }), 403);

    expect((await people.admin.update("promotions", { status: "published" }, { eq: { id: promotion.id } })).error).toBeNull();
    const live = (await api.asAnon("GET", "public_package_pricing", { order: [["order_index", "asc"]] })).data;
    expect(live.map((row: any) => [row.price, row.discount_percent])).toEqual([[5000, 50], [10000, 50]]);
    const banner = (await api.asAnon("GET", "public_active_promotion")).data[0];
    expect(banner.discount_percent).toBe(50);
    expect(banner.partner_name).toBeNull(); // unconfirmed partner mention stays hidden

    expect((await people.ceo.rpc("ceo_confirm_setting", { p_key: "promotion_partner", p_value: { promotion_id: promotion.id } })).error).toBeNull();
    expect((await api.asAnon("GET", "public_active_promotion")).data[0].partner_name).toBe("PSA Investment");

    // Outside the campaign window the original prices apply again.
    expect((await people.admin.update("promotions", { starts_at: "2019-01-01T00:00:00Z", ends_at: "2020-01-02T00:00:00Z" }, { eq: { id: promotion.id } })).error).toBeNull();
    expect((await api.asAnon("GET", "public_package_pricing", { order: [["order_index", "asc"]] })).data.map((row: any) => row.price)).toEqual([10000, 20000]);
    expect((await api.asAnon("GET", "public_active_promotion")).data).toEqual([]);
    await people.admin.update("promotions", { starts_at: "2020-01-01T00:00:00Z", ends_at: "2099-01-01T00:00:00Z" }, { eq: { id: promotion.id } });
  });

  it("keeps prices editable by management only", async () => {
    const priceIsIntact = async () => expect((await api.asAnon("GET", "public_package_pricing", { eq: { code: "standard" } })).data[0].original_price).toBe(10000);
    await untouched(await people.student.update("packages", { original_price: 1 }, { eq: { code: "standard" } }), priceIsIntact);
    await untouched(await people.finance.update("packages", { original_price: 1 }, { eq: { code: "standard" } }), priceIsIntact);
    await untouched(await people.instructor.update("packages", { original_price: 1 }, { eq: { code: "standard" } }), priceIsIntact);
    refused(await people.student.insert("packages", { code: "standard", name: "Fake", original_price: 1 }), 403);
    expect((await people.finance.get("packages", { select: "code,original_price", order: [["order_index", "asc"]] })).data).toHaveLength(2);

    const changed = await people.admin.update("packages", { original_price: 12000, benefits: ["Live online classes", "Structured learning materials"] }, { eq: { code: "standard" } });
    expect(changed.error).toBeNull();
    const price = (await api.asAnon("GET", "public_package_pricing", { eq: { code: "standard" } })).data[0];
    expect(price).toMatchObject({ original_price: 12000, price: 6000 }); // 50% campaign still running
    expect(price.benefits).toEqual(["Live online classes", "Structured learning materials"]);
    await people.admin.update("packages", { original_price: 10000, benefits: ["Live online classes — 2 sessions weekly"] }, { eq: { code: "standard" } });
  });

  it("refuses two published promotions covering the same package at once", async () => {
    const standard = (await people.ceo.get("packages", { select: "id", eq: { code: "standard" } })).data[0].id;
    const clash = await people.ceo.insert("promotions", {
      name: "Clashing offer", discount_percent: 30, starts_at: "2026-06-01T00:00:00Z", ends_at: "2026-07-01T00:00:00Z", status: "draft",
    });
    expect(clash.error).toBeNull();
    refused(await people.instructor.insert("promotion_packages", { promotion_id: clash.data[0].id, package_id: standard }), 403);

    // A draft may be linked even where a published campaign already applies…
    expect((await people.ceo.insert("promotion_packages", { promotion_id: clash.data[0].id, package_id: standard })).data).toHaveLength(1);
    // …but it cannot be published over the live campaign.
    refused(await people.ceo.update("promotions", { status: "published" }, { eq: { id: clash.data[0].id } }), 400);
    expect((await people.ceo.get("promotions", { select: "status", eq: { id: clash.data[0].id } })).data[0].status).toBe("draft");
    // It can be published once it no longer overlaps the live campaign…
    const launch = { eq: { name: "Cohort 2 launch offer" } };
    expect((await people.ceo.update("promotions", { starts_at: "2030-01-01T00:00:00Z", ends_at: "2031-01-01T00:00:00Z" }, launch)).error).toBeNull();
    expect((await people.ceo.update("promotions", { status: "published" }, { eq: { id: clash.data[0].id } })).error).toBeNull();
    // …and then the live campaign cannot be moved back across it.
    refused(await people.ceo.update("promotions", { starts_at: "2020-01-01T00:00:00Z", ends_at: "2099-01-01T00:00:00Z" }, launch), 400);
    await people.ceo.delete("promotion_packages", { eq: { promotion_id: clash.data[0].id } });
    await people.ceo.delete("promotions", { eq: { id: clash.data[0].id } });
    expect((await people.ceo.update("promotions", { starts_at: "2020-01-01T00:00:00Z", ends_at: "2099-01-01T00:00:00Z" }, launch)).error).toBeNull();
  });

  it("publishes the curriculum only parent-first", async () => {
    const foundations = (await api.asService("GET", "programmes", { select: "id", eq: { code: "foundations" } })).data[0].id;
    refused(await people.admin.insert("courses", { programme_id: foundations, title: "Published under a hidden programme", is_published: true }), 400);
    const block = (await people.ceo.get("courses", { select: "id,programme_id", order: [["order_index", "asc"]], limit: 1 })).data[0];
    refused(await people.admin.insert("modules", { course_id: block.id, title: "Published under a draft course", is_published: true }), 400);
    refused(await people.admin.insert("lessons", { module_id: (await people.ceo.get("modules", { select: "id", eq: { course_id: block.id }, limit: 1 })).data[0].id, title: "Skips a level", is_published: true }), 400);
    // Instructors may write nothing in the catalogue.
    refused(await people.instructor.insert("courses", { programme_id: block.programme_id, title: "Instructor course" }), 403);
    await untouched(await people.instructor.update("lessons", { title: "x" }, {}), async () =>
      expect((await api.asService("GET", "lessons", { select: "title", eq: { title: "x" } })).data).toEqual([]));
  });

  it("keeps drafts out of the public outline and lesson bodies behind enrolment", async () => {
    expect((await api.asAnon("GET", "curriculum_outline")).data).toEqual([]);
    refused(await api.asAnon("GET", "lessons", {}), 403);
    refused(await api.asAnon("GET", "academy_settings", {}), 403);

    const bootcamp = (await api.asService("GET", "programmes", { select: "id", eq: { code: "bootcamp" } })).data[0].id;
    await api.sql("update public.courses set is_published = true where programme_id = $1 and order_index = 1", [bootcamp]);
    await api.sql("update public.modules set is_published = true where course_id = (select id from public.courses where programme_id = $1 and order_index = 1)", [bootcamp]);
    await api.sql("update public.lessons set is_published = true where module_id in (select id from public.modules where course_id = (select id from public.courses where programme_id = $1 and order_index = 1))", [bootcamp]);

    const outline = (await api.asAnon("GET", "curriculum_outline", { select: "course_title,lesson_title" })).data;
    expect(outline).toHaveLength(10);
    expect(outline[0].course_title).toContain("Learning Block 1");
    // Outline exposes titles only: no lesson body column exists on the view.
    refused(await api.asAnon("GET", "curriculum_outline", { select: "body" }), 400);

    expect((await people.outsider.get("lessons", { select: "id" })).data).toEqual([]); // signed in, not enrolled
    await publishCurriculum(api, ids.cohort);
    await enrol(api, people.student.id, ids.cohort, ids.standard);
    const visible = await people.student.get("lessons", { select: "id,title,body", order: [["order_index", "asc"]] });
    expect(visible.data).toHaveLength(69); // 10 + 9 + 11 + 12 + 11 + 9 + 7 lessons across the seven blocks
    expect(visible.data.map((lesson: any) => lesson.title)).toContain("Introduction to financial markets");
    expect(visible.data.every((lesson: any) => typeof lesson.body === "string")).toBe(true);
  });

  it("keeps bank-transfer instructions invisible until the CEO verifies them", async () => {
    refused(await api.asAnon("GET", "checkout_payment_instructions", {}), 403);
    expect((await people.outsider.get("checkout_payment_instructions")).data).toEqual([]);
    expect((await people.outsider.get("payment_settings")).data).toEqual([]);
    expect((await people.admin.get("payment_settings")).data).toEqual([]); // not even administrators
    expect((await people.finance.get("payment_settings")).data).toEqual([]);
    expect((await people.student.rpc("ceo_confirm_setting", { p_key: "payment_instructions", p_value: { active: true } })).error!.status).toBe(403);

    const settings = (await people.ceo.get("payment_settings")).data[0];
    expect(settings).toMatchObject({ bank_name: "GTBank", account_name: "Ayanladun Ramota Olateju", account_number: "0637596315", is_active: false });
    await people.ceo.update("payment_settings", { account_number: "0123456789" }, { eq: { id: true } });
    expect((await people.outsider.get("checkout_payment_instructions")).data).toEqual([]); // edited but still inactive

    expect((await people.ceo.rpc("ceo_confirm_setting", { p_key: "payment_instructions", p_value: { active: true } })).error).toBeNull();
    expect((await people.outsider.get("checkout_payment_instructions")).data)
      .toEqual([{ bank_name: "GTBank", account_name: "Ayanladun Ramota Olateju", account_number: "0123456789", note: "" }]);
    // The CEO can withdraw the instructions again.
    await people.ceo.rpc("ceo_confirm_setting", { p_key: "payment_instructions", p_value: { active: false } });
    expect((await people.outsider.get("checkout_payment_instructions")).data).toEqual([]);
    // Editing after verification deactivates until re-verified.
    await people.ceo.update("payment_settings", { account_number: "0637596315", is_active: true }, { eq: { id: true } });
  });

  it("exposes the enquiry phone and deadline only once the CEO confirms them", async () => {
    const before = (await api.asAnon("GET", "public_academy_contact")).data[0];
    expect(before.enquiry_phone).toBeNull();
    expect(before.academy_name).toBe("NairaStock Academy");
    expect((await api.asAnon("GET", "public_cohorts", { select: "name,registration_deadline,status" })).data[0])
      .toMatchObject({ name: "Cohort 2", registration_deadline: null, status: "recruiting" });

    refused(await people.admin.rpc("ceo_confirm_setting", { p_key: "enquiry_phone", p_value: { phone: "08000000000" } }), 403);
    expect((await people.ceo.rpc("ceo_confirm_setting", { p_key: "enquiry_phone", p_value: { phone: "08102882044", published: true } })).error).toBeNull();
    expect((await api.asAnon("GET", "public_academy_contact")).data[0].enquiry_phone).toBe("08102882044");

    expect((await people.ceo.rpc("ceo_confirm_setting", { p_key: "cohort_deadline", p_value: { cohort_id: ids.cohort, registration_deadline: "2026-12-31T23:59:59+01:00" } })).error).toBeNull();
    expect((await api.asAnon("GET", "public_cohorts", { select: "registration_deadline,seats_remaining" })).data[0].registration_deadline).toBe("2026-12-31T22:59:59.000Z");
  });

  it("serves only published website content to the public", async () => {
    const draft = await people.admin.insert("website_content", { kind: "faq", title: "Unpublished question", body: "Draft answer.", status: "draft" });
    expect(draft.error).toBeNull();
    const publicFaq = (await api.asAnon("GET", "website_content", { select: "title", eq: { kind: "faq" } })).data;
    expect(publicFaq.map((row: any) => row.title)).not.toContain("Unpublished question");
    expect(publicFaq.length).toBeGreaterThanOrEqual(5);
    refused(await api.asAnon("POST", "website_content", {}, { kind: "faq", title: "x", body: "y" }), 403);
    refused(await people.instructor.insert("website_content", { kind: "faq", title: "x", body: "y" }), 403);
    await people.admin.delete("website_content", { eq: { id: draft.data[0].id } });
  });
});

it("lets the CEO create a draft programme through to a lesson without public exposure", async () => {
  async function create(table:string, fields:Record<string,unknown>) {
    const result=await people.ceo.insert(table,fields);
    expect(result.error).toBeNull();
    return result.data[0].id;
  }
  const programme_id=await create("programmes",{title:"Draft course test",code:"draft-qa"});
  const course_id=await create("courses",{programme_id,title:"Markets"});
  const module_id=await create("modules",{course_id,title:"Exchange basics"});
  const lesson_id=await create("lessons",{module_id,title:"QA private reading",body:"Private lesson",lesson_kind:"reading"});
  expect(lesson_id).toBeTruthy();
  const outline=await api.asAnon("GET","curriculum_outline");
  expect(outline.error).toBeNull();
  expect(JSON.stringify(outline.data)).not.toContain("QA private reading");
});

it("only shows published Cohort 1 records and removes archived records",async()=>{
 const item=await people.admin.insert("website_content",{kind:"about_note",category:"cohort1:speaker",title:"QA speaker",status:"draft"});
 expect(item.error).toBeNull();
 const id=item.data[0].id;
 const visible=async()=>{const result=await api.asAnon("GET","website_content",{eq:{id}});expect(result.error).toBeNull();return result.data};
 expect(await visible()).toHaveLength(0);
 expect((await people.admin.update("website_content",{status:"published"},{eq:{id}})).error).toBeNull();
 expect(await visible()).toHaveLength(1);
 expect((await people.admin.update("website_content",{status:"archived"},{eq:{id}})).error).toBeNull();
 expect(await visible()).toHaveLength(0);
});
