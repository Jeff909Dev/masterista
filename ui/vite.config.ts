import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const uiRoot = fileURLToPath(new URL(".", import.meta.url));
const sharedDir = fileURLToPath(new URL("../shared", import.meta.url));
const product = JSON.parse(readFileSync(new URL("../shared/product.json", import.meta.url), "utf8")) as { name: string; version: string };

export default defineConfig({
  // The engine serves the page from the binary's zip at its root, so every asset URL is relative.
  base: "./",
  plugins: [react(), tailwindcss(), { name: "product-name", transformIndexHtml: (html) => html.replaceAll("%PRODUCT_NAME%", product.name) }],
  define: { __MST_VERSION__: JSON.stringify(product.version) },
  resolve: {
    alias: {
      "@shared": sharedDir,
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: { fs: { allow: [uiRoot, sharedDir] } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // The plug-in has no network: fonts and assets ship as files next to index.html.
    assetsInlineLimit: 0,
  },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    environment: "node",
  },
});
