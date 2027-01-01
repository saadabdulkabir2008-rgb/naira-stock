import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestApi, createPeople, enrol, publishCurriculum, refused, seedIds, untouched } from "../helpers/api";

let api: TestApi;
let people: Awaited<ReturnType<typeof createPeople>>;
let ids: Awaited<ReturnType<typeof seedIds>>;

beforeAll(async () => {
  api = await TestApi.create();
  people = await createPeople(api);
  ids = await seedIds(api);
  await publishCurriculum(api, ids.cohort, people.instructor.id);
  await enrol(api, people.student.id, ids.cohort, ids.standard);
  await enrol(api, people.otherStudent.id, ids.cohort, ids.standard);
});

afterAll(async () => {
  await api.close();
});

const titles = async (client: any) => (await client.get("notifications", { select: "title" })).data.map((row: any) => row.title);
const NONE = "00000000-0000-0000-0000-000000000000";

const PRICES = [
  { date: "2026-11-02", open: 68.5, high: 69.1, low: 67.8, close: 68.9, volume: 2_100_000 },
  { date: "2026-11-03", open: 69.0, high: 70.4, low: 68.7, close: 70.15, volume: 3_200_000 },
  { date: "2026-11-04", open: 70.2, high: 70.2, low: 68.4, close: 68.75, volume: 1_900_000 },
];
const BASE = { market: "NGX", symbol: "DANGCEM", company_name: "Dangote Cement Plc", currency: "NGN", title: "Dangote Cement — teaching dataset", prices: PRICES };

describe("market data", () => {
  it("labels every dataset with its source, type and date, and refuses untraceable 'real' data", async () => {
    // Nothing is preloaded: the academy starts with no market data at all.
    expect((await api.asService("GET", "market_datasets", { select: "id" })).data).toEqual([]);
    refused(await people.student.insert("market_datasets", { ...BASE, data_type: "simulated" }), 403);
    refused(await people.finance.insert("market_datasets", { ...BASE, data_type: "simulated" }), 403);

    // Simulated data claims nothing, so it needs no source…
    const simulated = await people.instructor.insert("market_datasets", { ...BASE, data_type: "simulated", description: "Illustrative figures for classroom use." });
    expect(simulated.error).toBeNull();
    expect(simulated.data[0]).toMatchObject({ data_type: "simulated", source_name: "", as_of: null, is_published: true });

    // …but anything presented as real must say where it came from, when it was current, and how to check it.
    const real = { ...BASE, data_type: "historical", source_name: "A broker's published daily price list" };
    refused(await people.instructor.insert("market_datasets", real), 400); // no as-of date
    refused(await people.instructor.insert("market_datasets", { ...real, source_name: "" }), 400); // no source
    refused(await people.instructor.insert("market_datasets", { ...real, as_of: "2099-01-01" }), 400); // a future date cannot be "current"
    refused(await people.instructor.insert("market_datasets", { ...real, data_type: "delayed", as_of: "2026-11-04" }), 400); // delayed data must link to its source
    refused(await people.instructor.insert("market_datasets", { ...real, as_of: "2026-11-04", prices: [{ close: 70 }] }), 400); // a price point without a date
    const historical = await people.instructor.insert("market_datasets", { ...real, source_url: "https://example.org/daily-prices", as_of: "2026-11-04" });
    expect(historical.error).toBeNull();
    expect(historical.data[0]).toMatchObject({ data_type: "historical", source_name: "A broker's published daily price list", source_url: "https://example.org/daily-prices", as_of: "2026-11-04", currency: "NGN", market: "NGX", symbol: "DANGCEM" });

    // Published datasets are teaching material for everyone; drafts stay with staff.
    expect((await people.student.get("market_datasets", { select: "id" })).data).toHaveLength(2);
    await people.instructor.insert("market_datasets", { ...BASE, title: "Work in progress", data_type: "simulated", is_published: false });
    expect((await people.student.get("market_datasets", { select: "id", eq: { is_published: false } })).data).toEqual([]);
    expect((await people.instructor.get("market_datasets", { select: "id", eq: { is_published: false } })).data).toHaveLength(1);
    expect(await api.asAnon("GET", "market_datasets", {})).toMatchObject({ error: { status: 403 } });
  });
});

