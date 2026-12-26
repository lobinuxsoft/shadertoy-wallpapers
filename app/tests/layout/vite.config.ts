import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

// Single-file build of the layout test page, loaded from file:// by run_layout_test.py.
export default defineConfig({
  root: import.meta.dirname,
  base: "./",
  plugins: [solid()],
  build: {
    outDir: process.env.LAYOUT_TEST_OUT ?? "dist",
    emptyOutDir: true,
    // Next to index.html: the bundled styles look for their fonts and picture there.
    assetsDir: "",
    modulePreload: false,
    target: "es2022",
    rollupOptions: { output: { format: "iife", codeSplitting: false } },
  },
});
