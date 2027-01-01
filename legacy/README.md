# Legacy demonstration (not the product)

This folder holds the **original demonstration** that existed in the repository before the
real application was built. It is kept for reference. It is **not deployed, not maintained
as part of the product, and must not be connected to real students or real money.**

It was a single-page React app with a FastAPI and SQLite backend, a shared demo password,
invented market prices and sample data.

## What is here

| Path | What it is |
| --- | --- |
| `backend/` | The FastAPI + SQLite API (15 tests, still passing) |
| `frontend-demo/` | The old `App.tsx` monolith, public page, API client, content editor and stylesheet |
| `data/` | The old demonstration database file |
| `DEMO_GUIDE.md` | The old guide to that demonstration |

## What was carried forward

- The brand: logo and mark in `public/brand/`, and `src/components/BrandLogo.tsx`.
- The design tokens (navy, royal blue, gold, spacing, type scale) — now in `src/styles/tokens.css`.
- The ideas behind the content editor and the video workflow — rebuilt on the new database.

## Why it was replaced

The Python backend cannot run on the hosting the academy chose (Supabase and Cloudflare Pages),
and a shared demo password with invented data is not something real students can be enrolled on.

## Running the old backend (only if you need to look at it)

```bash
../../.venv/Scripts/python -m pytest tests      # from inside legacy/backend
../../.venv/Scripts/python run.py               # serves the old API on port 8000
```

The old frontend files are not wired into the build. They are kept as they were.
