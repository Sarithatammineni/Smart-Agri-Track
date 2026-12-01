#!/usr/bin/env node
/**
 * Create or promote an administrator account.
 *
 * Usage:
 *   node scripts/create-admin.js <email> <password> ["Full Name"]
 *
 * Admin privileges can only be granted here (server-side), never through the API.
 */
const { openDatabase } = require("../src/db");
const { ensureAdmin } = require("../src/db/seed");

const [email, password, name] = process.argv.slice(2);

if (!email || !password) {
  console.error('Usage: node scripts/create-admin.js <email> <password> ["Full Name"]');
  process.exit(1);
}
if (password.length < 10) {
  console.error("Admin password must be at least 10 characters.");
  process.exit(1);
}

const db = openDatabase();
const result = ensureAdmin(db, { email, password, name: name || "Administrator" });
console.log(`${result.created ? "Created" : "Promoted"} admin account: ${result.email}`);
db.close();