describe("simulated trading", () => {
  it("trades on labelled dataset prices and never on a price the client sends", async () => {
    const datasetId = (await people.student.get("market_datasets", { select: "id", eq: { title: "Dangote Cement — teaching dataset" } })).data[0].id;

    // A practice account is part of the programme: it opens with one million virtual naira for an enrolled student.
    refused(await people.outsider.rpc("ensure_simulated_portfolio", {}), 400);
    refused(await people.student.rpc("ensure_simulated_portfolio", { p_currency: "EUR" }), 400);
    const account = await people.student.rpc("ensure_simulated_portfolio", {});
    expect(account.error).toBeNull();
    expect(account.data).toMatchObject({ kind: "simulated", base_currency: "NGN", starting_cash: 1_000_000, cash_balance: 1_000_000, cohort_id: ids.cohort, review_status: "not_submitted" });
    const portfolioId = account.data.id;
    expect((await people.student.rpc("ensure_simulated_portfolio", {})).data.id).toBe(portfolioId); // one account per currency

    // A student cannot conjure a simulated account or write its balance by hand.
    refused(await people.student.insert("portfolios", { name: "Free money", kind: "simulated", starting_cash: 9_999_999, cash_balance: 9_999_999 }), 403);
    refused(await people.student.insert("portfolios", { name: "Already reviewed", review_status: "reviewed" }), 403);
    refused(await people.student.update("portfolios", { cash_balance: 5_000_000, starting_cash: 5_000_000 }, { eq: { id: portfolioId } }), 403);

    // The order carries no price: the fill is the dataset's last close.
    const trade = (actor: any, side: string, quantity: number, dataset = datasetId, portfolio = portfolioId) =>
      actor.rpc("simulated_trade", { p_portfolio_id: portfolio, p_dataset_id: dataset, p_side: side, p_quantity: quantity });
    refused(await trade(people.otherStudent, "buy", 10), 404); // someone else's account
    refused(await trade(people.student, "hold", 10), 400);
    refused(await trade(people.student, "buy", 0), 400);
    refused(await trade(people.student, "buy", -5), 400);
    refused(await trade(people.student, "buy", 10, NONE), 400); // no such dataset
    refused(await trade(people.student, "sell", 10), 400); // nothing to sell yet
    refused(await trade(people.student, "buy", 20_000), 400); // more than the cash available

    const bought = await trade(people.student, "buy", 1000);
    expect(bought.error).toBeNull();
    expect(bought.data.cash_balance).toBe(931_250); // 1,000 × ₦68.75
    expect((await people.student.get("portfolio_holdings", { select: "market,symbol,quantity,average_price,currency", eq: { portfolio_id: portfolioId } })).data)
      .toEqual([{ market: "NGX", symbol: "DANGCEM", quantity: 1000, average_price: 68.75, currency: "NGN" }]);
    const record = (await people.student.get("portfolio_transactions", { select: "side,quantity,price,source,market,symbol,currency,broker_reference", eq: { portfolio_id: portfolioId } })).data[0];
    expect(record).toMatchObject({ side: "buy", quantity: 1000, price: 68.75, source: "simulated", market: "NGX", symbol: "DANGCEM", currency: "NGN" });
    expect(record.broker_reference).toContain("not a live price");

    // A later fill at a new close averages the cost; selling returns cash and cannot exceed the holding.
    await api.sql("update public.market_datasets set prices = jsonb_set(prices, '{2,close}', '72.5') where id = $1", [datasetId]);
    expect((await trade(people.student, "buy", 1000)).data.cash_balance).toBe(858_750);
    expect((await people.student.get("portfolio_holdings", { select: "quantity,average_price", eq: { portfolio_id: portfolioId } })).data[0]).toEqual({ quantity: 2000, average_price: 70.625 });
    refused(await trade(people.student, "sell", 5000), 400);
    const sold = await trade(people.student, "sell", 500);
    expect(sold.data.cash_balance).toBe(895_000);
    expect((await people.student.get("portfolio_holdings", { select: "quantity", eq: { portfolio_id: portfolioId } })).data[0].quantity).toBe(1500);
    expect((await people.student.get("portfolio_transactions", { select: "side", eq: { portfolio_id: portfolioId }, order: [["created_at", "asc"]] })).data.map((row: any) => row.side)).toEqual(["buy", "buy", "sell"]);

    // Positions in the simulated account change only by trading, and simulated fills cannot be filed by hand.
    refused(await people.student.insert("portfolio_holdings", { portfolio_id: portfolioId, market: "NGX", symbol: "ZENITHBANK", quantity: 999_999 }), 403);
    const positionsStay = async () => expect((await api.asService("GET", "portfolio_holdings", { select: "quantity", eq: { portfolio_id: portfolioId } })).data[0].quantity).toBe(1500);
    await untouched(await people.student.update("portfolio_holdings", { quantity: 999_999 }, { eq: { portfolio_id: portfolioId } }), positionsStay);
    await untouched(await people.student.delete("portfolio_holdings", { eq: { portfolio_id: portfolioId } }), positionsStay);
    refused(await people.student.insert("portfolio_transactions", { portfolio_id: portfolioId, market: "NGX", symbol: "DANGCEM", side: "buy", quantity: 1, price: 1, currency: "NGN", source: "simulated" }), 403);

    // Currency must match: US shares cannot be bought with a naira account.
    const us = (await people.instructor.insert("market_datasets", { market: "US", symbol: "PG", company_name: "Procter & Gamble", currency: "USD", title: "Simulated US shares", data_type: "simulated", prices: [{ date: "2026-11-04", close: 150.2 }] })).data[0];
    refused(await trade(people.student, "buy", 1, us.id), 400);
    const dollarAccount = await people.student.rpc("ensure_simulated_portfolio", { p_currency: "USD" });
    expect((await trade(people.student, "buy", 10, us.id, dollarAccount.data.id)).data).toMatchObject({ base_currency: "USD", cash_balance: 998_498 });

    // A portfolio and its value are private to their owner and the cohort's reviewers.
    const value = await people.student.rpc("portfolio_value", { p_portfolio_id: portfolioId });
    expect(value.error).toBeNull();
    expect(value.data).toMatchObject({ cash_balance: 895_000, base_currency: "NGN", starting_cash: 1_000_000 });
    // When more than one dataset covers the share, real dated data is preferred, and the
    // valuation always states the type, source and date it used.
    expect(value.data.holdings[0]).toMatchObject({
      symbol: "DANGCEM", quantity: 1500, average_price: 70.625, last_close: 68.75, as_of: "2026-11-04",
      data_type: "historical", source_name: "A broker's published daily price list", market_value: 103_125, unrealised: -2812.5,
    });
    refused(await people.otherStudent.rpc("portfolio_value", { p_portfolio_id: portfolioId }), 403);
    refused(await people.outsider.rpc("portfolio_value", { p_portfolio_id: portfolioId }), 403);
    refused(await people.otherInstructor.rpc("portfolio_value", { p_portfolio_id: portfolioId }), 403);
    refused(await people.student.rpc("portfolio_value", { p_portfolio_id: NONE }), 404);
    expect((await people.instructor.rpc("portfolio_value", { p_portfolio_id: portfolioId })).error).toBeNull();
    expect((await people.otherStudent.get("portfolios", { select: "id" })).data).toEqual([]);
    expect((await people.otherStudent.get("portfolio_transactions", { select: "id" })).data).toEqual([]);
  });
});

