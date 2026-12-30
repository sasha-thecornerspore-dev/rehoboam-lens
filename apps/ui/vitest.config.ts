import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    globals: true,
    // Creates jsdom once per worker instead of once per file, which was most of
    // the run time. Files stay isolated from each other.
    pool: "vmThreads",
  },
});
