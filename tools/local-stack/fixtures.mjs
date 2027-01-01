// Make-believe accounts and records for the local environment only.
//
// Nothing here is part of the application or its database migrations. It is never
// deployed, and every account is plainly fictional (…@nairastock.test). It exists so
// each portal can be exercised on a developer's machine: a CEO who must still confirm
// the promotion partner and the bank details, a finance officer with a payment waiting
// to be verified, students on both packages, and work to grade.
import { randomBytes } from "node:crypto";

const DOMAIN = "nairastock.test";

const PEOPLE = [
  // key, full name, role, label shown in the terminal
  ["ceo", "Local CEO", "ceo", "CEO"],
  ["admin", "Local Administrator", "admin", "Administrator"],
  ["finance", "Local Finance Officer", "finance", "Finance"],
  ["support", "Local Support Officer", "support", "Support"],
  ["instructor", "Local Instructor One", "instructor", "Instructor"],
  ["instructor2", "Local Instructor Two", "instructor", "Instructor"],
  ["ada", "Ada Local", "student", "Student (Standard)"],
  ["bayo", "Bayo Local", "student", "Student (Standard)"],
  ["chi", "Chi Local", "student", "Student (Premium)"],
  ["tunde", "Tunde Local", "student", "Student (Premium)"],
  ["emeka", "Emeka Local", "student", "Applicant"],
];
const ENROLLED = [["ada", "standard"], ["bayo", "standard"], ["chi", "premium"], ["tunde", "premium"]];

