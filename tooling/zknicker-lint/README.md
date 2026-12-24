# @zknicker/lint

Shared Oxlint preset for Zach's TypeScript repos (Merchbase and Haus). It extends [Ultracite 8](https://www.ultracite.ai/docs/provider/oxlint)'s Oxlint core preset, registers the `zknicker` plugin, and turns on the fleet rules.

```sh
npm install -D @zknicker/lint oxlint ultracite
```

`oxlint` and `ultracite` are peers. Node 22.18 or newer. Name the file `oxlint.config.ts` when `package.json` has `"type": "module"`, and `oxlint.config.mts` otherwise.

```ts
import { defineConfig } from "oxlint";
import { core, react } from "@zknicker/lint";
export default defineConfig({
  extends: [core, react],
});
```

Leave `react` out of `extends` for a package with no JSX. `react` is Ultracite's React preset, re-exported from `@zknicker/lint/react`.

Oxlint does not inherit `ignorePatterns` through `extends`. Add Ultracite's ignores on the root config:

```ts
ignorePatterns: core.ignorePatterns,
```

`core` sets `options.reportUnusedDisableDirectives` to `"error"`, the config form of `--report-unused-disable-directives`. A root `options` object merges with that.

Type-aware rules in Ultracite's core (for example `typescript/no-floating-promises`) stay off until the app opts in. Install `oxlint-tsgolint` beside `oxlint`, then set `options: { typeAware: true }` on the root config. That is the same switch as `ultracite init --linter oxlint --type-aware`.

## Rules

The plugin name is `zknicker`.

| Rule | Where it runs |
| --- | --- |
| `zknicker/require-suppression-reason` | Every file. An `oxlint-disable` or `eslint-disable` comment needs a reason after `--`, at least 10 characters. |
| `zknicker/no-em-dash-copy` | `apps/*/src/**` and `packages/*/src/**`, excluding tests. Strings and JSX text cannot contain an em dash. |
| `zknicker/no-wall-clock-in-tests` | Test files. `Date.now()` and `new Date()` are errors. A file that calls `useFakeTimers(` or `setSystemTime(` is left alone, and `new Date(value)` is a fixed instant. |

`core` also turns on [Landmines](https://github.com/interfere-inc/landmines), pinned here so consumers don't install it: its recommended rules against faking a green test, plus `landmines/no-comments`. That rule keeps lint directives, license headers, `/** */` docs on exports in `packages/*/src`, and one-line `// WARNING:` comments. Use `WARNING` for a trap the code can't show, such as a vendor quirk.

In an existing repo, most of the test rules take `{ allow: { "path/to/file.test.ts": 2 } }`, an exact count that can only go down. `no-comments` and `no-test-doubles` don't, so clear those before turning them on.
