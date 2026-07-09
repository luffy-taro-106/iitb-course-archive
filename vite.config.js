import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // GitHub Pages serves from /iitb-course-archive/; local dev uses root.
  base: mode === "production" ? "/iitb-course-archive/" : "/",
}));
