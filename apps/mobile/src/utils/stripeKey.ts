// Stripe's publishable key carries its own environment: pk_test_... moves play
// money, pk_live_... moves real money. Apple Pay and Google Pay have to be
// told which Stripe environment they are talking to, and that cannot be
// derived from appEnvironment — the internal `preview` EAS profile builds with
// appEnvironment "production" against a test key on purpose.
//
// Lives here rather than in config/env.ts so it stays a pure function that
// tests can import: config/env.ts reads EXPO_PUBLIC_* vars, which
// babel-preset-expo rewrites into an import of an ESM-only virtual module.
export const isStripeLiveKey = (publishableKey: string): boolean =>
  publishableKey.startsWith("pk_live_");
