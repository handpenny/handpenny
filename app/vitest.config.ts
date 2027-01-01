import { defineConfig } from "vitest/config";

// The tests in `e2e` need a browser and the test network. Playwright runs those.
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
