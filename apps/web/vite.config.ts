import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Loopback only and no CORS, so a page on another site can never read what these servers send
// (the dev server will carry the API token). Vite also refuses Host headers that aren't localhost
// or an IP address, which blocks DNS rebinding.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    cors: false,
  },
  preview: {
    host: "127.0.0.1",
    cors: false,
  },
});
