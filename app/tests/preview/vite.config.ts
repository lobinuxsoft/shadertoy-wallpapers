import { defineConfig } from "vite";

// Single-file build of the preview test page, loaded from file:// by run_preview_test.py.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  build: {
    outDir: process.env.PREVIEW_TEST_OUT ?? "dist",
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: { output: { format: "iife" } },
  },
});
