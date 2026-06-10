// db.js — Postgres connection + one-time table setup.
// Reads DATABASE_URL from the environment. Works both locally (docker-compose)
// and on DigitalOcean App Platform (which injects DATABASE_URL for you).
//
// The patients table stores each patient as a JSONB blob keyed by the same id
// Keino's front-end uses (e.g. "pt1"). Storing JSON keeps the data model flexible
// while you iterate on Keino — you can add fields in the UI without a DB migration.

const { Pool } = require("pg");

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error(
    "ERROR: DATABASE_URL is not set. " +
      "Locally, docker-compose sets it for you. On DigitalOcean, the App Platform " +
      "database binding sets it. See README.md."
  );
}

// DigitalOcean managed Postgres requires SSL; local docker Postgres does not.
const needsSSL =
  /sslmode=require/.test(connectionString || "") ||
  process.env.PGSSLMODE === "require";

const pool = new Pool({
  connectionString,
  ssl: needsSSL ? { rejectUnauthorized: false } : false,
});

async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS patients (
      id          TEXT PRIMARY KEY,
      data        JSONB NOT NULL,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Generic key-value store for module datasets (PA dashboard, messaging, …).
  // Each module's data is one JSONB blob under a key like "paData".
  await pool.query(`
    CREATE TABLE IF NOT EXISTS store (
      key         TEXT PRIMARY KEY,
      data        JSONB NOT NULL,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  console.log("Database schema is ready.");
}

module.exports = { pool, initSchema };
