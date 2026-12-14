import type { ScanResult } from "../shared/types";
import { scanDocument } from "./scan";

// Injected with chrome.scripting.executeScript({ files: ["scanner.js"] }); the gallery then calls
// these globals with executeScript({ func }). Re-injecting is harmless: it just redefines them.

declare global {
  // eslint-disable-next-line no-var
  var __cmdScan: () => ScanResult;
  // eslint-disable-next-line no-var
  var __cmdScroll: () => Promise<{ atEnd: boolean }>;
}

const atEnd = () => scrollY + innerHeight >= document.documentElement.scrollHeight - 2;

globalThis.__cmdScan = () => ({
  pageUrl: location.href,
  title: document.title,
  host: location.host,
  items: scanDocument(document, window),
  atEnd: atEnd(),
});

globalThis.__cmdScroll = async () => {
  scrollBy(0, innerHeight * 0.9);
  await new Promise((r) => setTimeout(r, 800));
  return { atEnd: atEnd() };
};
