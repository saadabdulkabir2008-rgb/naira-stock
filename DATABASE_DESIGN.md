# Database Design

PostgreSQL is the production and local model authority. Supabase Auth owns identities, Supabase Postgres owns domain records, and migrations in `supabase/migrations/` define tables, views, functions and Row Level Security. PGlite reproduces the SQL and access model on local development machines.

## Core entities

- Users and session tokens
- Programmes and cohorts
- Applications and enrolments
- Payments
- Lessons and assignments
- Submissions and assessments
- Virtual portfolios, holdings and orders
- Certificates
- Internship opportunities and applications
- Support tickets and notifications
- Audit logs
- CMS pages
- Courses, modules, categories and lesson videos
- Video assets, playback progress, views and upload attempts

## Constraints

Unique constraints protect enrolments, submissions, assessment results and internship applications. Foreign keys describe ownership. Demo records are fictional and local-only.

Existing SQLite databases receive additive compatibility columns for enrolment package access and lesson module/order. Video media bytes remain on the configured filesystem; the relational database only stores metadata and opaque storage keys.

## Production migration

Before production use: apply every migration to Supabase in order, configure Auth redirect URLs, deploy Edge Functions, provision private R2 storage, rotate secrets, and perform hosted integration verification.

