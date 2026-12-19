import { defineConfig } from "vite";
import { avatarApiPlugin } from "./shared/api.mjs";
import { loadEnv } from "./shared/env.mjs";

loadEnv();

const port = Number(process.env.PORT) || 5173;
const host = process.env.HOST?.trim() || "127.0.0.1";

export default defineConfig({
  root: "client",
  plugins: [avatarApiPlugin()],
  server: {
    port,
    strictPort: true,
    host,
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
