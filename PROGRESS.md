# NairaStock Academy — Development Progress

Last updated: 26 December 2026

This file is the honest running record of what exists, what has been tested, and what is not done.
Nothing is marked complete here unless a command or a test proved it in this session.

## Where the project stands

| Stage | State | Evidence |
| --- | --- | --- |
| M0 — Inspect the existing project, decide the architecture | Done | See "What existed before" below |
| M1 — Database: schema, row-level security, server functions, seed data | Done | `npx vitest run tests/sql` → **47 passed** across 8 suites |
| M1b — Server functions for storage, invites, certificates, market data | Done | Unit and local-stack tests cover contact, invitations, video links and certificate functions |
| Local development environment (`npm run dev` against real SQL) | Done | PGlite local stack starts on the same origin through Vite proxies |
| Application shell: sign-in, roles, routing, design system | Done | Public and signed-in role shells compile and expose role-aware navigation |
| Public website (Home, Programme, Packages, Curriculum, About, Contact, Register, Login) | Done | Public routes compile and the campaign homepage is data-backed |
| Student portal | Done | Dashboard, enrolment, learning, assignments, quizzes, discussions, portfolio and support routes are wired |
| CEO command centre and finance portal | Done | Role routes are implemented with live Supabase reads and protected actions |
| Live classroom and discussions | Done | Existing SQL and React workflows are wired; local/SQL tests pass |
| Mentorship, trading room, workspaces, portfolio, brokerage onboarding | Done | Premium, mentorship, portfolio and analysis routes are present |
| Capstone, certificates, internships, instructor portal | Done | Student completion and instructor routes are wired |
| Browser testing, deployment configuration, final documentation | In progress | Production build and 117 automated tests pass; hosted Supabase deployment remains external |

**The application cannot be used yet.** The database layer underneath it is built and tested; the
interface that talks to it is the next piece of work.

## What existed before this work

The repository began as a demonstration: a single-page React application (`src/App.tsx`) with a
FastAPI and SQLite backend (`backend/`), a public website page, and a content editor. It used a
shared demo password, invented market prices and sample data. It had never been committed to Git.

That code is still in the repository, untouched and still running its own 15 backend tests. It is
being **kept, not deleted**: the brand assets, colour tokens, logo components, content-model ideas and
video workflow are carried into the new application, and the old files move to `legacy/` as each is
replaced. The Python backend cannot run on the free hosting the project targets (Cloudflare Pages and
Supabase), which is the reason the data layer moves to Supabase.

## M1 — What was built

Ten migration files in `supabase/migrations/`, applied in order:

| File | Contents |
| --- | --- |
| `0001_identity.sql` | Profiles, roles, append-only audit log, notifications, CEO continuity |
| `0002_academy_catalogue.sql` | Programmes, cohorts, courses, modules, lessons, packages, promotions, enrolments, academy settings, public views |
| `0003_enrolment_finance.sql` | Applications, bank-transfer payments, verification, refunds, finance reporting |
| `0004_teaching.sql` | Live class sessions, attendance, room chat, questions, shared chart, mentorship, personalised support |
| `0005_assessments_community.sql` | Assignments, grading, quizzes with hidden answer keys, discussion channels, moderation |
| `0006_market_portfolio_career.sql` | Market datasets, research/chart/risk workspaces, record and simulated portfolios, brokerage guides, capstone, certificates, internships |
| `0007_videos.sql` | Lesson videos with server-side verification before publication, per-student progress |
| `0008_website_ops.sql` | Website content, announcements, market-data providers, scheduled publishing job |
| `0009_seed.sql` | Only what the flyer states: the bootcamp, Cohort 2, two packages, a draft promotion, seven learning blocks, website copy |
| `0010_actor_defaults.sql` | "Who did this" columns default to the signed-in user |

Current size: 64 tables, 8 public views, 129 access policies, 103 functions. Every table has row-level
security switched on (checked by `node tools/local-stack/check-schema.mjs`).

### What the seed data does and does not contain

- **Contains:** the Stock Market & Investment Bootcamp (3 months, 2 live sessions a week, 100% online),
  Cohort 2, Standard at ₦10,000 and Premium at ₦20,000 with the flyer's benefits, a **draft** 50% launch
  promotion, seven learning blocks with 69 lessons, five curriculum themes, five FAQs, three articles.
- **Does not contain:** any student, payment, revenue figure, certificate, internship partner, instructor
  biography, institutional achievement or market price. A test asserts these registries start empty.
- **Waiting on the CEO before it can be shown publicly:** the promotion partner mention, the enquiry
  phone number, the registration deadline (31 December — which year?), and the bank-transfer details.
  Each stays hidden from the public until the CEO confirms it in the command centre.

## M1 — How it was tested, and the limits of that

Docker, WSL and the Supabase command-line tools are not available on this machine, so the migrations
could not be run against a real Supabase project here. Instead they run on **PGlite** (a real
PostgreSQL engine compiled to WebAssembly) inside an emulator that reproduces how Supabase handles
signed-in users, row security and API errors. `supabase/tests/sql/auth_stub.sql` stands in for the
parts a hosted project already provides; it is never applied to a real project.

