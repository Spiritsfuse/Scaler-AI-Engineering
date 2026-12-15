import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev server on 5201; /api is proxied to the Express API on 4101.
export default defineConfig({
  plugins: [react()],
  server: { port: 5201, strictPort: true, proxy: { "/api": "http://localhost:4101" } },
});
