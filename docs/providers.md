# Providers

What we learned about outside systems that their docs leave out or get wrong. Facts that belong to one
place sit there as `WARNING:` lines or tests, so search the code too.

Before changing an integration, read the entries you rely on and check them against the live docs.
Fix or delete what is wrong. Add what you learn: the fact, what goes wrong without it, and how and
when you found out.

## USPTO: account and limits

Limits: https://data.uspto.gov/apis/api-rate-limits. Account rules:
https://data.uspto.gov/apis/getting-started and https://data.uspto.gov/support/faq.

- **An incomplete profile turns the API key off.** Since 2026-10-08 the account needs Job Title,
  Organization Name, Organization Type and Intended Use. Without them calls return
  `{"message":"Forbidden"}`, which looks like a bad key. Complete the profile, then press Activate API
  Key; the key itself stays the same. A key unused for 90 days is deleted. One key per account
  (read 2026-12-24).
- **One ZIP can be downloaded 20 times a year per key.** A retry loop locks that file out for the rest
  of the year, so a failed download becomes `blocked` and waits for a person. Downloading it by hand
  in the portal counts too.
- **Listing files returns 429 in normal use** (undocumented). Saving that as a fatal worker error
  froze production data at 2026-08-27 until someone noticed on 10-02. It now backs off and retries.
- **A download's 429 body is a JSON string, not an object,** with the request count and wait time in
  words and no usable `Retry-After` (undocumented, 2026-07-20). The reset headers we have seen mix
  seconds, epoch seconds and epoch milliseconds.
- **Downloads redirect to `data.uspto.gov` with a link that expires in 5 seconds.** Follow it by hand
  at once and never send the API key along (2026-07-15).
- Catalog times look like `2026-07-15 03:54:38` with no zone. We read them as UTC (unverified).

## USPTO: files

Two products: `TRTYRAP` (yearly, about 91 files covering everything since 1884) and `TRTDXFAP`
(daily). The yearly listing can hold two sets at once: on 2026-07-15 it had 86 files ending 2024-12-31
and 91 ending 2025-12-31. XML documentation: https://www.uspto.gov/learning-and-resources/xml-resources. All of this
was measured on real files in July 2026 unless dated otherwise.

- **A daily file can come back under the same name with different bytes** (`apc260930.zip`,
  2026-10-27). Treating that as an error stopped every newer file.
- **A file's dates don't bound its records.** The set labelled `20251231` holds transactions up to
  2026-04-02. Only a record's own transaction date says which version is newer.
- **One record can be 10.9 MB** (IWATCH, 26,496 Madrid events). Size caps of 512 KB and 4 MB each
  dropped real marks.
- **`action-key` only groups records.** `NA` doesn't mean removed, and numeric keys appear without
  warning. Reading meaning into it rejected a whole day.
- **Yearly files use the daily root element,** `trademark-applications-daily`, version `2.0` dated
  `20041108`. The documentation's own version, 2.3, is a different number.
- All-zero or short dates mean "none". Eight digits that aren't a real date are an error.
- The first yearly changeover, probably early 2027, hasn't happened to us yet. A new yearly set queues
  ahead of the newer daily files.

## USPTO: codes

- **Status codes 000, 622, 715 and 970 are "Indifferent"** in USPTO's own table, neither live nor
  dead. 715 is a cancelled mark restored to pending. The table is
  `Table1TrademarkStatusCodes_20250813.doc`, still current on 2026-12-24. Fetch it from the `api.uspto.gov` address in
  `status-policy.ts`; the website's link answered 200 with a web page instead of the file.
- **Drawing codes 3 and 5 hold words too:** 3 is a design with words, 5 is stylized words. Only 2 is
  design alone. 1 is the pre-2003 typeset form of 4. 0 and 6 are neither.
- **`primary-code` 025 means clothing only for marks filed on or after 1973-09-01.** Before that it is
  an old US class. SARGENT (71060608) is locks.
- Classes A, B and 200 are certification and membership marks. One that covers clothing carries no
  025, so it isn't stored.
- Statement types: `GS` plus a class is goods, `CC` is claimed colors, `PM` is a pseudo mark (USPTO's
  respelling, such as SERGEANT for SARGENT), `TR` a translation, `TLIT` a transliteration.
- USPTO's own search has "pseudo classes" for foreign (Madrid) marks. The XML documentation has no
  such field, so we can't match on them (2026-12-24).

Real records for 715, the drawing codes and `primary-code` are in `fixtures/uspto/records`. None shows
000, 622, 970 or an old international class.

## Cloudflare and MCP

- **Both MCP addresses must keep working.** Clients were set up with
  `https://tmterminal.merchbase.co/mcp`; moving sign-in to the API host alone broke them (2026-10-30).
  Metadata and challenges must name the host the request used.
- **Probe health on `tmterminal-api.merchbase.co`.** Every path on the website host answers with a
  Cloudflare sign-in redirect, `/docs`, `/status` and `/api/status` included.
- The MCP SDK checks unions at the root of a tool's input but lists only plain objects, so clients saw
  empty tool schemas until we published a flattened one (2026-10-20).
- The MCP SDK's Node transport doesn't work under Bun; use the web-standard one (2026-10-30).

## 1Password and Varlock (1.16.1)

- `varlock run` removes `@internal` items from the child, even ones already exported. A nested
  `varlock` then reuses the blanked values, and an inherited empty string beats the schema.
  `scripts/install-tokens` clears all of it.
- A leftover `.env` beats the schema, and one bad value in it makes every `op()` lookup report
  "Unable to authenticate with 1Password". This took another repo's production down.
- Pin `bunx varlock@<version>` wherever there is no `node_modules`, or a deploy fetches whatever is
  newest.
- Outside CI, Varlock assumes `development`. Pin `VARLOCK_ENV` for anything production.

## Docker, GitHub and the Mac mini

- Compose cuts an interpolated value at `$`, and fills in the whole file even for `build`. Pass
  secrets by bare name.
- Docker on the mini is Colima, started at login. If it doesn't start after a reboot, everything here is
  down (from the July 2026 setup, unverified since).
- `docker build` ignores an undeclared build argument without saying so.
- MPTCP is off in every container because of CVE-2026-98432. First done by hand on the host,
  which left the checkout dirty and blocked deploys (2026-11-01).
- macOS's own `curl` trusts revoked eMudhra roots (SEC-47). The deploy uses Homebrew's bundle.
- `github.token` can't read another repo's private package, and `bun install` hangs instead of failing
  on a bad token.
- The shared deploy workflow moves `HEAD` but not `origin/main`, and its `GITHUB_SHA` isn't the
  deployed commit.
- Cursor forwards only ports it sees listening on every interface.
