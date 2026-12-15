import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The dev server proxies /api to the Express API. API_PROXY_TARGET lets the evidence run point a
// second UI at a deliberately broken API instance (invalid key) to demonstrate the 502 path.
const apiTarget = process.env.API_PROXY_TARGET || "http://localhost:4202";

export default defineConfig({
  plugins: [react()],
  server: { port: 5302, strictPort: true, proxy: { "/api": apiTarget } },
});
