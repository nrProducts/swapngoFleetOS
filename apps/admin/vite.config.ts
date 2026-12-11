import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    // Not 5173: the old Fleet Hub web app uses that one. Super Admin's
    // "Open admin app" link points here, so fail rather than move.
    port: 5175,
    strictPort: true,
  },
});
