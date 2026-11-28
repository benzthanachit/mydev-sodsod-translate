import { defineConfig } from "vite";

// Frontend (PWA spike) lives in src/web and builds into dist/web,
// which the Hono server serves statically.
export default defineConfig({
  root: "src/web",
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
  },
  server: {
    host: true,
    proxy: { "/api": "http://localhost:8080" },
  },
});
