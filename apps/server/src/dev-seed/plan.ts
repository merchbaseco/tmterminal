import { DEV_SIGN_IN_MERCHBASE_USER_ID } from "@merchbaseco/access/dev";

import { defaultSearchPreferences } from "../account-preferences.ts";
import { buildCatalog } from "./build-catalog.ts";
import { buildSourceState } from "./build-source-state.ts";
import { buildUuid } from "./identifiers.ts";
import { createSeededRandom } from "./random.ts";
import { seedTableColumns, seedTableOrder } from "./table-columns.ts";
import { shiftDays } from "./time-offsets.ts";
import type { DevSeedOptions, DevSeedPlan, SeedRow, SeedTableWrite } from "./types.ts";

export const defaultSeedOptions = {
  dayCount: 30,
  markCount: 600,
  merchbaseUserId: DEV_SIGN_IN_MERCHBASE_USER_ID,
  seed: "tmterminal-dev",
} as const;

export const legacySeedMerchbaseUserId = "mbu_dev_seed";

const seedAccountName = "Merchbase Dev Sign-In";

export function buildDevSeedPlan(options: DevSeedOptions): DevSeedPlan {
  const random = createSeededRandom(options.seed);

  const source = buildSourceState({
    dayCount: options.dayCount,
    now: options.now,
    random,
  });

  const catalog = buildCatalog({
    files: source.files,
    markCount: options.markCount,
    now: options.now,
    random,
  });

  const account = buildAccountRow(options, random);

  const rowsByTable: Record<string, SeedRow[]> = {
    account: [account],
    data_state: source.dataState,
    mark: catalog.marks,
    mark_class: catalog.classes,
    mark_goods_services: catalog.goodsServices,
    mark_owner: catalog.owners,
    mark_status_event: catalog.statusEvents,
    source_artifact: source.artifacts,
    trademark_recency: catalog.recency,
    worker_status: source.workerStatus,
  };

  const tables: SeedTableWrite[] = seedTableOrder.map((table) => ({
    columns: seedTableColumns[table],
    rows: rowsByTable[table] ?? [],
    table,
  }));

  return {
    accountId: account.id,
    latestProcessedDate: source.latestProcessedDate,
    merchbaseUserId: options.merchbaseUserId,
    showcaseWordMarks: catalog.showcaseWordMarks,
    summary: Object.fromEntries(tables.map((entry) => [entry.table, entry.rows.length])),
    tables,
  };
}

function buildAccountRow(options: DevSeedOptions, random: ReturnType<typeof createSeededRandom>) {
  return {
    created_at: shiftDays(options.now, -96).toISOString(),
    id: buildUuid(random),
    merchbase_user_id: options.merchbaseUserId,
    name: seedAccountName,
    search_preferences: {
      ...defaultSearchPreferences,
      defaultSort: "newest-activity",
      defaultStatus: "live",
      pageSize: 50,
      resultDensity: "comfortable",
    },
  } satisfies SeedRow;
}
