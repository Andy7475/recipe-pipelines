import { defineConfig } from "vitest/config";

export default defineConfig({
  // The catalogue lives in ../catalogue and is bundled into each build.
  server: { fs: { allow: [".."] } },
  worker: { format: "es" },
  test: { include: ["test/**/*.test.ts"] },
});
