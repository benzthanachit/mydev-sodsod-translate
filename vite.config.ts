import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// Frontend lives in src/web and builds into dist/web, which the Hono server serves statically.
// Two pages: the translator (index.html) and the on-device model test sheet (eval.html).
const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as { version: string };

export default defineConfig({
  root: "src/web",
  // Stamped into the page at build time, so the phone can show which build it is running.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), "src/web/index.html"),
        eval: resolve(process.cwd(), "src/web/eval.html"),
      },
    },
  },
  server: {
    host: true,
    proxy: { "/api": "http://localhost:8080" },
  },
});