// A deterministic pseudo-random walk, so the figures are the same on every start.
function priceSeries(start, drift, volatility, days) {
  let state = 42;
  const next = () => {
    state = (state * 11_003_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  const prices = [];
  let close = start;
  const day = new Date("2026-10-05T00:00:00Z");
  for (let index = 0; index < days; index += 1) {
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) {
      const open = close;
      close = Math.round(open * (1 + drift + (next() - 0.5) * volatility) * 100) / 100;
      prices.push({
        date: day.toISOString().slice(0, 10),
        open,
        high: Math.round(Math.max(open, close) * (1 + next() * 0.012) * 100) / 100,
        low: Math.round(Math.min(open, close) * (1 - next() * 0.012) * 100) / 100,
        close,
        volume: Math.round(800_000 + next() * 2_400_000),
      });
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return prices;
}

/**
 * Loads the local fixtures into a freshly migrated database.
 * @returns {Promise<Array<{ role: string, name: string, email: string, password: string }>>} the accounts that were created
 */
export async function loadFixtures({ db, auth, executeRest, schema }) {
  const accounts = [];
  const ids = {};
  for (const [key, name, role, label] of PEOPLE) {
    // A different password every time, printed in the terminal and stored nowhere.
    const secret = `Local-${randomBytes(6).toString("base64url")}9a`;
    const user = await auth.createUser({ email: `${key}@${DOMAIN}`, password: secret, user_metadata: { full_name: name } });
    ids[key] = user.id;
    accounts.push({ role: label, name, email: `${key}@${DOMAIN}`, password: secret });
    if (role !== "student") await db.query("update public.profiles set role = $2 where id = $1", [user.id, role]);
  }

  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const bootcamp = (await one(`select id from public.programmes where code = 'bootcamp'`)).id;
  const cohort2 = (await one(`select id from public.cohorts where name = 'Cohort 2'`)).id;
  // A second cohort that is still taking applications.
  const cohort3 = (await one(
    `insert into public.cohorts (id, programme_id, name, status, is_published, start_date, end_date, capacity)
     values (md5('nsa:local:cohort:3')::uuid, $1, 'Cohort 3', 'recruiting', true, current_date + 21, current_date + 112, 60)
     on conflict (id) do nothing returning id`,
    [bootcamp],
  )).id;
  const packages = Object.fromEntries((await db.query(`select code, id from public.packages`)).rows.map((row) => [row.code, row.id]));

  // Cohort 2 is under way: dates set, curriculum published, two instructors assigned.
  await db.query(`update public.cohorts set status = 'in_progress', start_date = current_date - 7, end_date = current_date + 77 where id = $1`, [cohort2]);
  await db.query(`update public.courses set is_published = true where programme_id = $1`, [bootcamp]);
  await db.query(`update public.modules set is_published = true where course_id in (select id from public.courses where programme_id = $1)`, [bootcamp]);
  await db.query(`update public.lessons set is_published = true where module_id in (select id from public.modules where course_id in (select id from public.courses where programme_id = $1))`, [bootcamp]);
  await db.query(`insert into public.cohort_instructors (cohort_id, instructor_id) select $1, unnest($2::uuid[]) on conflict do nothing`, [cohort2, [ids.instructor, ids.instructor2]]);

  // Four students enrolled, as they would be after verified payments, on both packages.
  for (const [key, code] of ENROLLED) {
    await db.query(
      `insert into public.enrolments (student_id, cohort_id, package_id, status, activated_at)
       values ($1, $2, $3, 'active', now() - interval '6 days') on conflict (student_id, cohort_id) do nothing`,
      [ids[key], cohort2, packages[code]],
    );
  }

  const rpc = (sub, name, args) =>
    executeRest(db, schema, { auth: { role: "authenticated", sub }, method: "POST", fn: name, params: new URLSearchParams(), headers: {}, body: args });

  // A live timetable for Cohort 2: Mondays and Thursdays at 7pm Lagos time, 90 minutes.
  await rpc(ids.instructor, "generate_cohort_sessions", { p_cohort_id: cohort2, p_weekdays: [1, 4], p_start_time: "19:00:00", p_duration_minutes: 90 });
  // This week's Premium live trading room, hosted by instructor one.
  await db.query(
    `insert into public.class_sessions (cohort_id, host_instructor_id, title, description, room_kind, starts_at, duration_minutes, capacity, created_by)
     values ($1, $2, 'Live trading room', 'Premium session: we work through a chart together.', 'trading',
             date_trunc('day', now()) + interval '2 days' + interval '17 hours', 60, 12, $3)`,
    [cohort2, ids.instructor, ids.admin],
  );

  // Teaching datasets. The data itself says the figures are simulated.
  const datasets = [
    { market: "NGX", symbol: "DANGCEM", company: "Dangote Cement (fictional figures)", title: "Dangote Cement — simulated daily prices", start: 68.5, drift: 0.0004, volatility: 0.018 },
    { market: "NGX", symbol: "ZENITHBANK", company: "Zenith Bank (fictional figures)", title: "Zenith Bank — simulated daily prices", start: 41.2, drift: 0.0002, volatility: 0.022 },
    { market: "US", symbol: "PG", company: "Procter & Gamble (fictional figures)", title: "Procter & Gamble — simulated daily prices", start: 150.1, drift: 0.0003, volatility: 0.011 },
  ];
  for (const dataset of datasets) {
    await db.query(
      `insert into public.market_datasets (market, symbol, company_name, currency, title, description, data_type, prices, uploaded_by)
       values ($1, $2, $3, $4, $5, $6, 'simulated', $7::jsonb, $8)`,
      [dataset.market, dataset.symbol, dataset.company, dataset.market === "NGX" ? "NGN" : "USD", dataset.title,
        "Invented numbers for classroom practice. They are not real prices and are not current.",
        JSON.stringify(priceSeries(dataset.start, dataset.drift, dataset.volatility, 58)), ids.instructor],
    );
  }

  // Work for the cohort: two assignments (one submitted and waiting to be graded) and a quiz.
  const assignments = [
    ["Reading a balance sheet", "Pick one Nigerian listed company and explain, in no more than 400 words, what its latest balance sheet tells you about its debts and cash.", false],
    ["Marking support and resistance", "Using the simulated Dangote Cement dataset, mark three levels of support and three of resistance on the daily chart and explain each.", true],
  ];
  let firstAssignment;
  for (const [title, instructions, premiumOnly] of assignments) {
    const row = await one(
      `insert into public.assignments (cohort_id, title, instructions, max_score, is_premium_only, created_by)
       values ($1, $2, $3, 100, $4, $5) returning id`,
      [cohort2, title, instructions, premiumOnly, ids.instructor],
    );
    if (!premiumOnly) firstAssignment = row.id;
  }
  await db.query(`insert into public.submissions (assignment_id, student_id, body) values ($1, $2, $3)`, [
    firstAssignment, ids.ada,
    "I looked at the cement producer in our dataset. Cash fell while borrowings rose over the year, which is the first thing I would want to explain before buying.",
  ]);

  const assessment = (await one(
    `insert into public.assessments (cohort_id, title, instructions, pass_mark, created_by)
     values ($1, 'Block 1 check', 'Three questions. You have one attempt.', 60, $2) returning id`,
    [cohort2, ids.instructor],
  )).id;
  const questions = [
    ["Owning a share means owning…", ["A part of the company", "A loan to the company", "A promise of fixed interest"], 0],
    ["A stop order is placed to…", ["Guarantee a profit", "Limit a loss", "Avoid all fees"], 1],
    ["Diversification mainly reduces…", ["Account charges", "Tax", "The risk of any single holding"], 2],
  ];
  for (const [prompt, options, answer] of questions) {
    const question = (await one(`insert into public.assessment_questions (assessment_id, prompt, options) values ($1, $2, $3::jsonb) returning id`, [assessment, prompt, JSON.stringify(options)])).id;
    await db.query(`insert into public.assessment_answer_keys (question_id, answer_index) values ($1, $2)`, [question, answer]);
  }

  // A common room with a conversation in it.
  const channel = (await one(`insert into public.discussion_channels (cohort_id, name, description) values ($1, 'Cohort 2 common room', 'Questions, wins and lessons from the cohort.') returning id`, [cohort2])).id;
  const thread = (await one(
    `insert into public.discussion_threads (channel_id, author_id, title, body)
     values ($1, $2, 'How is everyone finding Block 2?', 'The candlestick patterns are starting to click, but I keep second-guessing my entries.') returning id`,
    [channel, ids.ada],
  )).id;
  await db.query(`insert into public.discussion_posts (thread_id, author_id, body) values ($1, $2, $3)`, [thread, ids.bayo, "Same here. What helped me was marking the levels first and then waiting for the close."]);
  await db.query(`insert into public.discussion_posts (thread_id, author_id, body) values ($1, $2, $3)`, [thread, ids.instructor, "We will go through live examples in Thursday's class. Bring a chart you are unsure about."]);

  // Mentorship: instructor one is available on weekday afternoons; a Premium student has asked for help.
  await db.query(
    `insert into public.mentor_profiles (mentor_id, headline, bio, specialties)
     values ($1, 'Chartered market analyst (fictional)', 'Local stand-in profile for testing mentorship booking.', array['Charting', 'Risk management'])`,
    [ids.instructor],
  );
  await db.query(`insert into public.mentor_availability (mentor_id, weekday, start_time, end_time) select $1, d, '10:00', '16:00' from generate_series(1, 5) d`, [ids.instructor]);
  await db.query(
    `insert into public.support_requests (student_id, category, subject, body)
     values ($1, 'academic', 'Unsure about position sizing', 'I understand the formula but I do not know how to apply it to my practice account.')`,
    [ids.chi],
  );

  // A brokerage guide, waiting for approval before students can see it.
  const guide = (await one(
    `insert into public.brokerage_guides (market, broker_name, summary, body, created_by)
     values ('NGX', 'A licensed Nigerian stockbroker (example)', 'How to open a brokerage account, step by step.',
             'Local stand-in guide. Replace it with the academy''s own approved guide before publishing.', $1) returning id`,
    [ids.admin],
  )).id;
  const steps = ["Choose a licensed broker", "Complete the broker's know-your-customer form", "Fund the account", "Place a first small order"];
  for (const [index, title] of steps.entries()) {
    await db.query(`insert into public.brokerage_steps (guide_id, step_order, title, description) values ($1, $2, $3, 'Local stand-in step description.')`, [guide, index + 1, title]);
  }

  // An applicant who has paid by transfer and is waiting for the finance officer to verify it.
  const application = (await one(`insert into public.applications (student_id, cohort_id, package_id) values ($1, $2, $3) returning id`, [ids.emeka, cohort3, packages.standard])).id;
  await rpc(ids.emeka, "submit_payment", { p_application_id: application, p_reference: "LOCAL-DEMO-0001", p_payer_name: "Emeka Local" });

  return accounts;
}
