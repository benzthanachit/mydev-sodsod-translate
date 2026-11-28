/**
 * Without an explicit rule, browsers guess how long a file stays fresh and can keep showing an old
 * page for hours after a deploy. Only the build's hashed files (new name each build) may be kept long.
 */
export function cacheControlFor(urlPath: string): string {
  return urlPath.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
}
