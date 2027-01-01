// Applies every migration to a fresh PGlite database and prints table, policy and
// function counts. Usage: node tools/local-stack/check-schema.mjs
import { createDatabase } from "./db.mjs";

const started = Date.now();
try {
  const db = await createDatabase();
  const tables = (await db.query("select tablename from pg_tables where schemaname = 'public' order by 1")).rows.map((r) => r.tablename);
  const views = (await db.query("select viewname from pg_views where schemaname = 'public' order by 1")).rows.map((r) => r.viewname);
  const policies = (await db.query("select count(*)::int as n from pg_policies where schemaname = 'public'")).rows[0].n;
  const functions = (await db.query("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'")).rows[0].n;
  const noRls = (await db.query("select tablename from pg_tables t join pg_class c on c.relname = t.tablename left join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.schemaname where t.schemaname = 'public' and not c.relrowsecurity")).rows.map((r) => r.tablename);
  console.log(`migrations applied in ${Date.now() - started}ms`);
  console.log(`tables (${tables.length}): ${tables.join(", ")}`);
  console.log(`views (${views.length}): ${views.join(", ")}`);
  console.log(`policies: ${policies}   functions: ${functions}`);
  console.log(`tables WITHOUT row security: ${noRls.length ? noRls.join(", ") : "none"}`);
  await db.close();
} catch (error) {
  console.error("MIGRATION FAILED");
  console.error(error.message);
  console.error((error.position || error.position) && error.query ? error.query.slice(Math.max(0, Number(error.position) - 220), Number(error.position) + 80) : "");
  process.exit(1);
}
