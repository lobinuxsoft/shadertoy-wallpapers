import { defineConfig } from "vite";

// Single-file build of the games' test page, loaded from file:// by run_games_test.py.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  build: {
    outDir: process.env.GAMES_TEST_OUT ?? "dist",
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: { output: { format: "iife" } },
  },
});
