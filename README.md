# NairaStock Academy

A connected React, TypeScript and Supabase application for the Stock Market & Investment Bootcamp.

## Technology

- React 19, TypeScript and Vite
- Supabase Auth, Postgres, Row Level Security and Edge Functions
- PGlite-backed local development environment
- Cloudflare R2-ready private video storage

## Run locally

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`. The local environment is available at `127.0.0.1:54321` and generates fictional accounts and passwords every time it starts. Use only the terminal-provided credentials.

## Public and protected areas

- Public programme, packages, curriculum, about, contact, registration and certificate verification
- Student dashboard, payments, curriculum, lessons, live classes, discussions, assignments, quizzes, mentorship, portfolio, workspaces, capstone, certificates, career and support
- Instructor cohorts, gradebook, live sessions, mentorship, guidance, moderation and market data
- Finance payment verification, history and summary
- Support student requests and public website messages
- CEO/administrator command centre for students, staff, cohorts, curriculum, videos, packages, website content, market data, certificates, internships, audit and settings

## Build and test

```powershell
npm run build
npm test
```

The build and 117-test suite pass locally. Supabase migrations remain the production data authority.

## Video storage

The browser requests signed upload and playback operations; Edge Functions and the private storage adapter enforce access. Production use requires provisioned Cloudflare R2 credentials and deployed Supabase migrations/functions. The local adapter is for development only and does not transcode uploads.
