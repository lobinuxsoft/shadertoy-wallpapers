import { defineConfig } from "vite";

// Single-file build of the examples test page, loaded from file:// by run_examples_test.py.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  build: {
    outDir: process.env.EXAMPLES_TEST_OUT ?? "dist",
    emptyOutDir: true,
    // Next to index.html: the bundled styles look for their fonts and picture there.
    assetsDir: "",
    modulePreload: false,
    target: "es2022",
    rollupOptions: { output: { format: "iife", codeSplitting: false } },
  },
});
