#!/usr/bin/env node
/**
 * Checks the things that silently waste a release before `eas build` is worth
 * starting: the wrong CLI, a logged-out session, a missing Play key.
 *
 * The CLI version check exists because eas-cli is installed globally under
 * nvm here, which only `.zshrc` loads. Run a release from bash and you get a
 * different, much older binary from /usr/local/bin without noticing.
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const MINIMUM_EAS_MAJOR = 27;
const mobileDir = path.join(__dirname, "..", "..", "apps", "mobile");

const fail = (message, remedy) => {
  console.error(`\nRelease preflight failed: ${message}`);
  if (remedy) {
    console.error(`\n  ${remedy}\n`);
  }
  process.exit(1);
};

const run = (command, args) =>
  execFileSync(command, args, { cwd: mobileDir, encoding: "utf8" }).trim();

let versionOutput;
try {
  versionOutput = run("eas", ["--version"]);
} catch {
  fail(
    "`eas` is not on PATH.",
    "npm install -g eas-cli   (or use the full path to your nvm install)",
  );
}

const match = /eas-cli\/(\d+)\.(\d+)\.(\d+)/.exec(versionOutput);
if (!match) {
  fail(`could not read the eas-cli version from: ${versionOutput}`);
}
const major = Number(match[1]);
if (major < MINIMUM_EAS_MAJOR) {
  fail(
    `eas-cli ${match[0].split("/")[1]} is too old (need ${MINIMUM_EAS_MAJOR}+).`,
    "You are probably in bash, which does not load nvm. Use zsh, or run:\n" +
      "  export PATH=\"$HOME/.nvm/versions/node/v$(cat apps/mobile/.nvmrc)/bin:$PATH\"\n" +
      "  (nvm's directory carries a leading v that .nvmrc does not)",
  );
}

try {
  const who = run("eas", ["whoami"]);
  console.log(`eas-cli ${match[0].split("/")[1]} · ${who.split("\n")[0]}`);
} catch {
  fail("not logged in to EAS.", "eas login");
}

// eas submit reads this path from eas.json at submit time, long after the
// build has finished — a missing file fails the release at the last step.
const easConfig = JSON.parse(
  fs.readFileSync(path.join(mobileDir, "eas.json"), "utf8"),
);
const playKey = easConfig.submit?.production?.android?.serviceAccountKeyPath;
if (playKey && !fs.existsSync(path.join(mobileDir, playKey))) {
  fail(
    `the Google Play service account key is missing at apps/mobile/${playKey}.`,
    "Download it from Google Cloud Console > IAM > Service Accounts, or drop\n" +
      "  --auto-submit and upload the .aab by hand.",
  );
}

console.log("Release preflight passed.");
