// Query params that don't change which page it is: tracking, and paging that infinite scroll writes into the URL.
const IGNORED = /^(utm_.*|fbclid|gclid|mc_.*|ref|page|p|offset|start)$/i;

function query(u: URL): string {
  const params = [...u.searchParams].filter(([k]) => !IGNORED.test(k)).sort(([a], [b]) => a.localeCompare(b));
  return new URLSearchParams(params).toString();
}

/** Same page for our purposes: origin, path and meaningful query match (hash and a trailing slash ignored). */
export function samePage(a: string, b: string): boolean {
  try {
    const [x, y] = [new URL(a), new URL(b)];
    const path = (u: URL) => u.pathname.replace(/\/+$/, "");
    return x.origin === y.origin && path(x) === path(y) && query(x) === query(y);
  } catch {
    return false;
  }
}
