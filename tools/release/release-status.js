#!/usr/bin/env node
/**
 * Asks the stores what they actually hold, instead of believing the CLI.
 *
 * Why this exists: on 2026-11-29 `eas build --auto-submit` printed
 * "Scheduled Android submission", then hung for five hours part-way through
 * the iOS submission without writing another line. The Android half had in
 * fact landed; the iOS half never uploaded. Nothing in the pipeline's own
 * output distinguished those two outcomes, and the process never exited to
 * report a failure.
 *
 * So this compares, per platform:
 *   - the newest finished build EAS produced, against
 *   - the builds App Store Connect / Google Play say they have.
 *
 * It is read-only. The one exception is on the Play side, where reading a
 * track requires an "edit" handle; this creates one and abandons it
 * immediately. An abandoned edit changes nothing and reserves no version
 * code.
 *
 * Credentials come from, in order: environment variables, a gitignored
 * .release-status.json at the repo root, then defaults read from eas.json.
 * A platform whose credentials are missing is skipped with a warning rather
 * than failing the run, so chaining this after a release never turns a good
 * release into a red one.
 */
const { execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const repoRoot = path.join(__dirname, "..", "..");
const mobileDir = path.join(repoRoot, "apps", "mobile");
const ASC_KEY_DIR = path.join(os.homedir(), ".appstoreconnect", "private_keys");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

const easConfig = readJson(path.join(mobileDir, "eas.json"));
const submitProfile = easConfig.submit?.production ?? {};

let localConfig = {};
try {
  localConfig = readJson(path.join(repoRoot, ".release-status.json"));
} catch {
  // Optional. Missing or malformed just means "fall back to env and eas.json".
}

// warnings  - nothing to check, or no credentials to check it with. Exit 0.
// unverified - we tried and could not reach the store. Never "passed". Exit 1.
// problems   - the store is genuinely missing a build we made. Exit 1.
const warnings = [];
const unverified = [];
const problems = [];

/* ---------------------------------------------------------------- helpers */

const base64url = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Retries on the transient codes both store APIs hand out under load (429,
 * 5xx). Without this a momentary 503 from Google would be reported as "could
 * not verify" and redden an otherwise good release.
 */
const httpJson = async (
  url,
  { headers = {}, method = "GET", body, attempts = 3 } = {},
) => {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const res = await fetch(url, { method, headers, body });
    const text = await res.text();
    if (res.ok) return text ? JSON.parse(text) : {};

    lastError = new Error(
      `${res.status} ${method} ${url}\n${text.slice(0, 500)}`,
    );
    const transient = res.status === 429 || res.status >= 500;
    if (!transient || attempt === attempts) break;
    await sleep(2000 * attempt);
  }
  throw lastError;
};

/**
 * The newest build EAS finished for a platform. Returns null when there is
 * none, or when the newest one is still building — there is nothing to
 * compare a store against yet in that case.
 */
