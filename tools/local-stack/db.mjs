// Database loader shared by the local stack and the automated tests.
// Applies Supabase's auth-schema stub (tests only) followed by the real migrations,
// in order, to a PGlite instance — genuine PostgreSQL compiled to WebAssembly.
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
export const AUTH_STUB = path.join(ROOT, "supabase", "tests", "sql", "auth_stub.sql");

export async function readMigrations() {
  const names = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith(".sql")).sort();
  return Promise.all(
    names.map(async (name) => ({ name, sql: await readFile(path.join(MIGRATIONS_DIR, name), "utf8") })),
  );
}

/**
 * @param {{ dataDir?: string, only?: string[] }} [options]
 */
export async function createDatabase(options = {}) {
  const db = options.dataDir ? new PGlite(options.dataDir) : new PGlite();
  await db.exec(await readFile(AUTH_STUB, "utf8"));
  const migrations = await readMigrations();
  for (const migration of migrations) {
    if (options.only && !options.only.includes(migration.name)) continue;
    await db.exec(migration.sql);
  }
  return db;
}

export const ROLE = {
  anon: { claims: { role: "anon", iss: "local-stack" }, sqlRole: "anon" },
  authenticated: { claims: { role: "authenticated", iss: "local-stack" }, sqlRole: "authenticated" },
  service: { claims: { role: "service_role", iss: "local-stack" }, sqlRole: null },
};

/**
 * Runs `fn` inside one transaction with the caller's JWT claims and database role set,
 * exactly as PostgREST does for a request. With no role the connection stays the
 * owner/superuser, which is how the service role bypasses row security.
 */
export async function withClaims(db, { sub = null, role = "authenticated" } = {}, fn) {
  const profile = role === "authenticated" ? ROLE.authenticated : role === "anon" ? ROLE.anon : ROLE.service;
  const claims = { ...profile.claims, ...(sub ? { sub } : {}) };
  return db.transaction(async (tx) => {
    if (profile.sqlRole) await tx.exec(`set local role ${profile.sqlRole}`);
    await tx.exec(`set local request.jwt.claims = '${JSON.stringify(claims).replace(/'/g, "''")}'`);
    await tx.exec(`set local request.jwt.claim.role = '${claims.role}'`);
    if (sub) await tx.exec(`set local request.jwt.claim.sub = '${sub}'`);
    return fn(tx);
  });
}
