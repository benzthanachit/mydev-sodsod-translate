import { resolve } from "node:path";
import { defineConfig } from "vite";

// Frontend lives in src/web and builds into dist/web, which the Hono server serves statically.
// Two pages: the translator (index.html) and the on-device model test sheet (eval.html).
export default defineConfig({
  root: "src/web",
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
