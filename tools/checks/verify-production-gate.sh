#!/usr/bin/env sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"

fail() {
  echo "Production-gate check failed: $*" >&2
  exit 1
}

require_file() {
  if [ ! -f "$ROOT/$1" ]; then
    fail "missing file: $1"
  fi
}

require_dir() {
  if [ ! -d "$ROOT/$1" ]; then
    fail "missing directory: $1"
  fi
}

require_no_debug_logs() {
  dir="$ROOT/$1"
  if [ ! -d "$dir" ]; then
    fail "missing directory: $1"
  fi

  found="$(
    find "$dir" -maxdepth 1 -type f \( -name 'firebase-debug.log' -o -name 'firestore-debug.log' -o -name '*-debug.log' \) -print
  )"

  if [ -n "$found" ]; then
    echo "$found" >&2
    fail "$1 contains generated Firebase debug logs"
  fi
}

require_file "package.json"
require_file "apps/mobile/package.json"
require_file "apps/mobile/eas.json"
require_file "apps/mobile/app.config.js"
require_file "backend/firebase/.firebaserc"
require_file "backend/firebase/firebase.json"
require_file "backend/firebase/firestore.rules"
require_file "backend/firebase/firestore.indexes.json"
require_file "backend/firebase/storage.rules"
require_file "backend/firebase/functions/package.json"
require_file "backend/firebase/functions/src/index.ts"
require_dir "backend/firebase/functions/src"
require_dir "apps/mobile/src"

require_no_debug_logs "backend/firebase"

# Private env files, signing keys and native Firebase config may exist in the
# working tree, but every one of them must be ignored by Git so it can never be
# committed. Signing material is here because an App Store Connect .p8 is
# downloadable exactly once and grants API access to the whole Apple team.
# Both finds feed one filter, or files the first one lists would be reported
# as violations without ever being checked against .gitignore.
unignored="$(
  {
    find "$ROOT" -maxdepth 1 -type f \
      \( -name '*.p8' -o -name '*.cer' -o -name '*.mobileprovision' \
         -o -name '*.keystore' -o -name '*.jks' \
         -o -name 'service-account*.json' -o -name 'credentials.json' \
         -o -name '*adminsdk*.json' \
         -o \( -name '.env*' ! -name '.env.example' \) \)
    find "$ROOT/apps" "$ROOT/backend" -type f \
      \( \( -name '.env*' ! -name '.env.example' \) \
         -o -name 'GoogleService-Info.plist' \
         -o -name 'google-services.json' \
         -o -name '*.p8' -o -name '*.cer' -o -name '*.mobileprovision' \
         -o -name '*.keystore' -o -name '*.jks' \
         -o -name 'service-account*.json' -o -name 'credentials.json' \
         -o -name '*adminsdk*.json' \) \
      -not -path '*/node_modules/*' -not -path '*/Pods/*'
  } |
    while IFS= read -r f; do
      rel="${f#"$ROOT"/}"
      git -C "$ROOT" check-ignore -q "$rel" || printf '%s\n' "$rel"
    done
)"
if [ -n "$unignored" ]; then
  echo "$unignored" >&2
  fail "secret/native config files above are not gitignored"
fi

node - "$ROOT" <<'NODE'
const fs = require('fs');
const path = require('path');

const root = process.argv[2];

const fail = (message) => {
  console.error(`Production-gate check failed: ${message}`);
  process.exit(1);
};

const readJson = (relativePath) => {
  const filePath = path.join(root, relativePath);
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    fail(`${relativePath} is not valid JSON: ${error.message}`);
  }
};

const assert = (condition, message) => {
  if (!condition) {
    fail(message);
  }
};

const rootPackage = readJson('package.json');
const mobilePackage = readJson('apps/mobile/package.json');
const functionsPackage = readJson('backend/firebase/functions/package.json');
const firebaseConfig = readJson('backend/firebase/firebase.json');
const firebaseRc = readJson('backend/firebase/.firebaserc');
const easConfig = readJson('apps/mobile/eas.json');

assert(rootPackage.private === true, 'root package.json must remain private');
// No "workspaces" field on purpose: installs are per-package, and a declared
// workspace root makes Expo/Metro look for a root node_modules that never
// exists here.
assert(
  rootPackage.workspaces === undefined,
  'root package.json must not declare npm workspaces (per-package installs)',
);
assert(
  rootPackage.scripts?.['verify'] &&
    rootPackage.scripts?.['mobile:typecheck'] &&
    rootPackage.scripts?.['functions:build'],
  'root package.json must expose canonical verification scripts',
);

assert(firebaseRc.projects?.default === 'tiwani-backend', '.firebaserc default project must be tiwani-backend');
assert(firebaseRc.projects?.production === 'tiwani-backend', '.firebaserc production project must be tiwani-backend');
assert(firebaseConfig.functions?.source === 'functions', 'backend/firebase functions.source must be functions');
assert(firebaseConfig.functions?.runtime === 'nodejs22', 'backend/firebase functions.runtime must be nodejs22');
assert(firebaseConfig.firestore?.rules === 'firestore.rules', 'backend/firebase Firestore rules path is wrong');
assert(firebaseConfig.storage?.rules === 'storage.rules', 'backend/firebase Storage rules path is wrong');

