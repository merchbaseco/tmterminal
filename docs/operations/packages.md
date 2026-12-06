---
summary: Defines synchronized Trademark Terminal CLI and HTTP client versioning and changelog. Nothing publishes them to npm.
read_when:
  - preparing a Trademark Terminal CLI or HTTP client version bump
  - changing package versions, release tags, or changelog policy
---

# Packages

`@tmterminal/http-client` and `@tmterminal/cli` are private workspace packages
at one shared `X.Y.Z`. Nothing publishes them to npm. The last npm releases
(`6.0.0`) stay installable but get no updates.

## Changelog

Update `packages/cli/CHANGELOG.md` only during release preparation. Do not keep
an Unreleased section. The first entry is `## vX.Y.Z - YYYY-MM-DD` and describes
customer outcomes rather than implementation details.

## Prepare

1. Set the same version in both package manifests.
2. Add the dated changelog entry.
3. Run `bun install` when package metadata or dependencies changed.
4. Run `bun run release:check`.

The release check verifies synchronized versions, the top changelog entry,
package builds, and client and CLI tests.

## Commit

Commit the release metadata and merge it to `main`. Do not push a
`cli-vX.Y.Z` tag.