const latestEasBuild = (platform) => {
  let raw;
  try {
    raw = execFileSync(
      "eas",
      [
        "build:list",
        "--platform",
        platform,
        "--limit",
        "1",
        "--json",
        "--non-interactive",
      ],
      { cwd: mobileDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
  } catch {
    warnings.push(
      `could not read the EAS build list for ${platform}. Is eas-cli on PATH and logged in?`,
    );
    return null;
  }

  const builds = JSON.parse(raw);
  if (!builds.length) {
    warnings.push(`EAS has no ${platform} builds.`);
    return null;
  }

  const build = builds[0];
  if (build.status !== "FINISHED") {
    warnings.push(
      `the newest EAS ${platform} build (${build.appVersion} ${build.appBuildVersion}) is ${build.status}, not FINISHED — nothing to verify yet.`,
    );
    return null;
  }
  return build;
};

/* ------------------------------------------------------- App Store Connect */

const resolveAscCredentials = () => {
  const keyId =
    process.env.ASC_KEY_ID ??
    localConfig.appStoreConnect?.keyId ??
    submitProfile.ios?.ascApiKeyId;
  const issuerId =
    process.env.ASC_ISSUER_ID ??
    localConfig.appStoreConnect?.issuerId ??
    submitProfile.ios?.ascApiKeyIssuerId;

  let keyPath =
    process.env.ASC_KEY_PATH ??
    localConfig.appStoreConnect?.keyPath ??
    submitProfile.ios?.ascApiKeyPath;
  if (!keyPath && keyId) {
    const guess = path.join(ASC_KEY_DIR, `AuthKey_${keyId}.p8`);
    if (fs.existsSync(guess)) keyPath = guess;
  }
  if (keyPath?.startsWith("~")) {
    keyPath = path.join(os.homedir(), keyPath.slice(1));
  }

  const ascAppId = process.env.ASC_APP_ID ?? submitProfile.ios?.ascAppId;

  const missing = [];
  if (!keyId) missing.push("key id");
  if (!issuerId) missing.push("issuer id");
  if (!keyPath) missing.push("private key path");
  if (!ascAppId) missing.push("ASC app id");
  if (missing.length) return { missing };
  if (!fs.existsSync(keyPath))
    return { missing: [`private key file at ${keyPath}`] };

  return { keyId, issuerId, keyPath, ascAppId };
};

const ascToken = ({ keyId, issuerId, keyPath }) => {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url({ alg: "ES256", kid: keyId, typ: "JWT" });
  const payload = base64url({
    iss: issuerId,
    iat: now,
    exp: now + 600,
    aud: "appstoreconnect-v1",
  });
  const signature = crypto
    .sign("sha256", Buffer.from(`${header}.${payload}`), {
      key: fs.readFileSync(keyPath, "utf8"),
      dsaEncoding: "ieee-p1363",
    })
    .toString("base64url");
  return `${header}.${payload}.${signature}`;
};

const checkIos = async () => {
  const build = latestEasBuild("ios");

  const credentials = resolveAscCredentials();
  if (credentials.missing) {
    warnings.push(
      `skipped the App Store Connect check — missing ${credentials.missing.join(", ")}.`,
    );
    return;
  }

  const token = ascToken(credentials);
  const response = await httpJson(
    `https://api.appstoreconnect.apple.com/v1/builds` +
      `?filter[app]=${credentials.ascAppId}&limit=10&sort=-uploadedDate` +
      `&fields[builds]=version,uploadedDate,processingState,expired`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const storeBuilds = response.data.map((item) => item.attributes);

  console.log("\nApp Store Connect");
  if (!storeBuilds.length) {
    console.log("  (no builds)");
  }
  for (const attributes of storeBuilds.slice(0, 4)) {
    const flags = attributes.expired ? " (expired)" : "";
    console.log(
      `  build ${String(attributes.version).padEnd(5)} ${attributes.processingState}${flags}  uploaded ${attributes.uploadedDate}`,
    );
  }

  if (!build) return;

  const match = storeBuilds.find(
    (attributes) => attributes.version === String(build.appBuildVersion),
  );
  if (!match) {
    problems.push(
      `iOS build ${build.appBuildVersion} (${build.appVersion}) finished on EAS but is NOT in App Store Connect. ` +
        `Submit it with: npm --prefix apps/mobile run submit:ios`,
    );
    return;
  }
  if (match.processingState === "PROCESSING") {
    console.log(
      `\n  → build ${build.appBuildVersion} has arrived and Apple is still processing it (usually 5-10 min).`,
    );
    return;
  }
  if (match.processingState !== "VALID") {
    problems.push(
      `iOS build ${build.appBuildVersion} reached App Store Connect but its state is ${match.processingState}, not VALID.`,
    );
    return;
  }
  console.log(
    `\n  ✓ iOS build ${build.appBuildVersion} (${build.appVersion}) is in App Store Connect and VALID.`,
  );
};

/* ------------------------------------------------------------ Google Play */

const resolvePlayCredentials = () => {
  const relativeKey = submitProfile.android?.serviceAccountKeyPath;
  const keyPath =
    process.env.PLAY_KEY_PATH ??
    localConfig.android?.keyPath ??
    (relativeKey ? path.join(mobileDir, relativeKey) : undefined);
  const packageName =
    process.env.TIWANI_ANDROID_PACKAGE ??
    localConfig.android?.package ??
    "com.tiwani.app";
  const track =
    process.env.PLAY_TRACK ?? submitProfile.android?.track ?? "internal";

  if (!keyPath) return { missing: ["service account key path"] };
  if (!fs.existsSync(keyPath))
    return { missing: [`service account key at ${keyPath}`] };
  return { keyPath, packageName, track };
};

const playToken = async (keyPath) => {
  const account = readJson(keyPath);
  const now = Math.floor(Date.now() / 1000);
  const header = base64url({ alg: "RS256", typ: "JWT" });
  const claims = base64url({
    iss: account.client_email,
    scope: "https://www.googleapis.com/auth/androidpublisher",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });
  const signature = crypto
    .sign("sha256", Buffer.from(`${header}.${claims}`), account.private_key)
    .toString("base64url");

  const response = await httpJson("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  if (!response.access_token)
    throw new Error("Google refused the service account assertion.");
  return response.access_token;
};

const checkAndroid = async () => {
  const build = latestEasBuild("android");

  const credentials = resolvePlayCredentials();
  if (credentials.missing) {
    warnings.push(
      `skipped the Google Play check — missing ${credentials.missing.join(", ")}.`,
    );
    return;
  }

  const token = await playToken(credentials.keyPath);
  const api = (method, suffix) =>
    httpJson(
      `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${credentials.packageName}${suffix}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: method === "POST" ? "{}" : undefined,
      },
    );

  // Reading a track needs an edit handle. Created, read, then abandoned.
  const edit = await api("POST", "/edits");
  let tracks;
  try {
    tracks = (await api("GET", `/edits/${edit.id}/tracks`)).tracks ?? [];
  } finally {
    await api("DELETE", `/edits/${edit.id}`);
  }

  console.log("\nGoogle Play");
  for (const track of tracks) {
    const releases = (track.releases ?? [])
      .map(
        (release) =>
          `${release.name ?? "(unnamed)"} [${release.status}] codes=${(release.versionCodes ?? []).join(",")}`,
      )
      .join(" | ");
    console.log(`  ${track.track.padEnd(11)} ${releases || "(no releases)"}`);
  }

  if (!build) return;

  const target = tracks.find((track) => track.track === credentials.track);
  const code = String(build.appBuildVersion);
  const onTrack = (target?.releases ?? []).some((release) =>
    (release.versionCodes ?? []).map(String).includes(code),
  );

  if (!onTrack) {
    problems.push(
      `Android version code ${code} (${build.appVersion}) finished on EAS but is NOT on the ${credentials.track} track. ` +
        `Submit it with: npm --prefix apps/mobile run submit:android`,
    );
    return;
  }
  console.log(
    `\n  ✓ Android version code ${code} (${build.appVersion}) is on the ${credentials.track} track.`,
  );
};

/* ------------------------------------------------------------------- main */

(async () => {
  console.log("Checking what the stores actually hold...");

  for (const [label, check] of [
    ["App Store Connect", checkIos],
    ["Google Play", checkAndroid],
  ]) {
    try {
      await check();
    } catch (error) {
      unverified.push(`${label}: ${error.message}`);
    }
  }

  if (warnings.length) {
    console.log("\nWarnings");
    for (const warning of warnings) console.log(`  - ${warning}`);
  }

  if (problems.length) {
    console.error("\nRelease status check FAILED");
    for (const problem of problems) console.error(`  - ${problem}`);
    console.error("");
    process.exit(1);
  }

  // Reaching a store and finding the build is the only thing that counts as
  // passing. An unreachable store is reported as unknown, never as fine.
  if (unverified.length) {
    console.error("\nRelease status COULD NOT BE VERIFIED");
    for (const entry of unverified) console.error(`  - ${entry}`);
    console.error(
      "\nThe release may well be fine — this says only that the store did not answer.\n",
    );
    process.exit(1);
  }

  console.log("\nRelease status check passed.");
})().catch((error) => {
  console.error(`\nRelease status check errored: ${error.message}`);
  process.exit(1);
});
