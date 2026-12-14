/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

// The gallery page and the service worker. The scanner is built separately
// (vite.scanner.config.ts) because it must be one self-contained file.
export default defineConfig({
  root: "src",
  publicDir: resolve(import.meta.dirname, "public"),
  plugins: [svelte({ configFile: resolve(import.meta.dirname, "svelte.config.js") }), tailwindcss()],
  build: {
    outDir: resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        gallery: resolve(import.meta.dirname, "src/gallery.html"),
        background: resolve(import.meta.dirname, "src/background.ts"),
      },
      output: { entryFileNames: "[name].js" },
    },
  },
  test: {
    root: ".",
    environment: "happy-dom",
    include: ["tests/**/*.test.ts"],
  },
});
