# Testing

CI runs `bun run check:fast` and `bun run lint`. It doesn't run the database tests, which are the only
ones that match and load against a real PostgreSQL, and a green push deploys. **Run them before every push that touches the
server.**

```bash
bun run lint && bun run check      # everything, needs Docker
bun run test:integration:compose   # only the database tests, needs Docker
```

Without Docker, point them at an empty PostgreSQL 16 database you can throw away:

```bash
TMTERMINAL_TEST_DATABASE_URL=postgres://user:password@127.0.0.1:5432/scratch bun run test:integration
```

| Changed | Prove it with |
| --- | --- |
| Matching, screening | `matching-records.test.ts` on real USPTO records, then `multi-search.test.ts` |
| Parser | `trademark-projection.test.ts`. New cases use real XML from `fixtures/uspto/records`, never records rebuilt from our database |
| Ingestion | `trademark-ingestion.test.ts` |
| Schema | `bun run db:generate`, then read the SQL. Never edit a migration that has landed |
| Website | Its tests, then the `verify-trademark-terminal` skill in a browser |

`bun run dev` starts a local PostgreSQL, fills it with made-up marks, and serves the site. The worker
stays off and nothing calls USPTO. Open `127.0.0.1`, not `localhost`.
