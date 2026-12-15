import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev server on 5203; /api is proxied to the Express API on 4103.
export default defineConfig({
  plugins: [react()],
  server: { port: 5203, strictPort: true, proxy: { "/api": "http://localhost:4103" } },
});
