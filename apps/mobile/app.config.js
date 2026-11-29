const fs = require("fs");
const path = require("path");

/**
 * EAS CLI evaluates this file in a child process with `EXPO_NO_DOTENV=1`, and
 * does not inject the project's EAS environment variables into that process.
 * Without a fallback, every local EAS command — build, submit, credentials,
 * build:version:get — trips the live-key guard below over a key the CLI was
 * never handed.
 *
 * Only *unset* variables are filled in, so a real environment variable always
 * wins. `.env` is gitignored and never uploaded, so an EAS build worker has no
 * file to read and this cannot mask a missing key where it would matter.
 */
const loadDotEnvFallback = () => {
  if (process.env.TIWANI_NO_DOTENV === "true") {
    return;
  }
  let contents;
  try {
    contents = fs.readFileSync(path.join(__dirname, ".env"), "utf8");
  } catch {
    return;
  }
  for (const line of contents.split("\n")) {
    const trimmed = line.trim().replace(/^export\s+/, "");
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator < 1) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    if (process.env[key] !== undefined) {
      continue;
    }
    let value = trimmed.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
};

loadDotEnvFallback();

const appEnvironment = process.env.EXPO_PUBLIC_APP_ENV || "development";
const isProduction = appEnvironment === "production";
const crashlyticsExplicitlyEnabled =
  process.env.EXPO_PUBLIC_CRASHLYTICS_ENABLED === "true";
const includeCrashlyticsNative =
  crashlyticsExplicitlyEnabled || appEnvironment !== "development";

const appName = process.env.TIWANI_APP_NAME || "Tiwani";
const appVersion =
  process.env.TIWANI_APP_VERSION ||
  process.env.EXPO_PUBLIC_APP_VERSION ||
  "2.3.0";
const iosBundleIdentifier =
  process.env.TIWANI_IOS_BUNDLE_IDENTIFIER || "com.tiwani.app";
const androidPackage =
  process.env.TIWANI_ANDROID_PACKAGE || "com.tiwani.app";
const iosGoogleServicesFile =
  process.env.TIWANI_IOS_GOOGLE_SERVICES_FILE || "./GoogleService-Info.plist";
const androidGoogleServicesFile =
  process.env.TIWANI_ANDROID_GOOGLE_SERVICES_FILE || "./google-services.json";
const iosApsEnvironment =
  process.env.TIWANI_IOS_APS_ENVIRONMENT ||
  (isProduction ? "production" : "development");
const stripeMerchantIdentifier =
  process.env.EXPO_PUBLIC_STRIPE_MERCHANT_IDENTIFIER || "merchant.com.tiwani.app";
const stripePublishableKey =
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";

// A store build has to carry a live Stripe key, or members tap "Pay" and move
// play money: a test-mode PaymentIntent succeeds in the sheet and the webhook
// still credits the ledger, so nothing visibly fails — the money just never
// arrives. Fail the build instead. The internal `preview` profile ships
// appEnvironment "production" on purpose with a test key and opts out.
//
// The verdict is only authoritative on the EAS build worker, where the EAS
// environment variables are injected and the resolved key is the one that will
// actually ship. Off the worker this file is read for metadata by the EAS CLI
// and by tooling, so the same problem is reported as a warning — throwing
// there blocks commands that never produce a binary.
const onEasBuildWorker = process.env.EAS_BUILD === "true";
if (isProduction && process.env.TIWANI_ALLOW_TEST_STRIPE_KEY !== "true") {
  let problem = null;
  if (!stripePublishableKey) {
    problem =
      "EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is not set. A production build needs " +
      "the live key (pk_live_...) from the EAS project environment. Set " +
      "TIWANI_ALLOW_TEST_STRIPE_KEY=true only for internal test-mode builds.";
  } else if (!stripePublishableKey.startsWith("pk_live_")) {
    problem =
      `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is "${stripePublishableKey.slice(0, 8)}…", ` +
      "not a live key. A production build must use pk_live_... Set " +
      "TIWANI_ALLOW_TEST_STRIPE_KEY=true only for internal test-mode builds.";
  }
  if (problem && onEasBuildWorker) {
    throw new Error(problem);
  }
  if (problem) {
    console.warn(`[tiwani] production config warning: ${problem}`);
  }
}

module.exports = {
  expo: {
    name: appName,
    slug: "tiwani",
    owner: "tiwani-app",
    version: appVersion,
    orientation: "portrait",
    scheme: "tiwani",
    plugins: [
      "@react-native-firebase/app",
      "@react-native-firebase/app-check",
      "@react-native-firebase/auth",
      ...(includeCrashlyticsNative
        ? ["@react-native-firebase/crashlytics"]
        : []),
      "@react-native-firebase/messaging",
      [
        "expo-image-picker",
        {
          photosPermission:
            "Tiwani uses your photo library so you can choose a profile photo.",
        },
      ],
      [
        "expo-build-properties",
        {
          ios: {
            useFrameworks: "static",
            buildReactNativeFromSource: true,
            forceStaticLinking: [
              "RNFBApp",
              "RNFBAppCheck",
              "RNFBAuth",
              ...(includeCrashlyticsNative ? ["RNFBCrashlytics"] : []),
              "RNFBFirestore",
              "RNFBFunctions",
              "RNFBMessaging",
              "RNFBStorage",
            ],
          },
        },
      ],
      [
        "@stripe/stripe-react-native",
        {
          merchantIdentifier: stripeMerchantIdentifier,
          enableGooglePay: true,
        },
      ],
    ],
    ios: {
      // Dark system UI on iOS only. Android would need expo-system-ui to apply it.
      userInterfaceStyle: "dark",
      bundleIdentifier: iosBundleIdentifier,
      googleServicesFile: iosGoogleServicesFile,
      entitlements: {
        "aps-environment": iosApsEnvironment,
      },
      infoPlist: {
        UIBackgroundModes: ["remote-notification"],
      },
    },
    android: {
      package: androidPackage,
      googleServicesFile: androidGoogleServicesFile,
    },
    extra: {
      appEnvironment,
      eas: {
        projectId: "39d30076-8431-410f-9d2f-eb8f8787a20e",
      },
    },
  },
};
