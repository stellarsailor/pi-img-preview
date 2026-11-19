import { defineConfig } from "vitest/config";

// Test the built files, including the exact worker entry point shipped to npm.
export default defineConfig({
  test: {
    include: ["dist/tests/**/*.test.js"],
    testTimeout: 15_000,
  },
});
