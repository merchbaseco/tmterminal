import { core, react } from "@zknicker/lint";
import { defineConfig } from "oxlint";

import { styleRulesOff } from "./lint/style-rules-off.mjs";

export default defineConfig({
  extends: [core, react],
  env: { ...core.env, node: true },
  globals: { Bun: "readonly" },
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "**/dist/**",
    ".agents/**",
    ".claude/**",
    ".cursor/**",
    "apps/docs/.vitepress/cache/**",
    "apps/server/drizzle/**",
    "apps/web/src/components/charts/**",
    "apps/web/src/components/ui/**",
    "tooling/**",
  ],
  rules: {
    ...styleRulesOff,
    complexity: ["error", 20],
    eqeqeq: ["error", "always", { null: "ignore" }],
    "import/no-cycle": "error",
    "landmines/no-silent-catch": "error",
    // One file may hold a family of small error classes.
    "max-classes-per-file": "off",
    "no-empty": ["error", { allowEmptyCatch: true }],
    "promise/always-return": ["error", { ignoreLastCallback: true }],
    "no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }],
  },
  overrides: [
    {
      // The published client and the site build without the server, so they may share only its types.
      files: ["apps/web/**", "packages/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                allowTypeImports: true,
                group: ["**/server/src/**"],
                message: "Import only types from the server.",
              },
              {
                group: [
                  "@/components/charts/**",
                  "!@/components/charts/line-chart",
                  "!@/components/charts/x-axis",
                  "!@/components/charts/tooltip",
                  "!@/components/charts/tooltip/chart-tooltip",
                  "!@/components/charts/tooltip/tooltip-content",
                ],
                message: "Use the chart entry points: line-chart, x-axis or tooltip.",
              },
            ],
          },
        ],
      },
    },
    {
      // Every exception here says why it exists.
      files: ["oxlint.config.mts"],
      rules: { "landmines/no-comments": "off" },
    },
    {
      // happy-dom has no layout, scrolling, observers or system theme, so these tests supply them.
      files: ["apps/web/test/**"],
      rules: { "landmines/no-test-doubles": "off" },
    },
    {
      // These tests check what the shell scripts start, so starting them is the test.
      files: ["scripts/dev-contract.test.ts"],
      rules: { "landmines/no-cold-start-in-test": "off" },
    },
  ],
});
