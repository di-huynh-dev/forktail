import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ isSsrBuild }) => ({
  base: "./",
  appType: "mpa",
  publicDir: false,
  plugins: [react(), tailwindcss()],
  server: { host: "127.0.0.1", port: 4791, strictPort: true },
  preview: { host: "127.0.0.1", port: 4792, strictPort: true },
  build: {
    assetsDir: "build",
    assetsInlineLimit: 0,
    rolldownOptions: isSsrBuild ? {} : { input: ["index.html", "compare/index.html", "vi/index.html", "vi/compare/index.html"] },
  },
}));
