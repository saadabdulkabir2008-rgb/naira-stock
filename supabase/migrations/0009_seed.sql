-- 0009_seed.sql
-- Initial catalogue content taken from the NairaStock Academy flyer.
--
-- What this seed deliberately does NOT contain: users, students, enrolments,
-- payments, certificates, mentors or business statistics. Those are created by
-- real people using the application.
--
-- Facts the flyer leaves for the CEO to confirm are stored but not published:
--   * the registration deadline year        -> cohorts.deadline_confirmed = false
--   * the partner mention and campaign dates -> promotions.status = 'draft'
--   * bank-transfer instructions            -> payment_settings.is_active = false
--   * the enquiry phone number              -> enquiry_phone_published = false
-- The 90-day curriculum is a proposal and is seeded as drafts.

insert into public.programmes (id, code, title, tagline, description, duration_weeks, sessions_per_week,
                              delivery_mode, admission_info, requirements, capstone_requirements,
                              is_published, is_active, order_index)
values (
  (md5('nsa:programme:bootcamp'))::uuid, 'bootcamp',
  'Stock Market & Investment Bootcamp',
  'From Zero to Your First Live Portfolio in 90 Days',
  'A three-month online programme that takes you from the basics of the Nigerian and US stock markets to opening your own brokerage account, analysing companies and charts, managing risk and building your first live portfolio under guidance.',
  12, 2, '100% online',
  'Apply online for the current cohort and choose the Standard or Premium package. Places are limited.',
  'No prior experience is needed. You need a smartphone or computer with a reliable internet connection and a means of joining live online sessions.',
  'To earn the certificate you complete the programme and submit a capstone portfolio project: investment research, fundamental and technical analysis, portfolio construction, your risk-management approach, investment rationale and a portfolio journal, reviewed by an instructor.',
  true, true, 1
)
on conflict (code) do nothing;

insert into public.programmes (id, code, title, tagline, description, duration_weeks, sessions_per_week,
                              delivery_mode, is_published, is_active, order_index)
values (
  (md5('nsa:programme:foundations'))::uuid, 'foundations',
  'Financial Literacy Foundations',
  'Money habits that come before investing',
  'A beginner-friendly introduction to personal finance, saving and long-term financial decision making.',
  6, 1, '100% online', false, false, 2
)
on conflict (code) do nothing;

insert into public.cohorts (id, programme_id, name, status, registration_deadline, deadline_confirmed,
                            timezone, is_published)
select (md5('nsa:cohort:2'))::uuid, p.id, 'Cohort 2', 'recruiting',
       '2026-12-31 23:59:59+01', false, 'Africa/Lagos', true
from public.programmes p where p.code = 'bootcamp'
on conflict (id) do nothing;

update public.academy_settings s
   set primary_programme_id = p.id,
       enquiry_phone = coalesce(s.enquiry_phone, '08102882044'),
       enquiry_phone_published = s.enquiry_phone_published,
       about_text = case when s.about_text = '' then
         'NairaStock Academy teaches the Stock Market & Investment Bootcamp: a three-month, fully online programme with two live sessions each week. Students learn to analyse Nigerian and US stocks, set up a brokerage account and their first portfolio under guidance, practise fundamental analysis, technical analysis, charting and risk management, and finish with a capstone portfolio project. Top graduates may apply for the Research Analyst Internship; places are limited.'
         else s.about_text end,
       updated_at = now()
  from public.programmes p
 where p.code = 'bootcamp';

-- The two packages exactly as advertised. Prices are editable by the CEO.
insert into public.packages (id, code, name, tier_label, original_price, discount_percent, benefits, access,
                             includes_code, is_available, is_published, order_index)
values
  (
    (md5('nsa:package:standard'))::uuid, 'standard', 'Standard', 'Tier 1 — Standard Package',
    10000, null,
    '["Live online classes — 2 sessions weekly",
      "Structured learning materials",
      "Group discussions and practical education",
      "Access to the learning community",
      "Certificate will be issued on completion of the capstone portfolio project and the academy''s requirements"]'::jsonb,
    '{
      "lessons": true, "materials": true, "live_classes": true, "community": true,
      "assignments": true, "assessments": true, "portfolio": true, "capstone": true,
      "premium_content": false, "mentorship": false, "trading_sessions": false,
      "guidance": false, "premium_support": false
    }'::jsonb,
    null, true, true, 1
  ),
  (
    (md5('nsa:package:premium'))::uuid, 'premium', 'Premium', 'Tier 2 — Premium Package',
    20000, null,
    '["Includes everything in Standard, plus:",
      "1-on-1 mentorship sessions",
      "Interactive live trading sessions",
      "More practical guidance",
      "Personalised support",
      "Certificate will be issued on completion of the capstone portfolio project and the academy''s requirements"]'::jsonb,
    '{
      "lessons": true, "materials": true, "live_classes": true, "community": true,
      "assignments": true, "assessments": true, "portfolio": true, "capstone": true,
      "premium_content": true, "mentorship": true, "trading_sessions": true,
      "guidance": true, "premium_support": true
    }'::jsonb,
    'standard', true, true, 2
  )
