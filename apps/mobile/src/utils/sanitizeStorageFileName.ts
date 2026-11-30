/**
 * Makes a user-supplied file name safe to put in a Storage path.
 *
 * Firebase Storage object names are URL path segments, so anything outside
 * the unreserved set gets collapsed to a hyphen. The length cap keeps the
 * whole path well inside Storage's limit once the organisation and document
 * ids are prefixed on.
 */
export const sanitizeStorageFileName = (
  name: string,
  fallback = 'attachment',
): string =>
  name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || fallback;
