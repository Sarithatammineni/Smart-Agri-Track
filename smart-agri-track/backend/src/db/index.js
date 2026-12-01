/**
 * SQLite access layer built on Node's built-in `node:sqlite` module
 * (no native compilation required). Requires Node >= 22.13.
 *
 * The schema lives in ../migrations and is applied idempotently at startup.
 * All money is stored as integer paise; all timestamps are ISO-8601 UTC strings.
 */
const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const DEFAULT_DB_PATH = path.join(__dirname, "..", "..", "data", "agritrack.db");

let db = null;

function openDatabase(dbPath = process.env.DATABASE_PATH || DEFAULT_DB_PATH) {
  if (db) return db;

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

function migrate(database = openDatabase()) {
  const migrationsDir = path.join(__dirname, "..", "..", "migrations");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  database.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)"
  );
  const applied = new Set(
    database.prepare("SELECT name FROM schema_migrations").all().map((r) => r.name)
  );

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    database.exec("BEGIN");
    try {
      database.exec(sql);
      database
        .prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)")
        .run(file, new Date().toISOString());
      database.exec("COMMIT");
    } catch (err) {
      database.exec("ROLLBACK");
      throw new Error(`Migration ${file} failed: ${err.message}`);
    }
  }
  return database;
}

/** Run `fn` inside a transaction; rolls back on throw and rethrows. */
function transaction(fn, database = openDatabase()) {
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(database);
    database.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      database.exec("ROLLBACK");
    } catch {
      /* already rolled back */
    }
    throw err;
  }
}

function getDb() {
  return db || openDatabase();
}

function closeDatabase() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = { openDatabase, migrate, transaction, getDb, closeDatabase };
