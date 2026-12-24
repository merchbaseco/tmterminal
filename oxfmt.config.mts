import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  ignorePatterns: [
    ...(ultracite.ignorePatterns ?? []),
    "**/*.md",
    ".agents/**",
    ".claude/**",
    ".cursor/**",
    "apps/docs/.vitepress/{cache,dist}/**",
    "apps/docs/public/**",
    "apps/server/drizzle/**",
    "apps/web/src/components/charts/**",
    "apps/web/src/components/ui/**",
    "fixtures/**",
    "tooling/**",
  ],
  printWidth: 100,
});
