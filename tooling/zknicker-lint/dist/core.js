import { fileURLToPath } from "node:url";
import landmines from "@interfere/landmines/configs/recommended.json" with { type: "json" };
import { defineConfig } from "oxlint";
import ultraciteCore from "ultracite/oxlint/core";
const sourceFiles = ["apps/*/src/**", "packages/*/src/**"];
const testFiles = [
    "**/*.{test,spec}.{ts,tsx,js,jsx,mts,cts,mjs,cjs}",
    "**/*.{feature-test,regression-test,contract-check,evaluation-check,render-check}.{ts,tsx,js,jsx}",
    "**/__tests__/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}",
];
const landminesRules = Object.fromEntries(Object.keys(landmines.rules).map((rule) => [rule, "error"]));
// WARNING: resolve Landmines from here. By name, Oxlint looks in the consumer's node_modules, where strict installs don't hoist it.
const landminesPlugin = fileURLToPath(import.meta.resolve("@interfere/landmines"));
export const core = defineConfig({
    extends: [ultraciteCore],
    env: ultraciteCore.env,
    ignorePatterns: ultraciteCore.ignorePatterns,
    jsPlugins: [
        { name: "zknicker", specifier: "@zknicker/lint/plugin" },
        { name: "landmines", specifier: landminesPlugin },
    ],
    options: {
        reportUnusedDisableDirectives: "error",
    },
    overrides: [
        {
            files: testFiles,
            rules: {
                "zknicker/no-wall-clock-in-tests": "error",
            },
        },
        {
            files: sourceFiles,
            excludeFiles: testFiles,
            rules: {
                "zknicker/no-em-dash-copy": "error",
            },
        },
    ],
    rules: {
        ...landminesRules,
        "landmines/no-comments": ["error", { allow: ["WARNING"], publicApi: ["/packages/[^/]+/src/"] }],
        "zknicker/require-suppression-reason": "error",
    },
});
