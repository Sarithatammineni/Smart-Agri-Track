import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * The dev/preview server proxies /api to the Express backend.
 *
 * The backend has the same port rule: BACKEND_PORT wins, then a usable PORT, then 5000.
 * Hosting tools often export PORT=0 ("any free port"), which would otherwise leave the API on a
 * random port while this proxy kept calling 5000 — every page then fails to load its data.
 */
const requested = Number(process.env.BACKEND_PORT || process.env.PORT);
const apiPort = Number.isInteger(requested) && requested > 0 && requested < 65536 ? requested : 5000;

const proxy = {
  "/api": {
    target: `http://127.0.0.1:${apiPort}`,
    changeOrigin: false,
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy,
  },
  preview: {
    port: 4173,
    strictPort: true,
    proxy,
  },
});
