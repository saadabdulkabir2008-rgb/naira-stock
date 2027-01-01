# NairaStock Academy studio release

## 0 · Inspection
The existing React and Vite site has two authenticated areas. Supabase Auth supplies the identity and PostgreSQL holds enrolment and achievement records. Cloudflare Pages serves dist on the existing domain. The existing lesson uploader uses a private Supabase bucket. R2 helpers exist but Cloudflare returned 10042. The owner authorized existing private Supabase Storage for this release.

## 1 · Data and file permissions
Applied supabase/release/branding-studio.sql, studio-files.sql, original-references.sql and design-receipts.sql in that order. These add four RLS tables, authenticated and public lookup functions and access policies on academy-studio. No migration of lesson files or changes to the auth provider. Private original, preview, artwork and design keys use separate prefixes. The official record is the online verification response. User-controlled graphics are not independent proof of an award.

## 2–4 · Campaigns and design
Created src/components/Studio.tsx, artwork.ts, studioShared.tsx, src/qr.d.ts and src/styles/studio.css. Added qrcode to package.json and the lockfile. In Admin → Branding Studio, create a campaign, select an existing cohort, set dates in Lagos time, add artwork to templates and save. For personal recognitions, save first and approve individual students using their verified names. Save with Published checked. Share the campaign URL. No production campaign has been launched for real users.
Students choose a campaign, adjust a local portrait, confirm the name and generate a PNG. The design record and saved graphic are accessible to the student and admins. The raw photo stays in the browser. A bearer of the recognition link sees the identifying announcement fields. An unfinished upload does not count as completed. Share uses device support with a download or clipboard fallback.

## 5–6 · Originals and verification
Created src/components/Archive.tsx and modified src/pages/public/VerifyPage.tsx. Inventory in cohort1-inventory.csv is private and excluded by .gitignore along with certificates/ and temporary credentials. The 28 supplied JPEGs were downloaded after upload and compared with the original SHA-256 hashes. All matched. OCR returned the same printed number and 1 October 2026 for every original. The names require review. Do not use the printed number alone for verification.
In Admin → Cohort 1 certificates, compare each preview and original with the name, programme and issue date. Select the matching account, set Confirmed award and save. Students see linked awards in My certificates and can grant or withdraw public consent. Gallery publication also requires the admin gallery switch. Original downloads for public visitors require the download switch. Replacing metadata or files resets consent. Revocation is final. Archival PDFs download directly and need an image preview to be shown inline.

## 7–8 · Navigation
Modified src/App.tsx, main.tsx, lib/navigation.ts, components/adminGuide.ts, pages/admin/routes.tsx, pages/admin/AdminPages.tsx, pages/student/routes.tsx, pages/student/CompletionPages.tsx and pages/public/AboutPage.tsx. Existing role checks protect both dashboards. Public paths include /achievements, /verify, /campaign/:id and /recognition/:id.

## 9–10 · QA and deployment
Build passed. All 129 existing tests passed. Temporary student and admin sign-ins exercised approval, denied storage access, denial of unauthorized campaign writes and invalid template selection. A rollback-only database check covered consent, withdrawal, restricted downloads and revocation. No real certificate was published. Chrome checked the archive at 375 and 1366 pixels, generated a 2160 × 2160 PNG and opened its recognition page. Published via Wrangler to the existing Cloudflare Pages project. Manual review remains for transcription, account matching and authorization. Native sharing varies by device. Existing Vite bundle-size warning remains.

The final production check also opened the saved admin preview and downloaded a 2160 × 2700 portrait PNG with a working recognition page. Temporary test accounts and designs were removed.

## Certificate request release
The confirmed set of 28 originals was visually checked against the inventory, including the shared printed number and date. One OCR punctuation error was corrected. No account matches were assumed.
The migration in supabase/release/original-requests.sql adds private requests. Changes in Archive.tsx, CompletionPages.tsx, DashboardPage.tsx and adminGuide.ts link the gallery to student requests and admin review. No new login or dashboard was created. Students use My certificates. Admins independently check identity and award details in Cohort 1 certificates before confirming and linking a matching draft. Consent and publication are separate.
The rollback test checked student submission, owner-only visibility among students, rejection of student approval, admin linking and private defaults. Build and 129 existing tests passed. The Cohort 2 participation campaign remains a draft for academy review.
