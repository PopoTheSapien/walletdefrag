import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Pages serves the app from /<repo>/; the workflow sets BASE_PATH, everything else uses the root.
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  test: { globals: true, environment: "node", include: ["src/**/*.test.ts"] },
});
