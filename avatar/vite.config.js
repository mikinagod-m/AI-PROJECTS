import { defineConfig } from "vite";
import { avatarApiPlugin } from "./shared/api.mjs";

export default defineConfig({
  root: "client",
  plugins: [avatarApiPlugin()],
  server: {
    port: 5173,
    strictPort: true,
    host: "127.0.0.1",
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