on conflict (code) do nothing;

-- The advertised 50% campaign, prefilled from the flyer. It stays a draft until
-- the CEO confirms the partner mention and the dates, then publishes it.
insert into public.promotions (id, name, description, discount_percent, partner_name, partner_confirmed,
                               starts_at, ends_at, status)
values
  ((md5('nsa:promotion:launch'))::uuid, 'Cohort 2 launch offer',
   '50% discount through our partnership with brands like PSA Investment.',
   50, 'PSA Investment', false, '2026-12-01 00:00:00+01', '2027-01-01 00:00:00+01', 'draft')
on conflict (id) do nothing;

insert into public.promotion_packages (promotion_id, package_id)
select (md5('nsa:promotion:launch'))::uuid, p.id from public.packages p
where p.code in ('standard', 'premium')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Proposed 90-day curriculum (drafts). Topics follow the academy's brief.
-- ---------------------------------------------------------------------------
insert into public.courses (id, programme_id, title, summary, description, order_index, is_published)
select (md5('nsa:course:' || c.course_no))::uuid, p.id, c.title, c.summary, c.description, c.course_no, false
from public.programmes p
cross join (values
  (1, 'Learning Block 1 — Stock Market Foundations',
   'How the Nigerian and US markets work and the language used to describe them.',
   'Introduce financial markets, the Nigerian Exchange (NGX) and US markets, how exchanges and listed companies work, market participants, investment basics and market risks. Practical work: identify Nigerian and US exchanges, explore listed companies, read basic stock information and complete introductory assessments.'),
  (2, 'Learning Block 2 — Brokerage and Portfolio Setup',
   'Open a brokerage account safely and set up your portfolio learning record.',
   'Students operate their own accounts with a regulated broker of their choice. The academy never asks for brokerage passwords or moves money. Practical work: complete the onboarding guidance, prepare an account-opening checklist, set up a portfolio record, learn how a buy or sell instruction works and document a simulated trade before any real-money trade.'),
  (3, 'Learning Block 3 — Fundamental Analysis',
   'Read a business through its financial statements.',
   'Cover business models, company research, revenue, expenses and earnings, the income statement, balance sheet and cash-flow statement, profitability ratios, financial health, basic valuation and company comparison. Practical work: research an NGX-listed and a US-listed company and prepare a fundamental analysis report.'),
  (4, 'Learning Block 4 — Technical Analysis and Charting',
   'Read price charts: candlesticks, trends, levels, volume and indicators.',
   'Cover price charts, candlesticks, open/high/low/close, trends, support and resistance, chart patterns, volume, technical indicators, moving averages and RSI. Practical work: annotate charts, identify trends and possible support and resistance levels, study historical price movements and complete chart-analysis assignments.'),
  (5, 'Learning Block 5 — Risk Management',
   'Decide what you can afford to lose before you invest.',
   'Cover investment risk, risk and reward, position sizing, diversification, portfolio allocation, capital preservation, drawdown, risk tolerance, investment psychology and trade journaling. Practical work: create a basic risk-management plan, evaluate portfolio exposure, document investment decisions and assess risk in educational scenarios.'),
  (6, 'Learning Block 6 — Practical Market Analysis and Portfolio Development',
   'Bring analysis together and build a portfolio plan you can defend.',
   'Students research companies, analyse market information, interpret charts, develop investment reasoning, build a portfolio plan, explain asset allocation, document risks and maintain a portfolio journal, then present their analysis to instructors.'),
  (7, 'Learning Block 7 — Capstone Portfolio Project',
   'Your final project: a researched, documented portfolio, reviewed by an instructor.',
   'Prepare a structured final project containing investment research, fundamental analysis, technical analysis, portfolio construction, a risk-management approach, investment rationale, a portfolio journal and supporting evidence, delivered as a presentation or written report for instructor review.')
) as c (course_no, title, summary, description)
where p.code = 'bootcamp'
on conflict (id) do nothing;

