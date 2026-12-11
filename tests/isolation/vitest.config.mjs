import { defineConfig } from "vitest/config";

export default defineConfig({
    // Building the database from every migration takes a while.
    test: { include: ["**/*.test.mjs"], testTimeout: 60_000, hookTimeout: 180_000 },
});