describe("record portfolio and workspaces", () => {
  it("records what a student holds with their own broker, without ever taking custody", async () => {
    const record = (await people.student.insert("portfolios", { name: "My live portfolio", kind: "record" })).data[0];
    const holding = (await people.student.insert("portfolio_holdings", {
      portfolio_id: record.id, market: "NGX", symbol: "DANGCEM", quantity: 120, average_price: 71.4, target_allocation_percent: 60, rationale: "My core holding.",
    })).data[0];
    const entry = {
      portfolio_id: record.id, holding_id: holding.id, market: "NGX", symbol: "DANGCEM", side: "buy", quantity: 120, price: 71.4, fees: 105.23,
      currency: "NGN", traded_at: "2026-11-20T10:15:00Z", source: "brokerage_record", broker_reference: "Order 8842 in my brokerage app",
    };
    expect((await people.student.insert("portfolio_transactions", entry)).error).toBeNull();
    refused(await people.student.insert("portfolio_transactions", { ...entry, source: "simulated" }), 403); // only real broker records are filed by hand
    refused(await people.student.insert("portfolio_transactions", { ...entry, portfolio_id: NONE }), 403);
    // A mistaken entry can be removed and filed again.
    const filed = (await people.student.get("portfolio_transactions", { select: "id", eq: { portfolio_id: record.id } })).data[0];
    expect((await people.student.delete("portfolio_transactions", { eq: { id: filed.id } })).data).toHaveLength(1);
    expect((await people.student.insert("portfolio_transactions", entry)).error).toBeNull();

    // Submitting locks the content until a reviewer returns it.
    expect((await people.student.rpc("submit_learning_work", { p_kind: "portfolio", p_work_id: record.id })).error).toBeNull();
    expect((await people.student.get("portfolios", { select: "review_status", eq: { id: record.id } })).data[0].review_status).toBe("submitted");
    const nameStays = async () => expect((await api.asService("GET", "portfolios", { select: "name", eq: { id: record.id } })).data[0].name).toBe("My live portfolio");
    await untouched(await people.student.update("portfolios", { name: "Renamed while under review" }, { eq: { id: record.id } }), nameStays);
    refused(await people.otherStudent.rpc("submit_learning_work", { p_kind: "portfolio", p_work_id: record.id }), 404);
    refused(await people.otherInstructor.rpc("review_learning_work", { p_kind: "portfolio", p_work_id: record.id, p_feedback: "Not my student" }), 403);
    refused(await people.student.rpc("review_learning_work", { p_kind: "portfolio", p_work_id: record.id, p_feedback: "Ten out of ten" }), 403);
    refused(await people.instructor.rpc("review_learning_work", { p_kind: "portfolio", p_work_id: record.id, p_feedback: "" }), 400);
    const reviewed = await people.instructor.rpc("review_learning_work", { p_kind: "portfolio", p_work_id: record.id, p_feedback: "Sensible core holding; watch the concentration.", p_approved: true });
    expect(reviewed.data).toEqual({ id: record.id, kind: "portfolio", approved: true });
    expect((await people.student.get("portfolios", { select: "review_status,reviewed_by,reviewer_feedback", eq: { id: record.id } })).data[0])
      .toEqual({ review_status: "reviewed", reviewed_by: people.instructor.id, reviewer_feedback: "Sensible core holding; watch the concentration." });
    expect(await titles(people.student)).toContain("Your work was reviewed");
  });

  it("keeps the three workspaces private to their owner, with outcomes written by reviewers only", async () => {
    const datasetId = (await people.student.get("market_datasets", { select: "id", eq: { title: "Dangote Cement — teaching dataset" } })).data[0].id;
    const report = (await people.student.insert("research_reports", { market: "NGX", symbol: "DANGCEM", dataset_id: datasetId, title: "Dangote Cement: a first research note", sections: { thesis: "A market leader with pricing power.", risks: "Foreign-exchange exposure." } })).data[0];
    const chart = (await people.student.insert("chart_exercises", { dataset_id: datasetId, title: "Support and resistance", chart_config: { symbol: "DANGCEM", timeframe: "daily", drawings: [] } })).data[0];
    const plan = (await people.student.insert("risk_plans", { cohort_id: ids.cohort, title: "My trading risk plan", plan: { max_position_percent: 10, stop_loss_percent: 5 } })).data[0];
    expect((await people.student.get("research_reports", { select: "id" })).data).toHaveLength(1);
    expect((await people.student.get("chart_exercises", { select: "id" })).data).toHaveLength(1);
    expect((await people.student.get("risk_plans", { select: "id" })).data).toHaveLength(1);
    for (const table of ["research_reports", "chart_exercises", "risk_plans"]) {
      expect((await people.otherStudent.get(table, { select: "id" })).data).toEqual([]);
      expect((await people.outsider.get(table, { select: "id" })).data).toEqual([]);
      expect((await people.otherInstructor.get(table, { select: "id" })).data).toEqual([]);
      refused(await people.student.insert(table, { student_id: people.otherStudent.id, title: "Filed for someone else", ...(table === "risk_plans" ? { plan: {} } : { dataset_id: datasetId }), ...(table === "research_reports" ? { market: "NGX", symbol: "X" } : {}) }), 403);
    }
    // Students edit their own drafts; they never write a review outcome.
    refused(await people.student.update("research_reports", { status: "reviewed", feedback: "Excellent", reviewed_by: people.instructor.id }, { eq: { id: report.id } }), 403);
    refused(await people.student.insert("research_reports", { market: "NGX", symbol: "DANGCEM", status: "reviewed", reviewed_by: people.instructor.id }), 403);
    expect((await people.student.update("research_reports", { sections: { thesis: "Revised thesis.", risks: "Debt and foreign exchange." } }, { eq: { id: report.id } })).error).toBeNull();

    for (const [kind, table, id] of [["research", "research_reports", report.id], ["chart", "chart_exercises", chart.id], ["risk", "risk_plans", plan.id]] as const) {
      expect((await people.student.rpc("submit_learning_work", { p_kind: kind, p_work_id: id })).error).toBeNull();
      refused(await people.otherStudent.rpc("submit_learning_work", { p_kind: kind, p_work_id: id }), 404);
      refused(await people.instructor.rpc("review_learning_work", { p_kind: "certificate", p_work_id: id, p_feedback: "x" }), 400);
      // Once submitted, a draft is locked…
      await untouched(await people.student.update(table, { title: "Edited after submitting" }, { eq: { id } }), async () =>
        expect((await api.asService("GET", table, { select: "status", eq: { id } })).data[0].status).toBe("submitted"));
    }
    // …until the reviewer returns it, after which it can be edited and submitted again.
    expect((await people.instructor.rpc("review_learning_work", { p_kind: "chart", p_work_id: chart.id, p_feedback: "Good trend marks; add volume.", p_approved: false })).data)
      .toEqual({ id: chart.id, kind: "chart", approved: false });
    expect((await people.student.get("chart_exercises", { select: "status,feedback", eq: { id: chart.id } })).data[0]).toEqual({ status: "draft", feedback: "Good trend marks; add volume." });
    expect((await people.student.update("chart_exercises", { analysis_notes: "Added volume." }, { eq: { id: chart.id } })).error).toBeNull();
    for (const [kind, table, id] of [["research", "research_reports", report.id], ["chart", "chart_exercises", chart.id], ["risk", "risk_plans", plan.id]] as const) {
      expect((await people.instructor.rpc("review_learning_work", { p_kind: kind, p_work_id: id, p_feedback: "Reviewed carefully. Good work.", p_approved: true })).data.approved).toBe(true);
      expect((await people.student.get(table, { select: "status,reviewed_by", eq: { id } })).data[0]).toEqual({ status: "reviewed", reviewed_by: people.instructor.id });
    }
  });
});

