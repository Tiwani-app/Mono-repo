# Shipping a Build

Getting a release into **TestFlight** and **Google Play internal testing**.

**Always run from the repo root or `apps/mobile/`, never from another
directory.** Running EAS somewhere else creates a new, wrong EAS project. The
real one is `tiwani`, owned by the **`tiwani-app`** Expo organization (set as
`owner` in `app.config.js`).

---

## The whole release, one command

```bash
npm run release
```

From the repo root. It runs, in order:

1. `npm run verify` — layout, typecheck, lint, mobile tests, functions build,
   functions tests, Firestore rules tests, production gate. Anything red stops
   the release before a single build minute is spent.
2. `tools/release/preflight-eas.js` — checks the eas-cli version, that you are
   logged in, and that the Play service account key is present.
3. `eas build --platform all --profile production --auto-submit`
4. `tools/release/release-status.js` — asks the two stores what they actually
   hold, and fails if a build we just made is missing from one.

`--auto-submit` hands each finished artifact straight to App Store Connect and
Google Play using the `submit.production` profile in `eas.json`. No manual
download, no drag-and-drop.

Skipping the test suite (only when you have just run it):

```bash
npm run mobile:ship            # preflight + build both platforms + submit
npm --prefix apps/mobile run ship:ios
npm --prefix apps/mobile run ship:android
```

Submitting a build that already exists:

```bash
npm run mobile:submit:ios      # most recent iOS build
npm run mobile:submit:android

# a specific one
cd apps/mobile
eas submit --platform ios --profile production --id <build-id>
```

---

## Checking a release really landed

```bash
npm run release:status
```

Do not trust the CLI's own output on this. On 29 Nov 2026 `eas build
--auto-submit` printed `✔ Scheduled Android submission`, then hung part-way
through the iOS submission for five hours without writing another line or ever
exiting. The Android half had landed. The iOS half had never uploaded. Nothing
in the pipeline's output told those two apart.

`release:status` goes to the source. It reads the newest finished build EAS
produced for each platform, then asks App Store Connect and the Google Play
Developer API what they hold, and compares:

```
App Store Connect
  build 33    VALID  uploaded 2026-11-29T09:44:51-08:00
  ✓ iOS build 33 (2.3.0) is in App Store Connect and VALID.

Google Play
  internal    2.3.0 [completed] codes=25
  ✓ Android version code 25 (2.3.0) is on the internal track.

Release status check passed.
```

It is read-only, with one wrinkle: reading a Play track requires an "edit"
handle, so it creates one and abandons it immediately. An abandoned edit
changes nothing and reserves no version code.

Three outcomes, and they mean different things:

| Outcome | Exit | Meaning |
| --- | --- | --- |
| `passed` | 0 | Both stores were reached and both have the build |
| `FAILED` | 1 | A store was reached and is **missing** a build we made — it names the submit command to fix it |
| `COULD NOT BE VERIFIED` | 1 | A store API did not answer after 3 tries. Says nothing about the release; re-run it |
| `Warnings` | 0 | Nothing to check, or no credentials for that platform. The other platform is still checked |

Run it any time — after a release, the morning after, or when you are simply
not sure whether something went out.

### Credentials

Play uses the same `apps/mobile/service-account-play.json` the submit profile
does, so it needs no setup. App Store Connect needs an API key, read from the
first of these that is present:

1. `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH` in the environment
2. `.release-status.json` at the repo root — gitignored, and already set up on
   this machine. It holds the key id and issuer id only; the `.p8` itself stays
   at `~/.appstoreconnect/private_keys/`, outside the repo
3. `ascApiKeyId` / `ascApiKeyIssuerId` / `ascApiKeyPath` in `eas.json`

If none are present the iOS check is skipped with a warning and Android is
still checked. Note that `eas submit` does **not** use this key — it uses one
EAS holds on its own servers — so a missing key here never blocks a release.

---

## If the preflight fails

**`eas-cli <old version> is too old`** — you are in **bash**, which does not
read `.zshrc` and so never loads nvm. You get the stale global binary from
`/usr/local/bin` instead. Use zsh, or:

```bash
export PATH="$HOME/.nvm/versions/node/v$(cat apps/mobile/.nvmrc)/bin:$PATH"
```

Note the leading `v` — nvm's directory has it, `.nvmrc` does not.

**`not logged in to EAS`** — `eas login`. Your account must be a member of the
`tiwani-app` organization (an org admin invites you at expo.dev → tiwani-app →
Members). Builds and submits use the org's signing credentials and version
counters, so you never need Apple or Google credentials for a routine release.

**`the Google Play service account key is missing`** — it lives at
`apps/mobile/service-account-play.json`, is gitignored, and is per-machine.
Re-download it from Google Cloud Console → IAM → Service Accounts.

---

## Version numbers

`appVersionSource: "remote"`, so EAS owns the counters: the iOS build number
and Android versionCode auto-increment on every `production` build. The
marketing version (`2.3.0`) lives in `app.config.js`.

**Never accept an EAS prompt to generate a new Android keystore.** The real
upload keystore is in EAS credentials; a new one makes the build unuploadable.

### "Version code N has already been used"

Play reserves a version code the moment a bundle **finishes uploading**, not
when the release is published. An abandoned draft still holds its code. So
this error usually means the upload already succeeded and you are uploading
the same artifact twice.

Check Play Console → Release → **App bundle explorer**:

- The code is there, dated when you uploaded — use **Add from library** on the
  release instead of uploading again, or finish the existing draft release. No
  rebuild.
- The code belongs to something older — resync EAS to Play, then rebuild:

  ```bash
  cd apps/mobile
  eas build:version:set --platform android   # set to Play's highest; next build is +1
  ```

Using `--auto-submit` avoids this entirely, since nothing is uploaded by hand.

---

## Store credentials

| What | Where it lives | Used for |
|---|---|---|
| App Store Connect API key | EAS servers (`eas credentials`) | iOS submission, provisioning profile sync |
| Apple distribution cert + profile | EAS servers | iOS code signing |
| Android upload keystore | EAS servers | `.aab` signing |
| Play service account JSON | `apps/mobile/service-account-play.json`, gitignored | Play upload |

An App Store Connect API key is what lets `--non-interactive` builds
authenticate to Apple. Without one, EAS prints *"Skipping Provisioning Profile
validation on Apple Servers because we aren't authenticated"* and cannot sync
capabilities — which matters whenever an entitlement changes, such as Apple
Pay. Add one with `eas credentials --platform ios` → App Store Connect API Key.

---

## After submitting

**iOS** — Apple processes for 10–60 minutes. Then in
[App Store Connect → TestFlight](https://appstoreconnect.apple.com/apps/6785173850/testflight/ios):
answer the export-compliance question if prompted (standard encryption only →
No), and attach the build to the external group `Testing`.

**Android** — the build lands in Internal testing. Testers install through the
opt-in link (Testers tab → copy link). The install **must** come through Play,
or App Check / Play Integrity will not attest.

Then:

- Smoke-test on a real device: sign-in, directory, events, a poll, the finance
  ledger, and one real payment.
- Check Crashlytics and App Check graphs in Firebase for the new build.
- Record the build ID, version and QA result in the release notes.
