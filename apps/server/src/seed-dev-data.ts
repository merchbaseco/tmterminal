import {
  assertDevCloudflareAccessTarget,
  createDevCloudflareAccess,
  DEV_ACCESS_AUTHORITY_ORIGIN,
  DEV_CLOUDFLARE_ISSUER,
  DEV_SIGN_IN_MERCHBASE_USER_ID,
} from "@merchbaseco/access/dev";
import postgres from "postgres";

import { migrateDatabase } from "./db/migrate.ts";
import { assertLocalSeedTarget, describeTarget } from "./dev-seed/local-database-guard.ts";
import { buildDevSeedPlan, defaultSeedOptions } from "./dev-seed/plan.ts";
import { writeDevSeedPlan } from "./dev-seed/write-plan.ts";
import { createAccessProjectionStore } from "./queries/access-projection-store.ts";

const args = new Map(
  process.argv.slice(2).map((value) => {
    const [name, ...rest] = value.split("=");
    return [name, rest.join("=")] as const;
  })
);

const databaseUrl = process.env.TMTERMINAL_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("TMTERMINAL_DATABASE_URL is required. Run through `bunx varlock run --`.");
}

const target = assertLocalSeedTarget({ databaseUrl, nodeEnv: process.env.NODE_ENV });

const options = {
  dayCount: readInt("--days", defaultSeedOptions.dayCount),
  markCount: readInt("--marks", defaultSeedOptions.markCount),
  merchbaseUserId: args.get("--merchbase-user-id") || defaultSeedOptions.merchbaseUserId,
  now: new Date(),
  seed: args.get("--seed") || defaultSeedOptions.seed,
};

const startedAt = Date.now();
const database = postgres(databaseUrl, { max: 1 });

try {
  assertDevCloudflareAccessTarget({ databaseUrl });
  await migrateDatabase(databaseUrl);
  await createDevCloudflareAccess({
    databaseUrl,
    projections: createAccessProjectionStore(database, DEV_ACCESS_AUTHORITY_ORIGIN),
    resolveServicePrincipal: async () => undefined,
    service: "tmterminal",
  });
  const plan = buildDevSeedPlan(options);
  await writeDevSeedPlan(database, plan);

  process.stdout.write(
    `${JSON.stringify(
      {
        accessProjection: {
          issuer: DEV_CLOUDFLARE_ISSUER,
          merchbaseUserId: DEV_SIGN_IN_MERCHBASE_USER_ID,
        },
        dayCount: options.dayCount,
        durationMs: Date.now() - startedAt,
        latestProcessedDate: plan.latestProcessedDate,
        merchbaseUserId: plan.merchbaseUserId,
        rows: plan.summary,
        seed: options.seed,
        showcaseWordMarks: plan.showcaseWordMarks,
        target: describeTarget(target),
      },
      null,
      2
    )}\n`
  );
} finally {
  await database.end({ timeout: 1 });
}

function readInt(name: string, fallback: number) {
  const raw = args.get(name);
  if (!raw) {
    return fallback;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer.`);
  }

  return parsed;
}
