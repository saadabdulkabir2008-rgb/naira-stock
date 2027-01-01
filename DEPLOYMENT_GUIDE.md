# Deployment guide

The active website uses React and Vite. The Python and SQLite demo in legacy/ is separate.

## Local verification

Run npm ci, npm test and npm run build. Run npm run dev for the disposable local stack. Its data resets at startup. Never publish that server or its generated accounts.

## Production release gates

1. Link the intended Supabase project. Back up existing data and compare migration history before applying pending supabase/migrations files in order. Check the public catalogue views and role policies on staging.
2. Configure the private R2 bucket and allow PUT with Content-Type from the exact website origin. Store R2 credentials and server settings from .env.example only in server secrets. Configure Auth redirect URLs and email delivery.
3. Deploy the functions in supabase/functions. Check anonymous contact access and authenticated role checks. Verify a real MP4 upload, server validation, publication and restricted playback before opening enrolment.
4. Configure Cloudflare Pages with npm run build and output directory dist. Only VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY belong in frontend configuration. A successful compilation alone does not establish a working connection.
5. For initial admin activation, apply `supabase/release/two-portals.sql` followed by `supabase/release/shared-login.sql` after the base migrations. Deploy `activate-account` with the service-role key configured only as an Edge Function secret and set `WEBSITE_ORIGIN` to the exact Cloudflare Pages origin. Check the function logs if Auth rejects account creation; the browser now distinguishes an already-registered email from a missing database trigger or server configuration.
6. Follow ADMIN_SETUP.md for the two-portal release and configure external email delivery. Confirm the registration year, contact information, offers and payment details with the CEO. Test all roles and deep links on the hosted origin before launch.

The public site runs on Cloudflare Pages. See PROGRESS.md for pending acceptance checks.

