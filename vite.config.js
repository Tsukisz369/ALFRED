import { defineConfig } from "vite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(projectRoot, "public"),
  base: "./",
  publicDir: false,
  server: { host: "127.0.0.1", port: 1420, strictPort: true },
  build: {
    outDir: resolve(projectRoot, "dist"),
    emptyOutDir: true,
    rollupOptions: { input: resolve(projectRoot, "public/atlas-connect.html") }
  }
});