| Suite | Tests | Covers |
| --- | --- | --- |
| `tests/sql/identity.test.ts` | 11 | Sign-up always creates a student; only the CEO changes roles; last CEO protected; audit log |
| `tests/sql/catalogue.test.ts` | 8 | Flyer prices, promotion rules and overlaps, publish parent-first, drafts hidden, bank details gated |
| `tests/sql/enrolment.test.ts` | 6 | Apply → pay by transfer → finance verifies → enrolled; capacity, deadlines, refunds, finance reports |
| `tests/sql/learning.test.ts` | 6 | Grading, quizzes marked against hidden keys, moderation, mentorship booking, support routing |
| `tests/sql/classroom.test.ts` | 5 | Twice-weekly schedule, start/end/cancel, attendance from real presence, room controls, capacity |
| `tests/sql/career.test.ts` | 3 | Capstone approval, certificate eligibility and issuance, public verification, revocation, internships |
| `tests/sql/portfolio.test.ts` | 5 | Market-data honesty rules, simulated trading arithmetic, record portfolios, workspaces, brokerage guides |
| `tests/sql/videos.test.ts` | 3 | Verification before publication, scheduling, Premium-only videos, progress and lesson completion |

**Limit:** these tests prove the SQL logic under an emulator. Before launch the same migrations must be
applied to a real Supabase project and these behaviours re-checked there; small differences between
the emulator and the hosted service are possible.

### Defects the tests found and fixed

Writing the tests found real faults that would have reached production:

1. **Finance reports were readable by any signed-in user.** The revenue summary function had no role check.
2. **Any student could read any other student's portfolio value, attendance and grades** through three functions that took an id and trusted the caller.
3. **A student could delete a post a moderator had removed**, which also deleted the report against it.
4. **No discussion channel could be created**, even by the CEO: a helper the access rule depended on was never granted.
5. **Every mentorship update failed** (cancel, complete, write notes): a column the trigger needed did not exist.
6. **Reporting a post crashed** (reporting a whole thread worked).
7. **Scheduling an internship interview always failed.**
8. **Every simulated buy order failed** — the trade function was blocked by its own safety trigger.
9. **The "only verified uploads can be published" rule was switched off** by a null comparison, so any administrator could publish an unverified file or mark one ready.
10. **A Standard student could never complete a lesson containing a Premium-only video.**
11. Students could write their own review outcomes, scores and reviewer identity on four tables.
12. Room capacity was stored but never enforced.
13. Any signed-up person could open a simulated trading account without enrolling or paying.
14. Market datasets labelled "live" or "delayed" needed no source, link or date.

## Decisions taken

- **Hosting:** Supabase (free tier) for database, sign-in and server functions; Cloudflare Pages for the
  website; Cloudflare R2 for private video storage. Render is not used. No custom domain is required.
- **Payments:** manual bank transfer only, verified by the CEO or a Finance Officer against the bank
  statement. Uploading a receipt never marks a payment successful.
- **Market data:** there is no live price feed. Instructors publish labelled datasets (simulated,
  historical, delayed, live or instructor-provided), each stating its source, date and currency.
  Anything presented as real must record where it came from and how to check it.
- **Videos:** uploaded straight to private storage, checked by a server function, and served through
  short-lived links issued only to students entitled to watch. No transcoding is claimed.

## Next

M1b: the server functions (video upload and playback links, staff invites, certificate PDF, the
market-data adapter boundary) with their unit tests, then the local development environment so the
interface can be built against real SQL.

## Local integration check

The active tree includes migrations through 0013 and seven Edge Functions. The older M1b note above predates these files.
The existing suite passed 117 tests. Added private draft upload, verification, publish, unpublish and archive controls at /admin/videos. TypeScript and Vite builds passed after the edit. Local HTTP checks returned one programme, two cohorts, two packages and 69 curriculum rows. Anonymous access to courses was denied.
Remaining work includes editable management screens, video replacement and deletion, browser acceptance testing, hosted Supabase and R2 integration, CEO confirmation of the deadline year and public deployment. Local data is disposable.
Added catalogue editing for programmes, courses, modules, lessons, cohorts, existing packages and website content. All 118 automated tests passed including the new CEO draft hierarchy visibility test. Browser acceptance of the editor and hosted environment remains pending.
Two-portal release deployed on Cloudflare Pages and Supabase. Hosted SQL in supabase/release/two-portals.sql runs after 0013. 119 local tests passed. Production checks confirmed invitation-only registration, rejection of invalid setup details, and one pending main admin setup. External confirmations require an SMTP sender. No main admin has claimed access.
Added supplied About Us text, executive team announcement and all 11 named roles with the source poster. Admin can edit benefits and manage Cohort 1 entries under Cohort 1 & history. Archive source records and official social URLs outstanding. 122 tests passed before the executive section was added.
Shared sign-in release deployed to Cloudflare Pages and Supabase. 123 automated tests passed. Verified live first-login credential recognition, rejection of wrong credentials and unchanged owner address, and that the handover remains unclaimed. No permanent main admin activation attempted. Production About page contains five activities, vision, 11 executives and both social names.
Deployed deferred-activation.sql via Supabase migration defer_academy_activation_until_auth_metadata_available. Reproduced the failing insert/update sequence before fixing it. All 129 local tests and production build passed. Hosted rollback test checked main admin profile and invitation claim and preserved the pending handover. Permanent first sign-in remains untested.
