import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Playground build: one self-contained HTML file, schemas embedded, no fetches.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  define: { "import.meta.env.VITE_EMBED_SCHEMAS": JSON.stringify("1") },
  build: { outDir: "dist-playground", target: "es2022" },
});