insert into public.modules (id, course_id, title, summary, order_index, is_published)
select (md5('nsa:module:' || m.course_no || ':' || m.module_no))::uuid,
       (md5('nsa:course:' || m.course_no))::uuid, m.title, '', m.module_no, false
from (values
  (1, 1, 'Markets and exchanges'), (1, 2, 'Instruments, companies and participants'), (1, 3, 'Getting started as a learner'),
  (2, 1, 'Brokerage accounts'), (2, 2, 'Using the platform and placing orders'), (2, 3, 'Portfolio records'),
  (3, 1, 'The business and its statements'), (3, 2, 'Ratios, health and valuation'), (3, 3, 'Practical company research'),
  (4, 1, 'Reading price charts'), (4, 2, 'Levels, patterns and volume'), (4, 3, 'Indicators'), (4, 4, 'Interpretation and practice'),
  (5, 1, 'Risk fundamentals'), (5, 2, 'Controlling risk'), (5, 3, 'The human side and journaling'), (5, 4, 'Your risk-management plan'),
  (6, 1, 'Analysis in practice'), (6, 2, 'Building the portfolio'), (6, 3, 'Documentation and presentation'),
  (7, 1, 'Preparing your project'), (7, 2, 'Submission and review')
) as m (course_no, module_no, title)
on conflict (id) do nothing;

insert into public.lessons (id, module_id, title, summary, lesson_kind, order_index, is_published)
select (md5('nsa:lesson:' || l.course_no || ':' || l.module_no || ':' || l.lesson_no))::uuid,
       (md5('nsa:module:' || l.course_no || ':' || l.module_no))::uuid,
       l.title, l.summary, l.lesson_kind, l.lesson_no, false
