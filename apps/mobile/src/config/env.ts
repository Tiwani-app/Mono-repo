import { isStripeLiveKey } from "../utils/stripeKey";

export type AppEnvironment = "development" | "staging" | "production";
export type AppCheckAppleProvider =
  | "debug"
  | "deviceCheck"
  | "appAttest"
  | "appAttestWithDeviceCheckFallback";
export type AppCheckAndroidProvider = "debug" | "playIntegrity";

export interface ClientEnv {
  accountDeletionUrl: string;
  appCheckAndroidDebugToken: string;
  appCheckAndroidProvider: AppCheckAndroidProvider;
  appCheckAppleDebugToken: string;
  appCheckAppleProvider: AppCheckAppleProvider;
  appCheckEnabled: boolean;
  appCheckTokenAutoRefreshEnabled: boolean;
  appEnvironment: AppEnvironment;
  appVersion: string;
  crashlyticsEnabled: boolean;
  devLoginEmail: string;
  devLoginPassword: string;
  defaultOrgId: string;
  firebaseEmulatorHost: string;
  firebaseFunctionsRegion: string;
  firebaseProjectId: string;
  financeContactEmail: string;
  financeContactPhone: string;
  marketplaceRulesUrl: string;
  privacyPolicyUrl: string;
  stripeLiveMode: boolean;
  stripeMerchantCountryCode: string;
  stripeMerchantIdentifier: string;
  stripePublishableKey: string;
  supportUrl: string;
  termsUrl: string;
  useFirebaseEmulators: boolean;
}

declare const process: {
  env: Record<string, string | undefined>;
};

const environmentValue = process.env.EXPO_PUBLIC_APP_ENV;

const parseEnvironment = (value: string | undefined): AppEnvironment => {
  if (value === "staging" || value === "production") {
    return value;
  }
  return "development";
};

const parseBoolean = (
  value: string | undefined,
  defaultValue: boolean,
): boolean => {
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return defaultValue;
};

const parseAppleProvider = (
  value: string | undefined,
): AppCheckAppleProvider => {
  switch (value) {
    case "debug":
    case "deviceCheck":
    case "appAttest":
    case "appAttestWithDeviceCheckFallback":
      return value;
    default:
      return "appAttestWithDeviceCheckFallback";
  }
};

const parseAndroidProvider = (
  value: string | undefined,
): AppCheckAndroidProvider => {
  switch (value) {
    case "debug":
    case "playIntegrity":
      return value;
    default:
      return "playIntegrity";
  }
};

const appEnvironment = parseEnvironment(environmentValue);

const stripePublishableKey =
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";

export const env: ClientEnv = {
  accountDeletionUrl: process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL ?? "",
  appCheckAndroidDebugToken:
    process.env.EXPO_PUBLIC_APP_CHECK_ANDROID_DEBUG_TOKEN ?? "",
  appCheckAndroidProvider: parseAndroidProvider(
    process.env.EXPO_PUBLIC_APP_CHECK_ANDROID_PROVIDER,
  ),
  appCheckAppleDebugToken:
    process.env.EXPO_PUBLIC_APP_CHECK_APPLE_DEBUG_TOKEN ?? "",
  appCheckAppleProvider: parseAppleProvider(
    process.env.EXPO_PUBLIC_APP_CHECK_APPLE_PROVIDER,
  ),
  appCheckEnabled: parseBoolean(
    process.env.EXPO_PUBLIC_APP_CHECK_ENABLED,
    false,
  ),
  appCheckTokenAutoRefreshEnabled: parseBoolean(
    process.env.EXPO_PUBLIC_APP_CHECK_TOKEN_AUTO_REFRESH_ENABLED,
    false,
  ),
  appEnvironment,
  appVersion: process.env.EXPO_PUBLIC_APP_VERSION ?? "2.3.0",
  crashlyticsEnabled: parseBoolean(
    process.env.EXPO_PUBLIC_CRASHLYTICS_ENABLED,
    false,
  ),
  devLoginEmail:
    appEnvironment === "production"
      ? ""
      : process.env.EXPO_PUBLIC_DEV_LOGIN_EMAIL ?? "",
  devLoginPassword:
    appEnvironment === "production"
      ? ""
      : process.env.EXPO_PUBLIC_DEV_LOGIN_PASSWORD ?? "",
  defaultOrgId: process.env.EXPO_PUBLIC_DEFAULT_ORG_ID ?? "tiwani-org-v1",
  firebaseEmulatorHost:
    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST ?? "127.0.0.1",
  firebaseFunctionsRegion:
    process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION ?? "us-central1",
  firebaseProjectId:
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? "tiwani-backend",
  financeContactEmail: process.env.EXPO_PUBLIC_FINANCE_CONTACT_EMAIL ?? "",
  financeContactPhone: process.env.EXPO_PUBLIC_FINANCE_CONTACT_PHONE ?? "",
  marketplaceRulesUrl: process.env.EXPO_PUBLIC_MARKETPLACE_RULES_URL ?? "",
  privacyPolicyUrl: process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL ?? "",
  stripeLiveMode: isStripeLiveKey(stripePublishableKey),
  // The country of the Stripe account the key belongs to (ISO 3166-1 alpha-2),
  // not the member's country — Apple Pay and Google Pay reject a mismatch.
  // Tiwani's Stripe account is American.
  stripeMerchantCountryCode:
    process.env.EXPO_PUBLIC_STRIPE_MERCHANT_COUNTRY_CODE ?? "US",
  stripeMerchantIdentifier:
    process.env.EXPO_PUBLIC_STRIPE_MERCHANT_IDENTIFIER ?? "",
  stripePublishableKey,
  supportUrl: process.env.EXPO_PUBLIC_SUPPORT_URL ?? "",
  termsUrl: process.env.EXPO_PUBLIC_TERMS_URL ?? "",
  useFirebaseEmulators:
    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === "true",
};
