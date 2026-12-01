/**
 * Helpers for the Razorpay setup scripts: read/write .env, check a key pair against the live
 * Razorpay API, and describe what the keys can do. No secret is ever printed.
 */
const fs = require("fs");
const path = require("path");

const ENV_PATH = path.join(__dirname, "..", ".env");
const EXAMPLE_PATH = path.join(__dirname, "..", ".env.example");

function readEnvFile() {
  if (fs.existsSync(ENV_PATH)) return fs.readFileSync(ENV_PATH, "utf8");
  return null;
}

function parseEnv(text) {
  const values = {};
  for (const line of (text || "").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) values[match[1]] = match[2].trim();
  }
  return values;
}

function setEnvValue(text, key, value) {
  const pattern = new RegExp(`^${key}=.*$`, "m");
  if (pattern.test(text)) return text.replace(pattern, `${key}=${value}`);
  return `${text.replace(/\s*$/, "")}\n${key}=${value}\n`;
}

function ensureEnvFile() {
  if (fs.existsSync(ENV_PATH)) return readEnvFile();
  const template = fs.existsSync(EXAMPLE_PATH)
    ? fs.readFileSync(EXAMPLE_PATH, "utf8").replace(/^\[TEMPLATE\]\s*/, "")
    : "";
  fs.writeFileSync(ENV_PATH, template);
  return template;
}

function keyMode(keyId) {
  if (!keyId) return "unconfigured";
  if (keyId.startsWith("rzp_test_")) return "test";
  if (keyId.startsWith("rzp_live_")) return "live";
  return "unknown";
}

/**
 * Calls Razorpay's own API with the key pair. Only a 200 proves the credentials work; anything
 * else is reported as the exact failure.
 */
async function verifyKeys(keyId, keySecret) {
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  let response;
  try {
    response = await fetch("https://api.razorpay.com/v1/orders?count=1", {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return {
      ok: false,
      reason: timedOut ? "Razorpay did not respond in time." : "Could not reach api.razorpay.com.",
    };
  }

  if (response.status === 200) return { ok: true };
  if (response.status === 401) {
    return { ok: false, reason: "Razorpay rejected these keys (401). Check for a copied space or a partial key." };
  }
  let detail = "";
  try {
    const body = await response.json();
    detail = body?.error?.description || "";
  } catch {
    /* keep the status only */
  }
  return { ok: false, reason: `Razorpay returned ${response.status}${detail ? `: ${detail}` : "."}` };
}

module.exports = {
  ENV_PATH,
  readEnvFile,
  parseEnv,
  setEnvValue,
  ensureEnvFile,
  keyMode,
  verifyKeys,
};
