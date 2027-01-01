import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run dev` runs the local environment (sign-in, data API, server functions and
// storage) and forwards these paths to it. The deployed website does not use this:
// it talks to the Supabase project at the address in VITE_SUPABASE_URL.
const LOCAL_ENVIRONMENT = "http://127.0.0.1:54321";
const forwarded = ["/rest", "/auth", "/functions", "/r2", "/.well-known/jwks.json"];

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(forwarded.map((prefix) => [prefix, { target: LOCAL_ENVIRONMENT }])),
  },
  preview: { port: 4173 },
  // A single-page application: Cloudflare Pages serves index.html for every path.
  build: { outDir: "dist", sourcemap: false },
});
