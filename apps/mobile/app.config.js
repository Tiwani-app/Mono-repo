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
if (isProduction && process.env.TIWANI_ALLOW_TEST_STRIPE_KEY !== "true") {
  if (!stripePublishableKey) {
    throw new Error(
      "EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is not set. A production build needs " +
        "the live key (pk_live_...) from the EAS project environment. Set " +
        "TIWANI_ALLOW_TEST_STRIPE_KEY=true only for internal test-mode builds.",
    );
  }
  if (!stripePublishableKey.startsWith("pk_live_")) {
    throw new Error(
      `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is "${stripePublishableKey.slice(0, 8)}…", ` +
        "not a live key. A production build must use pk_live_... Set " +
        "TIWANI_ALLOW_TEST_STRIPE_KEY=true only for internal test-mode builds.",
    );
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