describe("brokerage onboarding", () => {
  it("guides account setup with approved steps and has nowhere to put a password", async () => {
    // Only management publishes brokerage guides; students see approved ones only.
    refused(await people.instructor.insert("brokerage_guides", { market: "NGX", broker_name: "Any broker", summary: "Written by an instructor" }), 403);
    const guide = (await people.admin.insert("brokerage_guides", { market: "NGX", broker_name: "A licensed Nigerian stockbroker", summary: "Opening a brokerage account, step by step.", website_url: "https://example.org/broker" })).data[0];
    expect((await people.student.get("brokerage_guides", { select: "id" })).data).toEqual([]); // still a draft
    const step = { guide_id: guide.id, title: "Choose a licensed broker", description: "Check the exchange's public list of licensed firms.", step_order: 1 };
    refused(await people.student.insert("brokerage_steps", step), 403);
    expect((await people.admin.insert("brokerage_steps", step)).error).toBeNull();
    expect((await people.admin.insert("brokerage_steps", { ...step, title: "Complete the broker's know-your-customer form", description: "Use your own details.", step_order: 2 })).error).toBeNull();
    expect((await people.student.get("brokerage_steps", { select: "id" })).data).toEqual([]);
    expect((await people.admin.update("brokerage_guides", { status: "approved" }, { eq: { id: guide.id } })).error).toBeNull();
    expect((await people.student.get("brokerage_guides", { select: "broker_name,status,website_url" })).data)
      .toEqual([{ broker_name: "A licensed Nigerian stockbroker", status: "approved", website_url: "https://example.org/broker" }]);
    expect((await people.student.get("brokerage_steps", { select: "title", order: [["step_order", "asc"]] })).data.map((row: any) => row.title))
      .toEqual(["Choose a licensed broker", "Complete the broker's know-your-customer form"]);

    // Students tick steps for themselves and record that an account exists.
    const [first] = (await people.student.get("brokerage_steps", { select: "id", order: [["step_order", "asc"]] })).data;
    refused(await people.student.insert("student_brokerage_checklist", { student_id: people.otherStudent.id, step_id: first.id }), 403);
    expect((await people.student.insert("student_brokerage_checklist", { step_id: first.id })).error).toBeNull();
    expect((await people.student.delete("student_brokerage_checklist", { eq: { step_id: first.id } })).data).toHaveLength(1); // a tick can be undone
    expect((await people.student.insert("student_brokerage_checklist", { step_id: first.id })).error).toBeNull();
    const account = (await people.student.insert("student_brokerage_accounts", { market: "NGX", broker_name: "My licensed stockbroker", account_opened: true, opened_on: "2026-12-01", notes: "Cash account." })).data[0];
    expect(account).toMatchObject({ account_opened: true, opened_on: "2026-12-01" });
    expect((await people.otherStudent.get("student_brokerage_accounts", { select: "id" })).data).toEqual([]);
    expect((await people.instructor.get("student_brokerage_accounts", { select: "broker_name,account_opened" })).data).toEqual([{ broker_name: "My licensed stockbroker", account_opened: true }]);
    refused(await people.student.update("student_brokerage_accounts", { student_id: people.otherStudent.id }, { eq: { id: account.id } }), 403);

    // Across the whole schema there is no column that could hold a brokerage password, PIN or secret.
    const columns = (await api.sql(`
      select table_name, column_name from information_schema.columns
      where table_schema = 'public' and column_name ~* '(password|passcode|secret|credential|api_key|private_key|otp|pin$)'`)).rows;
    expect(columns).toEqual([{ table_name: "profiles", column_name: "must_change_password" }]);
  });
});
