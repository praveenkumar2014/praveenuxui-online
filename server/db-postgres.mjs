/**
 * Optional PostgreSQL / Supabase connection helper for migrating off SQLite.
 * Install `pg` (`npm install pg`) and set `DATABASE_URL` in your environment.
 *
 * Schema:  psql "$DATABASE_URL" -f db/schema.sql
 * Seed:    psql "$DATABASE_URL" -f db/seed.sql
 */

export function isPostgresConfigured() {
  return Boolean(process.env.DATABASE_URL && /^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL));
}

export async function createPostgresPool() {
  if (!isPostgresConfigured()) {
    throw new Error("DATABASE_URL is not configured with a postgres:// connection string.");
  }
  const pg = await import("pg");
  const { Pool } = pg.default || pg;
  return new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
    max: 10,
  });
}
