# Trademark Terminal

Searches US trademarks for print-on-demand sellers. It loads USPTO bulk files into PostgreSQL and
serves them through a website, an HTTP API, a hosted MCP server and the `tt` CLI.

**A missed mark is worse than an error.** A wrong "clear" can put an infringing design on sale. When
something can't be answered fully, fail or say so.

The code is the source of truth. If a doc disagrees with it, fix the doc in the same change.

## Before editing

- Something looks odd or missing: check [decisions](docs/decisions.md) before fixing it.
- USPTO, Cloudflare, 1Password, Docker or any other outside system: read [providers](docs/providers.md)
  and the `WARNING:` lines beside the code, and check what you rely on against the live docs. Fix what
  is wrong, and add what you learn with the date.
- Matching, screening or ingestion: read [testing](docs/operations/testing.md). CI doesn't run those
  tests. You must.
- A term you don't know: [glossary](GLOSSARY.md).
- Website UI: [design guide](.design/guidelines.md), then the `verify-trademark-terminal` skill.
- Public docs in `apps/docs`: the `write-product-docs` skill.
- Production, rollback or a stuck USPTO file: [deployment](docs/operations/deployment.md).

## Rules the code doesn't show

- **Every push to `main` deploys production, docs included,** and briefly takes the API down.
- **Factory and Pod Stack read the MCP answers by field name.** Ask before renaming a field or adding a
  `status` value. The singular rules must match Factory's `tm_forms.py`.
- Filter and sort in SQL, before the page and the count.
- Never use a USPTO file's name or dates to decide which record is newer.
- No `.env` file. Values live in 1Password and `.env.schema` points to them. Run
  `bun run env:contract` after changing a variable.
- Install with `. scripts/install-tokens && bun install`. Private packages need tokens only that
  script fetches.
- Development data is made up, and its seed refuses any database that isn't local.
- Bump `VERSION` only through the `release-trademark-terminal` skill. The CLI and HTTP client share one
  version, no longer go to npm, and are checked by `bun run release:check`.
- No aliases for old names, no writing to two places, no website features beyond the current ones
  unless asked.

## Docs

Write one only for what code can't show: a reason, a trap, or a production or vendor fact. Put it in
an existing file. No plans, specs, decision records or feature descriptions.

## Issues

Linear team `PRD` (Products), label `Trademark Terminal`. File with `--state Triage` and the labels
`agent-filed` and `needs-triage`; without the state Linear skips triage.

## Cloud sessions

`.agents/cloud/` sets them up; `bootstrap.sh` there is a fleet copy, never edited here. To see the app
on Claude cloud:

```bash
. .agents/cloud/env.sh
bash .agents/cloud/api.sh >/tmp/tmterminal-api.log 2>&1 &
bash .agents/cloud/web.sh >/tmp/tmterminal-web.log 2>&1 &
.cursor/skills/verify-trademark-terminal/scripts/doctor.sh
capture-page http://127.0.0.1:5173/ /tmp/tmterminal.png --settle 8000
```

Open `127.0.0.1`, not `localhost`. You are signed in as the user who owns the made-up data.
