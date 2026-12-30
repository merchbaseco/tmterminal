# Deployment

Every push to `main`, docs included, runs Quality and then deploys that commit to the Mac mini. The
deploy builds images, stops the API and worker, migrates, and starts them again, so the API is down for
part of it. Don't push while a USPTO file is downloading: the restart cuts it off and it stays
`blocked`.

`scripts/deploy-with-varlock.ts` is the whole sequence. The checkout is
`/Users/zknicker/srv/tmterminal`, the Compose project `tmterminal`. Cloudflare Tunnel reaches Caddy on
loopback port 8095. The API is on 3095 and PostgreSQL on 5437, loopback only.

## Health

- `https://tmterminal-api.merchbase.co/health/live` says the API can reach its database, and which
  commit runs. Deploys check this one.
- `https://tmterminal-api.merchbase.co/api/health` also fails when the worker is silent for 5 minutes
  or nothing has loaded for 96 hours. It doesn't notice a single missing or stuck day.
- `https://tmterminal-api.merchbase.co/api/status` has the mark count and updates per day.

## Rolling back

Run the `Deploy Stack` workflow with `ref` set to a full commit SHA on `main`. It refuses any other
commit. Never run a commit older than the database's migrations, and never delete volumes. A failed
migration leaves the API and worker stopped: fix forward with a new commit.

After a deploy passes its checks, the mini keeps only the images containers use plus the newest other
`tmterminal-core` and `tmterminal-web` SHA tag, and removes older ones. A rollback deploy rebuilds
its image, so it doesn't need the old tag.

The mini can't build by hand. It has no access to the install credentials.

## When a USPTO file is stuck

The operator Status page lists files that are `blocked` (no bytes) or `needs_attention` (loaded, with
problems). Repairs run on the mini, one file at a time, inside the worker container, which already has
its settings:

```bash
docker exec tmterminal-worker-1 bun run --cwd apps/server source:repair \
  --product TRTDXFAP --filename apc260714.zip
```

With no flag it only reports. Then add one:

| Flag | Does | Costs a USPTO download |
| --- | --- | --- |
| `--reacquire` | Downloads the file once more | Yes |
| `--replay` | Reapplies the ZIP we kept | No |
| `--promote` | Queues a file a yearly set had replaced | Yes |

To use a ZIP downloaded by hand from the USPTO portal, stop the worker, run
`bun run source:import TRTDXFAP /path/to/apc260714.zip` with the name unchanged, and start the worker.
On the mini it needs `VARLOCK_ENV=production` and a production 1Password identity, as the deploy script
sets up; without them it reads development settings (from the code, not tried there).