assert(functionsPackage.engines?.node === '22', 'Cloud Functions package must target Node 22');
assert(functionsPackage.scripts?.build === 'tsc', 'Cloud Functions build script must run tsc');
assert(functionsPackage.scripts?.test, 'Cloud Functions test script is required');

assert(mobilePackage.name === 'tiwani', 'mobile package name must remain tiwani');
assert(mobilePackage.scripts?.functions === undefined, 'mobile package should not expose an ambiguous functions script');
assert(
  mobilePackage.scripts?.['functions:build']?.includes('../../backend/firebase/functions'),
  'mobile functions:build must point at backend/firebase/functions',
);
assert(
  mobilePackage.scripts?.['test:rules:emulator']?.includes('../../backend/firebase'),
  'mobile rules emulator script must run from backend/firebase',
);
// The emulator drops *-debug.log into backend/firebase, which require_no_debug_logs
// above then rejects. Without this cleanup `npm run verify` fails on a file its
// own previous step created, and no release can ever get past the gate.
assert(
  mobilePackage.scripts?.['test:rules:emulator']?.includes('rm -f firebase-debug.log'),
  'the rules emulator script must delete the debug logs it generates, or verify fails on its own output',
);

const productionCandidate = easConfig.build?.productionCandidate;
const production = easConfig.build?.production;
assert(productionCandidate?.env?.EXPO_PUBLIC_APP_ENV === 'production', 'productionCandidate must use production app env');
assert(production?.env?.EXPO_PUBLIC_APP_ENV === 'production', 'production must use production app env');
assert(easConfig.submit?.production?.ios?.ascAppId === '6785173850', 'EAS submit ascAppId must be Tiwani app id');

// `--auto-submit` uploads straight to both stores once a build finishes, so a
// half-configured submit profile is only discovered after the build minutes
// have been spent. The Play key file itself is gitignored and machine-local,
// so its presence is checked by tools/release/preflight-eas.js instead.
const androidSubmit = easConfig.submit?.production?.android;
assert(
  androidSubmit?.serviceAccountKeyPath,
  'EAS submit android profile needs serviceAccountKeyPath for --auto-submit',
);
assert(
  ['internal', 'alpha', 'beta', 'production'].includes(androidSubmit?.track),
  `EAS submit android track must be a real Play track, got ${JSON.stringify(androidSubmit?.track)}`,
);
assert(
  rootPackage.scripts?.release?.includes('verify'),
  'the root release script must run verify before shipping to the stores',
);
assert(
  fs.existsSync(path.join(root, 'tools/release/preflight-eas.js')),
  'tools/release/preflight-eas.js is missing; npm run ship would fail at its first step',
);

// A store build must never pin a test-mode Stripe key: the payment sheet would
// succeed and the ledger would be credited while no money moved. The live key
// is supplied by the EAS project environment, so these profiles should either
// leave it unset or pin a pk_live_ key.
for (const profile of ['production', 'productionCandidate']) {
  const key = easConfig.build?.[profile]?.env?.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  assert(
    key === undefined || key.startsWith('pk_live_'),
    `eas.json ${profile} profile pins a non-live Stripe publishable key; leave it unset so the EAS project environment supplies pk_live_...`,
  );
  assert(
    easConfig.build?.[profile]?.env?.TIWANI_ALLOW_TEST_STRIPE_KEY === undefined,
    `eas.json ${profile} profile must not set TIWANI_ALLOW_TEST_STRIPE_KEY (that opt-out is for internal builds only)`,
  );
}

// The app.config.js guard itself: a production build must refuse a test or
// missing Stripe key, and must still work for development and for an internal
// build that opts out. Run it the way EAS does — require the config with the
// profile's env vars set — rather than re-implementing the rule here.
//
// EAS_BUILD=true puts the config on the build worker, where the guard is
// authoritative and throws. TIWANI_NO_DOTENV=true stops the developer's real
// .env leaking into these cases and quietly satisfying them.
const { execFileSync } = require('child_process');
const appConfigPath = path.join(root, 'apps/mobile/app.config.js');