from (values
  (1, 1, 1, 'Introduction to financial markets', 'What a financial market is and why it exists.', 'video'),
  (1, 1, 2, 'The Nigerian stock market and the NGX', 'How the Nigerian Exchange Group is structured and what it lists.', 'video'),
  (1, 1, 3, 'US stock markets and exchanges', 'The major US exchanges and how they differ from the NGX.', 'video'),
  (1, 1, 4, 'How stock exchanges work', 'Listing, trading, clearing and the role of a stock exchange.', 'video'),
  (1, 2, 1, 'Equities and investment terminology', 'Shares, market capitalisation, dividends and the terms you will hear.', 'video'),
  (1, 2, 2, 'Understanding listed companies', 'Where to find reliable information about a listed company.', 'video'),
  (1, 2, 3, 'Market participants', 'Retail and institutional investors, brokers and regulators.', 'video'),
  (1, 3, 1, 'Investment basics and market risks', 'Return, risk, time horizon and the risks every investor faces.', 'video'),
  (1, 3, 2, 'How to approach learning and research', 'A repeatable process for studying a market or a company.', 'reading'),
  (1, 3, 3, 'Practical: explore Nigerian and US markets', 'Identify exchanges, explore listed companies and read basic stock information.', 'exercise'),
  (2, 1, 1, 'Understanding brokerage accounts', 'What a brokerage account does and what it does not.', 'video'),
  (2, 1, 2, 'Choosing a broker', 'Regulation, fees, markets offered and support.', 'video'),
  (2, 1, 3, 'Account-opening requirements', 'The documents and steps brokers typically ask for in Nigeria and the US.', 'video'),
  (2, 1, 4, 'Account security basics', 'Protecting your account: the academy never needs your password, PIN or OTP.', 'video'),
  (2, 2, 1, 'Reading a brokerage interface', 'Quotes, order tickets, positions and statements.', 'video'),
  (2, 2, 2, 'Understanding order types', 'Market and limit orders, and how a buy or sell instruction works.', 'video'),
  (2, 3, 1, 'Portfolio basics', 'Assets, allocation and why records matter.', 'video'),
  (2, 3, 2, 'Investment record keeping', 'Keeping an accurate journal of your own activity.', 'reading'),
  (2, 3, 3, 'Practical: account checklist and simulated first trade', 'Prepare an account-opening checklist and document a simulated trade.', 'exercise'),
  (3, 1, 1, 'Understanding business models', 'How a company makes money before looking at any ratio.', 'video'),
  (3, 1, 2, 'Company research process', 'Sources, questions and a repeatable research routine.', 'video'),
  (3, 1, 3, 'Revenue, expenses and earnings', 'The building blocks of profit.', 'video'),
  (3, 1, 4, 'Income statements', 'Reading revenue through to net income.', 'video'),
  (3, 1, 5, 'Balance sheets', 'Assets, liabilities and equity.', 'video'),
  (3, 1, 6, 'Cash-flow statements', 'Operating, investing and financing cash flow.', 'video'),
  (3, 2, 1, 'Profitability ratios', 'Margins, return on equity and return on assets.', 'video'),
  (3, 2, 2, 'Financial health', 'Liquidity and leverage signals.', 'video'),
  (3, 2, 3, 'Basic valuation concepts', 'Price relative to earnings, book value and sales.', 'video'),
  (3, 2, 4, 'Company comparison', 'Comparing two companies on consistent information.', 'video'),
  (3, 3, 1, 'Practical: research an NGX and a US company', 'Prepare and compare two fundamental analysis reports.', 'exercise'),
  (4, 1, 1, 'Understanding price charts', 'Line and candlestick charts, and timeframes.', 'video'),
  (4, 1, 2, 'Candlestick charts', 'What a single candle shows.', 'video'),
  (4, 1, 3, 'Open, high, low and close', 'The four prices behind every bar.', 'video'),
  (4, 1, 4, 'Market trends', 'Uptrends, downtrends and ranges.', 'video'),
  (4, 2, 1, 'Support and resistance', 'Price levels where demand or supply has previously appeared.', 'video'),
  (4, 2, 2, 'Chart patterns', 'Common patterns and their limitations.', 'video'),
  (4, 2, 3, 'Volume', 'Using volume as context, not a signal on its own.', 'video'),
  (4, 3, 1, 'Technical indicators', 'What an indicator is and is not.', 'video'),
  (4, 3, 2, 'Moving averages', 'Simple and exponential moving averages.', 'video'),
  (4, 3, 3, 'RSI', 'The relative strength index and overbought/oversold reading.', 'video'),
  (4, 4, 1, 'Chart interpretation', 'Putting candles, levels, volume and indicators together.', 'video'),
  (4, 4, 2, 'Practical: chart annotation exercise', 'Annotate trends and possible support and resistance on historical charts.', 'exercise'),
  (5, 1, 1, 'Understanding investment risk', 'The different kinds of risk in investing.', 'video'),
  (5, 1, 2, 'Risk and reward', 'Why higher potential return comes with higher potential loss.', 'video'),
  (5, 2, 1, 'Position sizing', 'How much of a portfolio to put in one position.', 'video'),
  (5, 2, 2, 'Diversification', 'Spreading exposure across positions and markets.', 'video'),
  (5, 2, 3, 'Portfolio allocation', 'Setting and keeping target allocations.', 'video'),
  (5, 2, 4, 'Capital preservation', 'Keeping losses recoverable.', 'video'),
  (5, 2, 5, 'Drawdown', 'Measuring peak-to-trough decline.', 'video'),
  (5, 3, 1, 'Risk tolerance', 'Matching your plan to your circumstances and temperament.', 'video'),
  (5, 3, 2, 'Investment psychology', 'Common behavioural mistakes and how to reduce them.', 'video'),
  (5, 3, 3, 'Trade journaling', 'Recording decisions, reasoning and outcomes.', 'video'),
  (5, 4, 1, 'Practical: your risk-management plan', 'Create and submit a basic risk-management plan.', 'exercise'),
  (6, 1, 1, 'Researching companies', 'Applying the full research process.', 'video'),
  (6, 1, 2, 'Analysing market information', 'Separating evidence from opinion.', 'video'),
  (6, 1, 3, 'Interpreting charts in context', 'Chart reading alongside fundamentals.', 'video'),
  (6, 1, 4, 'Developing investment reasoning', 'Writing a clear, testable rationale.', 'video'),
  (6, 2, 1, 'Building a portfolio plan', 'From ideas to a structured plan.', 'video'),
  (6, 2, 2, 'Explaining asset allocation', 'Justifying how capital is spread.', 'video'),
  (6, 2, 3, 'Documenting risks', 'Recording the risks you accept and how you manage them.', 'video'),
  (6, 3, 1, 'Maintaining a portfolio journal', 'An ongoing record of decisions and reviews.', 'reading'),
  (6, 3, 2, 'Presenting analysis to instructors', 'Structuring and delivering your analysis.', 'live'),
  (7, 1, 1, 'Capstone brief and assessment criteria', 'What the project must contain and how it is assessed.', 'reading'),
  (7, 1, 2, 'Investment research section', 'Documenting your company and market research.', 'exercise'),
  (7, 1, 3, 'Fundamental and technical analysis sections', 'Presenting both analyses of your chosen companies.', 'exercise'),
  (7, 1, 4, 'Portfolio construction and risk approach', 'Your allocation and the risk controls behind it.', 'exercise'),
  (7, 1, 5, 'Investment rationale and evidence', 'Why you made each decision, with supporting records.', 'exercise'),
  (7, 2, 1, 'Final presentation or written report', 'Assembling and submitting the complete project.', 'exercise'),
  (7, 2, 2, 'Instructor review and feedback', 'What to expect from review, and revision.', 'reading')
) as l (course_no, module_no, lesson_no, title, summary, lesson_kind)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Public website content
-- ---------------------------------------------------------------------------
insert into public.website_content (kind, title, category, summary, body, sort_order, status)
select t.* from (values
  ('curriculum_theme', 'NGX and US Stock Mastery', 'What you will gain',
   'Analyse and invest in Nigerian and global stocks.',
   'Learn how the Nigerian Exchange Group (NGX) and the major US markets work, how to read stock information, and how to research and compare listed companies in both markets.', 1, 'published'),
  ('curriculum_theme', 'Live Portfolio Setup', 'What you will gain',
   'Open your brokerage account and execute real trades under guidance.',
   'Work through brokerage account setup step by step, set up your own portfolio, keep a trade journal and get guided practice — using your own account with a regulated broker of your choice.', 2, 'published'),
  ('curriculum_theme', 'Practical Market Analysis', 'What you will gain',
   'Fundamental & Technical Analysis, Risk Management and Charting.',
   'Each of the four skills has its own lessons and practical work: read financial statements, annotate real price charts, and build a risk plan before you take a position.', 3, 'published'),
  ('curriculum_theme', 'Internship & Career Access', 'What you will gain',
   'Top graduates may apply for the Research Analyst Internship.',
   'Graduates who meet the academy''s selection criteria can apply for the Research Analyst Internship. Places are limited and selection is competitive, so a place is not guaranteed.', 4, 'published'),
  ('curriculum_theme', 'Verifiable Certificate', 'What you will gain',
   'Issued once your capstone portfolio project is approved.',
   'Complete the programme and have your capstone portfolio project approved to earn a certificate with a unique number that anyone can verify on this website.', 5, 'published'),
  ('faq', 'What is the Stock Market & Investment Bootcamp?', 'Programme',
   '',
   'A three-month, 100% online programme with two live sessions each week. It takes you from zero to your first live portfolio in 90 days, covering Nigerian and US stocks, brokerage and portfolio setup, fundamental and technical analysis, charting and risk management.', 1, 'published'),
  ('faq', 'What is the difference between Standard and Premium?', 'Packages',
   '',
   'Standard includes live online classes (two sessions weekly), structured learning materials, group discussions and practical education, access to the learning community, and a certificate on completion of the capstone portfolio project. Premium includes everything in Standard, plus 1-on-1 mentorship sessions, interactive live trading sessions, more practical guidance and personalised support.', 2, 'published'),
  ('faq', 'How do I earn the certificate?', 'Certificate',
   '',
   'The certificate is issued when you complete the programme and your capstone portfolio project is approved. It is linked to actual academic completion, not to payment alone.', 3, 'published'),
  ('faq', 'Do I need any experience to join?', 'Admission',
   '',
   'No. The programme starts from zero. You need a smartphone or computer with a reliable internet connection.', 4, 'published'),
  ('faq', 'Is this investment advice?', 'Safety',
   '',
   'No. NairaStock Academy provides education, not personalised investment recommendations or brokerage services. You trade only through your own account with a regulated provider, and the academy never asks for your brokerage password or moves your money.', 5, 'published'),
  ('article', 'Start with the business, not the ticker', 'Fundamental analysis',
   'A company name and a rising share price are not an investment thesis.',
   'Begin by understanding what the business does, how it earns revenue and what could weaken that business. Ratios only make sense once you can explain the business in plain language.', 1, 'published'),
  ('article', 'Make risk part of the plan', 'Risk management',
   'Define risk before considering a portfolio position.',
   'Before considering a position, define the amount of loss you can tolerate, how it fits with the rest of a portfolio and what evidence would change your view.', 2, 'published'),
  ('article', 'Read a chart with context', 'Technical analysis',
   'Historical price and volume help organise observations, but cannot guarantee future movement.',
   'Charts describe historical price and volume. They can help organise observations, but they do not explain every move or guarantee what happens next.', 3, 'published')
) as t (kind, title, category, summary, body, sort_order, status)
where not exists (
  select 1 from public.website_content w where w.kind = t.kind and w.title = t.title
);
