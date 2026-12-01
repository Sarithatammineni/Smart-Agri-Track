#!/usr/bin/env node
/**
 * Interactive setup for Razorpay test-mode payments.
 *
 *   cd backend
 *   npm run payments:setup
 *
 * It never prints the secret back, verifies the pair against Razorpay before saving, and keeps the
 * rest of backend/.env untouched.
 */
const readline = require("readline");
const fs = require("fs");
const {
  ensureEnvFile,
  setEnvValue,
  parseEnv,
  readEnvFile,
  keyMode,
  verifyKeys,
  ENV_PATH,
} = require("./razorpayKeys");

const interactive = Boolean(process.stdin.isTTY);
// When stdin is piped (scripts, CI), read every line up front: a readline interface would swallow
// the remaining buffered lines on its first question.
const pipedLines = interactive ? null : fs.readFileSync(0, "utf8").split(/\r?\n/);

const rl = interactive
  ? readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  : null;

let masking = false;
if (rl) {
  const writeToOutput = rl._writeToOutput ? rl._writeToOutput.bind(rl) : null;
  rl._writeToOutput = (text) => {
    if (masking) {
      // Show nothing while a secret is typed, only the newline when Enter is pressed.
      if (text.includes("\n")) rl.output.write("\n");
      return;
    }
    if (writeToOutput) writeToOutput(text);
    else rl.output.write(text);
  };
}

function ask(question, { hide = false } = {}) {
  if (!interactive) {
    const answer = pipedLines.shift() || "";
    process.stdout.write(question + (hide ? "(hidden)" : answer) + "\n");
    return Promise.resolve(answer.trim());
  }
  return new Promise((resolve) => {
    if (hide) process.stdout.write(question);
    masking = hide;
    rl.question(hide ? "" : question, (answer) => {
      masking = false;
      resolve(answer.trim());
    });
  });
}

async function main() {
  console.log("Razorpay test-mode setup for Smart Agri Track");
  console.log("Get free test keys from https://dashboard.razorpay.com/app/keys");
  console.log("(sign in, keep the Test mode toggle on, then click Generate Test Key).");
  console.log("");

  const existing = fs.existsSync(ENV_PATH) ? parseEnv(readEnvFile()) : {};
  if (existing.RAZORPAY_KEY_ID && existing.RAZORPAY_KEY_SECRET) {
    const keep = await ask(
      `Keys already exist (${existing.RAZORPAY_KEY_ID.slice(0, 12)}...). Replace them? [y/N] `
    );
    if (!/^y(es)?$/i.test(keep)) {
      console.log("Leaving the existing keys in place.");
      return;
    }
  }

  const keyId = await ask("RAZORPAY_KEY_ID (starts with rzp_test_): ");
  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) {
    console.log("That does not look like a Razorpay key id. Aborting without writing anything.");
    process.exitCode = 1;
    return;
  }

  const keySecret = await ask("RAZORPAY_KEY_SECRET (hidden, paste and press Enter): ", { hide: true });
  if (keySecret.length < 16) {
    console.log("The key secret looks too short. Aborting without writing anything.");
    process.exitCode = 1;
    return;
  }

  if (keyMode(keyId) === "live") {
    const confirmed = await ask("These are LIVE keys and will charge real money. Continue? [y/N] ");
    if (!/^y(es)?$/i.test(confirmed)) {
      console.log("Aborted. Use rzp_test_ keys for development.");
      return;
    }
  }

  console.log("Verifying with Razorpay...");
  const result = await verifyKeys(keyId, keySecret);
  if (!result.ok) {
    console.log(`Setup failed: ${result.reason}`);
    console.log("Nothing was written. Check the key pair and try again.");
    process.exitCode = 1;
    return;
  }

  let text = ensureEnvFile();
  text = setEnvValue(text, "RAZORPAY_KEY_ID", keyId);
  text = setEnvValue(text, "RAZORPAY_KEY_SECRET", keySecret);
  fs.writeFileSync(ENV_PATH, text);

  console.log("");
  console.log(`Saved to backend/.env (${keyMode(keyId)} mode). The secret was not echoed.`);
  console.log("Restart the API to load it:");
  console.log("  cd backend && npm run dev");
  console.log("Then run `npm run payments:check` any time to confirm the configuration.");
  console.log("");
  console.log("Optional: set RAZORPAY_WEBHOOK_SECRET to match the webhook you create at");
  console.log("https://dashboard.razorpay.com/app/webhooks so delayed payments reconcile automatically.");
}

main()
  .catch((err) => {
    console.error("Unexpected error:", err.message);
    process.exitCode = 1;
  })
  .finally(() => {
    if (rl) rl.close();
  });
