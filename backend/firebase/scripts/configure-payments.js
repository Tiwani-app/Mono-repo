/**
 * Enables online payments for an organisation.
 *
 * `initiatePayment` (functions/src/payments.ts) reads
 * `organisations/{orgId}.paymentConfig` and refuses every payment until it
 * holds a currency and at least one enabled provider. Nothing else in the
 * repo writes that field, so this script is how an org goes live.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json \
 *     node scripts/configure-payments.js --providers=stripe --currency=USD \
 *       [--org=tiwani-org-v1] [--dry-run]
 *
 * Re-running is safe: it merges onto paymentConfig and leaves the Paystack FX
 * settings (buffer percent, manual rate) untouched.
 */
const VALID_PROVIDERS = ["stripe", "paystack"];
const DEFAULT_ORG_ID = "tiwani-org-v1";

// Accepts both "--flag=value" and "--flag value"; a flag with no value (or
// followed by another flag) is a boolean, e.g. --dry-run.
const parseArgs = (argv) => {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const match = /^--([^=]+)(?:=(.*))?$/.exec(token);
    if (!match) {
      throw new Error(`Unrecognised argument: ${token}`);
    }
    const [, key, inlineValue] = match;
    if (inlineValue !== undefined) {
      args[key] = inlineValue;
      continue;
    }
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      args[key] = next;
      index += 1;
    } else {
      args[key] = "true";
    }
  }
  return args;
};

const usage = () => {
  console.error(
    "Usage: node scripts/configure-payments.js --providers=stripe[,paystack] " +
      "--currency=USD [--org=tiwani-org-v1] [--dry-run]",
  );
  process.exit(1);
};

let args;
try {
  args = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  usage();
}

const orgId = args.org || DEFAULT_ORG_ID;
const dryRun = args["dry-run"] === "true";

if (!args.providers || !args.currency) {
  usage();
}

const enabledProviders = args.providers
  .split(",")
  .map((provider) => provider.trim().toLowerCase())
  .filter((provider) => provider.length > 0);

const unknown = enabledProviders.filter(
  (provider) => !VALID_PROVIDERS.includes(provider),
);
if (unknown.length > 0) {
  console.error(
    `Unsupported provider(s): ${unknown.join(", ")}. Valid: ${VALID_PROVIDERS.join(", ")}.`,
  );
  process.exit(1);
}
if (enabledProviders.length === 0) {
  console.error("At least one provider must be enabled.");
  process.exit(1);
}

const currency = args.currency.trim().toUpperCase();
if (!/^[A-Z]{3}$/.test(currency)) {
  console.error(`Currency must be a 3-letter ISO 4217 code, got "${args.currency}".`);
  process.exit(1);
}

// Required here, not at the top, so argument errors above report cleanly
// without needing backend/firebase/functions/node_modules installed.
const admin = require("../functions/node_modules/firebase-admin");

admin.initializeApp();
const db = admin.firestore();

const run = async () => {
  const orgRef = db.collection("organisations").doc(orgId);
  const orgSnapshot = await orgRef.get();
  if (!orgSnapshot.exists) {
    throw new Error(
      `Organisation ${orgId} does not exist. Run scripts/seed-admin.js first.`,
    );
  }

  const existing = orgSnapshot.data().paymentConfig || {};
  console.log(`Organisation: ${orgId}`);
  console.log("Current paymentConfig:", JSON.stringify(existing, null, 2));
  console.log(
    "New paymentConfig:",
    JSON.stringify({ ...existing, currency, enabledProviders }, null, 2),
  );

  if (enabledProviders.includes("paystack")) {
    if (currency === "NGN") {
      console.log(
        "\nPaystack enabled with an NGN ledger — no exchange rate is involved.",
      );
    } else {
      console.log(
        `\nPaystack enabled with a ${currency} ledger: checkout is priced from the` +
          " stored FX rate. The refreshFxRates job and the FX_PRIMARY_API_KEY /" +
          " FX_CROSSCHECK_API_KEY secrets must be live, and only USD_NGN is" +
          " maintained today (functions/src/fxRates.ts FX_PAIRS).",
      );
    }
  }

  if (dryRun) {
    console.log("\n--dry-run: nothing written.");
    return;
  }

  // Dot paths so the Paystack FX settings on paymentConfig survive.
  await orgRef.update({
    "paymentConfig.currency": currency,
    "paymentConfig.enabledProviders": enabledProviders,
  });
  console.log(`\nOnline payments enabled for ${orgId}: ${enabledProviders.join(", ")} in ${currency}.`);
};

run()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
