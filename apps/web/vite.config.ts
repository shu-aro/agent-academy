import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// The academy server's session token, read fresh for each proxied request so a restarted server still works.
const TOKEN_FILE = join(homedir(), "Library", "Application Support", "Academy", "session-token");
function sessionToken(): string {
  try {
    return readFileSync(TOKEN_FILE, "utf8").trim();
  } catch {
    return "";
  }
}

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
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8765",
        configure: (proxy) => {
          proxy.on("proxyReq", (req) => {
            const token = sessionToken();
            if (token) req.setHeader("X-Academy-Token", token);
          });
        },
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    cors: false,
  },
});
