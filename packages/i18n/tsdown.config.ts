import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  platform: "neutral",
  exports: true,
  // The locale JSON files are loaded at runtime with a dynamic import relative to the bundle
  // (src/load-locale.ts), so they must sit next to dist/index.js.
  copy: [{ from: "src/locales", to: "dist/locales" }],
});
