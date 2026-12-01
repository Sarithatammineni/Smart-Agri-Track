#!/usr/bin/env node
/**
 * Verifies that online payments are ready: keys present, accepted by Razorpay, and safe for the
 * current environment. Run from backend/:  npm run payments:check
 */
const { readEnvFile, parseEnv, keyMode, verifyKeys, ENV_PATH } = require("./razorpayKeys");

async function main() {
  const text = readEnvFile();
  if (!text) {
    console.log(`No .env found at ${ENV_PATH}.`);
    console.log("Run `npm run payments:setup` from the backend folder to create it and add keys.");
    process.exitCode = 1;
    return;
  }

  const env = parseEnv(text);
  const keyId = env.RAZORPAY_KEY_ID || "";
  const keySecret = env.RAZORPAY_KEY_SECRET || "";
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET || "";
  const mode = keyMode(keyId);

  console.log(`Config file : ${ENV_PATH}`);
  console.log(`Key id      : ${keyId ? `${keyId.slice(0, 12)}...` : "(missing)"}`);
  console.log(`Mode        : ${mode}`);
  console.log(`Webhook     : ${webhookSecret ? "secret set" : "secret missing (checkout verification still works; webhooks are ignored)"}`);

  if (!keyId || !keySecret) {
    console.log("");
    console.log("Payments are OFF. Add both values to backend/.env and run this check again:");
    console.log("  RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx");
    console.log("  RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxx");
    console.log("Get free test keys at https://dashboard.razorpay.com/app/keys (Test mode toggle).");
    console.log("Then restart the API so it reloads the environment.");
    process.exitCode = 1;
    return;
  }

  console.log("");
  console.log("Contacting api.razorpay.com to verify the key pair...");
  const result = await verifyKeys(keyId, keySecret);
  if (!result.ok) {
    console.log(`FAILED: ${result.reason}`);
    process.exitCode = 1;
    return;
  }

  console.log("OK: Razorpay accepted the key pair.");
  if (mode === "live") {
    console.log("WARNING: these are LIVE keys. Real money will be charged. Use rzp_test_ keys while developing.");
  } else if (mode === "unknown") {
    console.log("WARNING: the key id does not look like a Razorpay key (expected a rzp_test_ or rzp_live_ prefix).");
  } else {
    console.log("Test mode: no real money moves.");
  }
  console.log("Restart the API if you have not already, then reload the checkout page.");
}

main().catch((err) => {
  console.error("Unexpected error:", err.message);
  process.exitCode = 1;
});
