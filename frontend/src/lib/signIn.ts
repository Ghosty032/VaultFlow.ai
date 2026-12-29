/** Link to the sign-in page that comes back to this path afterwards */
export const signInHref = (path: string) => `/sign-in?next=${encodeURIComponent(path)}`;

/** Where to go after signing in. Only ever a page on this site, whatever the link says. */
export function safeNext(next: unknown): string {
  const fallback = "/dashboard";
  if (typeof next !== "string") return fallback;
  try {
    const url = new URL(next, "http://this-site");
    const isHere = url.origin === "http://this-site" && url.pathname !== "/sign-in";
    return isHere ? url.pathname + url.search : fallback;
  } catch {
    return fallback;
  }
}