const loadAppConfig = (vars) => {
  try {
    const stdout = execFileSync(
      process.execPath,
      ['-e', `require(${JSON.stringify(appConfigPath)})`],
      {
        env: { PATH: process.env.PATH || '', TIWANI_NO_DOTENV: 'true', ...vars },
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );
    return { ok: true, stderr: String(stdout || '') };
  } catch (error) {
    return { ok: false, stderr: String(error.stderr || '') };
  }
};

const expectBuildRefused = (label, vars, pattern) => {
  const result = loadAppConfig(vars);
  assert(!result.ok, `app.config.js should refuse a production build ${label}`);
  assert(
    pattern.test(result.stderr),
    `app.config.js refused a production build ${label}, but not for the expected reason: ${result.stderr.trim()}`,
  );
};

const expectBuildAllowed = (label, vars) => {
  const result = loadAppConfig(vars);
  assert(result.ok, `app.config.js should allow a build ${label}: ${result.stderr.trim()}`);
};

expectBuildRefused(
  'with no Stripe publishable key',
  { EXPO_PUBLIC_APP_ENV: 'production', EAS_BUILD: 'true' },
  /is not set/,
);
expectBuildRefused(
  'with a test Stripe publishable key',
  {
    EXPO_PUBLIC_APP_ENV: 'production',
    EAS_BUILD: 'true',
    EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_x',
  },
  /not a live key/,
);
expectBuildAllowed('with a live Stripe publishable key', {
  EXPO_PUBLIC_APP_ENV: 'production',
  EAS_BUILD: 'true',
  EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_live_x',
});
expectBuildAllowed('for an internal test-mode build that opts out', {
  EXPO_PUBLIC_APP_ENV: 'production',
  EAS_BUILD: 'true',
  TIWANI_ALLOW_TEST_STRIPE_KEY: 'true',
  EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_x',
});
expectBuildAllowed('for development', { EXPO_PUBLIC_APP_ENV: 'development' });

// Off the worker the same problem must be reported, not thrown, or every
// local `eas` command breaks on a key the CLI was never given.
const offWorker = loadAppConfig({ EXPO_PUBLIC_APP_ENV: 'production' });
assert(
  offWorker.ok,
  `app.config.js must not throw outside an EAS build worker: ${offWorker.stderr.trim()}`,
);

// The .env fallback must fill in only what is unset, or a real environment
// variable could be silently overridden by a stale local file.
const dotEnvPath = path.join(root, 'apps/mobile/.env');
if (fs.existsSync(dotEnvPath)) {
  const withDotEnv = execFileSync(
    process.execPath,
    ['-p', `require(${JSON.stringify(appConfigPath)}) && process.env.EXPO_PUBLIC_APP_ENV`],
    {
      env: { PATH: process.env.PATH || '', EXPO_PUBLIC_APP_ENV: 'sentinel-wins' },
      encoding: 'utf8',
    },
  ).trim();
  assert(
    withDotEnv === 'sentinel-wins',
    `the .env fallback overrode a real environment variable (got ${withDotEnv})`,
  );
}

// Apple Pay is invisible when it breaks: the sheet simply shows card entry and
// no wallet, with no error anywhere. The chain is app.config.js -> the Stripe
// expo plugin -> the iOS entitlement, plus the env var the runtime gates the
// sheet's applePay block on. Assert the whole chain rather than any one link.
const appConfig = require(appConfigPath);
const stripePlugin = (appConfig.expo?.plugins ?? []).find(
  (entry) => Array.isArray(entry) && entry[0] === '@stripe/stripe-react-native',
);
assert(
  stripePlugin,
  'app.config.js must configure the @stripe/stripe-react-native plugin',
);
const merchantIdentifier = stripePlugin[1]?.merchantIdentifier;
assert(
  typeof merchantIdentifier === 'string' &&
    merchantIdentifier.startsWith('merchant.'),
  `Stripe plugin merchantIdentifier must be an Apple merchant id (merchant.*), got ${JSON.stringify(merchantIdentifier)}`,
);
assert(
  stripePlugin[1]?.enableGooglePay === true,
  'Stripe plugin must set enableGooglePay so the Android wallet metadata is written',
);

const { setApplePayEntitlement } = require(
  path.join(root, 'apps/mobile/node_modules/@stripe/stripe-react-native/lib/commonjs/plugin/withStripe.js'),
);
const entitlements = setApplePayEntitlement(merchantIdentifier, {});
assert(
  (entitlements['com.apple.developer.in-app-payments'] ?? []).includes(
    merchantIdentifier,
  ),
  'the Stripe plugin no longer writes the com.apple.developer.in-app-payments entitlement; Apple Pay would silently vanish from the sheet',
);

// useStripePaymentSheet only passes an `applePay` block when this is set, so a
// store build without it ships with the wallet quietly missing.
for (const profile of ['production', 'productionCandidate']) {
  assert(
    easConfig.build?.[profile]?.env?.EXPO_PUBLIC_STRIPE_MERCHANT_IDENTIFIER ===
      merchantIdentifier,
    `eas.json ${profile} profile must set EXPO_PUBLIC_STRIPE_MERCHANT_IDENTIFIER to ${merchantIdentifier} or Apple Pay will not appear in the payment sheet`,
  );
  assert(
    easConfig.build?.[profile]?.env?.EXPO_PUBLIC_STRIPE_MERCHANT_COUNTRY_CODE,
    `eas.json ${profile} profile must set EXPO_PUBLIC_STRIPE_MERCHANT_COUNTRY_CODE`,
  );
}
NODE

# Firestore refuses an un-indexed ordered query in production, while the
# emulator creates indexes on demand - so this gap is invisible to every local
# test and surfaces only when a real member opens the screen.
node "$(dirname "$0")/verify-firestore-indexes.js" || exit 1

echo "Static production-gate checks passed."
