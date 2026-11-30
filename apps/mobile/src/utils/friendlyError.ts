/**
 * Turns a raw data-layer error into something a member can act on.
 *
 * Firestore errors arrive as things like
 * "[firestore/failed-precondition] The query requires an index. You can create
 * it here: https://console.firebase.google.com/...". That is useful to a
 * developer and useless - alarming, even - to the person holding the phone,
 * and it leaks console URLs into the UI.
 *
 * The raw error is still written to the console by `startOrgSubscription`, so
 * nothing is lost by showing the reader a sentence instead.
 */
export const friendlyDataError = (raw: string | null | undefined): string | null => {
  if (!raw) {
    return null;
  }
  const lower = raw.toLowerCase();

  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return 'You do not have access to this yet. Ask an admin to check your permissions.';
  }
  if (lower.includes('requires an index') || lower.includes('failed-precondition')) {
    return 'This list is still being set up. Try again in a minute.';
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('deadline-exceeded')
  ) {
    return 'You appear to be offline. Check your connection and try again.';
  }
  if (lower.includes('unauthenticated')) {
    return 'Your session has expired. Sign in again.';
  }
  return 'Something went wrong loading this. Pull down to try again.';
};
