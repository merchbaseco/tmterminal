# Decisions

Things that look odd and are deliberate. Outside systems' own quirks are in [providers](providers.md).

## Data

- **Loading never blocks reading.** Each batch is visible as soon as it commits. There are no
  releases, generations or "dataset ready" gates; an earlier version had them and they only made
  search unavailable. Yearly and daily files share one queue, parser and set of rules.
- **One file at a time, oldest first,** even with a backlog. A file is checked end to end before any of
  it is applied.
- **A failed download stays `blocked`.** USPTO's yearly limit makes automatic retries dangerous.
  [Deployment](operations/deployment.md#when-a-uspto-file-is-stuck) says how to repair one.
- **A record's transaction date decides which version wins,** never the file's name, dates or load
  order. Two files that disagree on the same date mark the newer one `needs_attention`, because
  nothing says which is right. Within one file the later record wins. A replaced file may correct its own earlier version. A serial missing from the
  replacement stays.
- **A mark is stored only with Class 025 evidence and a word mark.** Once stored it stays, dead or
  not. If a later file drops Class 025, the mark keeps its last state. Only a corrected copy of the
  same file, or a reload with a newer parser, can remove it.
- **Every processed serial keeps a small recency row,** stored or not, so replaying an old file can't
  bring back stale data.
- **`dataVersion` is for paging, not freshness.** It changes when visible data changes, and a page
  asking for an old one gets `CONFLICT`.
- **Raising the parser version doesn't reload history.** Files are repaired one by one.

## Matching

- **Screening matches singular forms by default; search doesn't.** For a seller a missed mark costs
  more than an extra one.
- **The singular rules belong to Factory** (`tm_forms.py`). A parity test holds the two together.
  Change them there first.
- **Serial and registration numbers are identities,** never search terms.
- **An unclear USPTO status counts as a hit,** labelled `unknown`. The `live` filter means "not dead".
- **Signs, accents and apostrophes are ignored; `&` is not "and"** and joined words stay apart
  (DOG MOM doesn't match "dogmom"). Text made only of symbols matches itself.
- **Zero matches means "nothing in this catalog",** not that a phrase is safe. Callers decide.

## Access

- **The request's `Host` picks the rules.** The website host takes browser sessions (its `/mcp` paths
  follow the API rules), the API host
  takes people and machine keys, the internal host takes only access snapshots from Merchbase Access.
  Forwarded host headers are ignored. MCP takes people only.
- **Accounts belong to the Merchbase user ID,** never an email or a Cloudflare subject. One person can
  have several Cloudflare identities; the row issued by `access-internal.merchbase.co` is the one
  that grants.
- **An older access snapshot can't undo a newer removal.**
- **The HTTP client refuses redirects** so the machine secret can't follow one to another host.

## Hosting

- **Everything runs on the Mac mini.** If it moves, the API, worker and database move together:
  loading and locks are too chatty for the home connection. Move when outages, slow queries or upkeep
  justify it. There is no automatic backup.
- **The database and its role are still named `tmturtle`,** the product's old name. Renaming them is a
  migration.
- **CI skips the database tests** to stay under a minute, as every repo here does. Run them before
  pushing; see [testing](operations/testing.md).
- **The website stays thin:** search, text check, bulk check, mark pages, status, account settings. API
  keys live in the Merchbase Account Center. No marketing pages, billing or teams.
