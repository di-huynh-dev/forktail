import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

const src = fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");

export const createTestServer = () =>
  createServer({
    configFile: false,
    plugins: [react()],
    resolve: { alias: { "@": src } },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
  });
