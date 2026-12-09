import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Client only. The Worker (API + Durable Objects) runs under `wrangler dev` on :8787 in development;
// Vite proxies /api (including WebSockets) to it. In production the Worker serves ./dist as static assets.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://127.0.0.1:8787", ws: true } },
  },
  build: { target: "es2022", outDir: "dist", chunkSizeWarningLimit: 700 },
});
