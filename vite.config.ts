import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  // Set VITE_BASE=/gnei-ai-studio/ when building for a sub-path host such as GitHub Pages.
  base: process.env.VITE_BASE || "/",
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { host: "::", port: 5173, strictPort: true },
  preview: { host: "::", port: 4173, strictPort: true },
});
