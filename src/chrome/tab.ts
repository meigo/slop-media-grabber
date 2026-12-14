import type { ScanResult } from "../shared/types";

// Everything that touches the source tab. Errors become one user-facing message.

export const SOURCE_TAB_GONE =
  "Can't reach the source tab — it was closed or navigated. Click the extension button on the page again.";
export const SOURCE_TAB_MOVED =
  "The source tab now shows another page. Click the extension button there to grab from it.";

async function run<T>(tabId: number, func: (...args: never[]) => T | Promise<T>, args: unknown[] = []): Promise<T> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["scanner.js"] });
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: func as () => T,
      args: args as [],
    });
    return result.result as T;
  } catch {
    throw new Error(SOURCE_TAB_GONE);
  }
}

export function scanTab(tabId: number): Promise<ScanResult> {
  return run(tabId, () => globalThis.__cmdScan());
}

export function tabUrl(tabId: number): Promise<string> {
  return run(tabId, () => location.href);
}

export function scrollTab(tabId: number): Promise<{ atEnd: boolean }> {
  return run(tabId, () => globalThis.__cmdScroll());
}

/** Fetches a URL from inside the source tab, so it goes out with the site's own cookies and origin. */
export async function pageFetch(tabId: number, url: string, headers: Record<string, string> = {}): Promise<string> {
  const res = await run(
    tabId,
    async (u: string, h: Record<string, string>) => {
      try {
        const r = await fetch(u, { credentials: "include", headers: h });
        return { status: r.status, ok: r.ok, text: r.ok ? await r.text() : "" };
      } catch (e) {
        return { status: 0, ok: false, text: String(e) };
      }
    },
    [url, headers],
  );
  if (!res.ok) throw new Error(res.status ? `HTTP ${res.status}` : res.text);
  return res.text;
}
