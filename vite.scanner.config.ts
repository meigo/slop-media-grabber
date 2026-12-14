import { defineConfig } from "vite";
import { resolve } from "node:path";

// Injected into pages with chrome.scripting.executeScript({ files }), so it
// must be a single classic script with no imports.
export default defineConfig({
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/scanner/entry.ts"),
      formats: ["iife"],
      name: "cmdScanner",
      fileName: () => "scanner.js",
    },
  },
});
