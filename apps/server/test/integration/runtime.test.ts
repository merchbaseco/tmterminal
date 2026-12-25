import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { getTableConfig } from "drizzle-orm/pg-core";
import postgres from "postgres";

import { migrateDatabase } from "../../src/db/migrate.ts";
import { mark, markGoodsServices } from "../../src/db/schema.ts";
import { resetTestDatabase } from "./test-database.ts";

const databaseUrl = process.env.TMTERMINAL_TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("TEST_DATABASE_URL is required for PostgreSQL integration tests");
}
const database = postgres(databaseUrl, { max: 1, prepare: false });
const temporaryDirectories: string[] = [];

async function stageMigrationPrefix(entryCount: number) {
  const source = fileURLToPath(new URL("../../drizzle", import.meta.url));
  const staged = await mkdtemp(join(tmpdir(), "tmterminal-migrations-"));
  temporaryDirectories.push(staged);
  await mkdir(join(staged, "meta"));
  const journal = await Bun.file(join(source, "meta", "_journal.json")).json();
  journal.entries = journal.entries.slice(0, entryCount);
  await Promise.all(
    journal.entries.map((entry: { tag: string }) =>
      copyFile(join(source, `${entry.tag}.sql`), join(staged, `${entry.tag}.sql`))
    )
  );
  await Bun.write(join(staged, "meta", "_journal.json"), JSON.stringify(journal));
  return staged;
}

beforeEach(() => resetTestDatabase(database));
afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { force: true, recursive: true }))
  );
});
afterAll(() => database.end({ timeout: 1 }));

test("creates the perpetual live schema idempotently", async () => {
  await migrateDatabase(databaseUrl);
  await migrateDatabase(databaseUrl);
  await database`
    insert into mark (
      serial_number, word_mark, status_code, normalization_version, source_product,
      source_filename, source_sha256, source_physical_record_index
    ) values (
      '99999999', ${"  Cafe\u0301  "}, '000', 'v1', 'TRTYRAP', 'annual.zip',
      ${"b".repeat(64)}, 1
    )
  `;
  const [mark] = await database<
    Array<{ folded: string; normalized: string; status: string }>
  >`select word_mark_folded folded, word_mark_normalized normalized, search_status status from mark`;
  const tables = await database<Array<{ name: string }>>`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name
  `;
  expect(mark).toEqual({ folded: "cafe", normalized: "café", status: "unknown" });
  expect(tables.map(({ name }) => name)).toEqual(
    expect.arrayContaining([
      "access_projection",
      "access_projection_receipt",
      "account",
      "mark",
      "source_artifact",
      "trademark_recency",
      "worker_status",
    ])
  );
  expect(tables.map(({ name }) => name)).not.toContain("corpus_generation");
  expect(tables.map(({ name }) => name)).not.toContain("source_lane");
});

test("backfills expanded search preferences without replacing existing choices", async () => {
  await migrateDatabase(databaseUrl, await stageMigrationPrefix(27));
  const deployedMigrations = await stageMigrationPrefix(30);
  const accountId = "00000000-0000-4000-8000-000000000001";
  const legacyPreferences = {
    defaultMatch: "exact",
    defaultSort: "newest-activity",
    defaultStatus: "live",
    pageSize: 50,
    resultDensity: "comfortable",
  };
  await database`
    insert into account (id, name, search_preferences)
    values (${accountId}, 'preferences-owner', ${database.json(legacyPreferences)})
  `;

  await migrateDatabase(databaseUrl, deployedMigrations);
  await database`
    update account set merchbase_user_id = 'mbu_preferences_owner' where id = ${accountId}
  `;
  await migrateDatabase(databaseUrl);
  await migrateDatabase(databaseUrl);

  const [account] = await database<Array<{ searchPreferences: Record<string, unknown> }>>`
    select search_preferences as "searchPreferences"
    from account
    where id = ${accountId}
  `;
  expect(account?.searchPreferences).toEqual({
    defaultMatch: "exact",
    defaultRegistered: "all",
    defaultSort: "newest-activity",
    defaultStatus: "live",
    defaultType: "all",
    pageSize: 50,
    resultDensity: "comfortable",
  });
});

test("refuses the cutover while a legacy source can still be replayed", async () => {
  await migrateDatabase(databaseUrl, await stageMigrationPrefix(22));
  await database`
    insert into source_artifact (
      id, product, filename, download_url, expected_bytes, source_from_date, source_to_date,
      download_state, projection_state
    ) values (
      '41000000-0000-4000-8000-000000000001', 'TRTDXFAP', 'apc260704.zip',
      'https://example.test/apc260704.zip', 10, '2026-07-04', '2026-07-04',
      'complete', 'pending'
    )
  `;

  await expect(migrateDatabase(databaseUrl)).rejects.toThrow(
    "live-ingestion cutover requires every legacy source artifact to be complete"
  );
});

test("preserves auth and searchable data across the deployed live-ingestion cutover", async () => {
  await migrateDatabase(databaseUrl, await stageMigrationPrefix(22));
  const deployedMigrations = await stageMigrationPrefix(30);
  const accountId = "00000000-0000-4000-8000-000000000001";
  const artifactId = "41000000-0000-4000-8000-000000000001";
  const sourceSha = "a".repeat(64);
  await database`insert into account (id, name) values (${accountId}, 'owner')`;
  await database`
    insert into clerk_identity (clerk_user_id, account_id) values ('user_1', ${accountId})
  `;
  await database`
    insert into api_key (id, account_id, name, secret_hash, suffix)
    values ('10000000-0000-4000-8000-000000000001', ${accountId}, 'cli',
      ${"a".repeat(64)}, '12345678')
  `;
  await database`insert into role_assignment (account_id, role) values (${accountId}, 'operator')`;
  await database`
    insert into source_artifact (
      id, product, filename, download_url, expected_bytes, source_from_date, source_to_date,
      download_state, projection_state, projection_version, sha256, physical_record_count,
      projected_mark_count, projection_completed_at
    ) values (
      ${artifactId}, 'TRTDXFAP', 'apc260704.zip', 'https://example.test/apc260704.zip', 10,
      '2026-07-04', '2026-07-04', 'complete', 'complete', 'uspto-projection-v2', ${sourceSha},
      100, 10, '2026-07-18T18:00:00Z'
    )
  `;
  await database`
    insert into mark (
      serial_number, word_mark, status_code, normalization_version, source_product,
      source_filename, source_sha256, source_physical_record_index, source_transaction_date
    ) values (
      '70000004', 'PRESERVED LIVE MARK', '616', 'uspto-normalization-v1', 'TRTDXFAP',
      'apc260704.zip', ${sourceSha}, 1, '2026-07-04'
    )
  `;

  await migrateDatabase(databaseUrl, deployedMigrations);
  await migrateDatabase(databaseUrl, deployedMigrations);

  expect([
    ...(await database`
      select
        (select count(*)::int from account) accounts,
        (select count(*)::int from clerk_identity) identities,
        (select count(*)::int from api_key) keys,
        (select count(*)::int from role_assignment) roles,
        (select count(*)::int from access_projection) projections,
        (select count(*)::int from access_projection_receipt) receipts,
        (select count(*)::int from account where merchbase_user_id is not null) mapped_accounts
    `),
  ]).toEqual([
    {
      accounts: 1,
      identities: 1,
      keys: 1,
      mapped_accounts: 0,
      projections: 0,
      receipts: 0,
      roles: 1,
    },
  ]);
  expect([
    ...(await database`
      select filename, download_state, application_state, applied_record_count, current_error,
        processing_disposition from source_artifact
    `),
  ]).toEqual([
    {
      application_state: "complete",
      applied_record_count: 100,
      current_error: null,
      download_state: "downloaded",
      filename: "apc260704.zip",
      processing_disposition: "required",
    },
  ]);
  expect([
    ...(await database`
      select mark.word_mark, mark.source_snapshot_hash, recency.source_transaction_date::text date
      from mark join trademark_recency recency using (serial_number)
      where mark.serial_number = '70000004'
    `),
  ]).toEqual([
    {
      date: "2026-07-04",
      source_snapshot_hash: "0".repeat(64),
      word_mark: "PRESERVED LIVE MARK",
    },
  ]);
  expect([...(await database`select id, activity from worker_status`)]).toEqual([
    { activity: "idle", id: "uspto" },
  ]);
});

test("finalizes stable account mappings while preserving product and projection data", async () => {
  await migrateDatabase(databaseUrl, await stageMigrationPrefix(30));
  const accountId = "00000000-0000-4000-8000-000000000001";
  const artifactId = "41000000-0000-4000-8000-000000000001";
  const sourceSha = "a".repeat(64);
  const preferences = {
    defaultMatch: "exact",
    defaultRegistered: "yes",
    defaultSort: "newest-activity",
    defaultStatus: "live",
    defaultType: "text",
    pageSize: 50,
    resultDensity: "comfortable",
  };

  await database`
    insert into account (id, merchbase_user_id, name, search_preferences)
    values (${accountId}, 'mbu_preserved', 'owner', ${database.json(preferences)})
  `;
  await database`
    insert into clerk_identity (clerk_user_id, account_id) values ('user_preserved', ${accountId})
  `;
  await database`
    insert into api_key (id, account_id, name, secret_hash, suffix)
    values ('10000000-0000-4000-8000-000000000001', ${accountId}, 'retired',
      ${"a".repeat(64)}, '12345678')
  `;
  await database`insert into role_assignment (account_id, role) values (${accountId}, 'operator')`;
  await database`
    insert into access_projection (
      issuer, subject, merchbase_user_id, access, source_updated_at
    ) values (
      'https://clerk.example.test', 'user_preserved', 'mbu_preserved', 'granted', 1000
    )
  `;
  await database`
    insert into access_projection_receipt (event_id) values ('event_preserved')
  `;
  await database`
    insert into source_artifact (
      id, product, filename, expected_bytes, source_from_date, source_to_date, sha256
    ) values (
      ${artifactId}, 'TRTDXFAP', 'apc260704.zip', 10, '2026-07-04', '2026-07-04', ${sourceSha}
    )
  `;
  await database`
    insert into mark (
      serial_number, word_mark, status_code, normalization_version, source_product,
      source_filename, source_sha256, source_physical_record_index
    ) values (
      '70000004', 'PRESERVED MARK', '616', 'uspto-normalization-v1', 'TRTDXFAP',
      'apc260704.zip', ${sourceSha}, 1
    )
  `;

  const preservedBefore = await authCleanupState(database);
  await migrateDatabase(databaseUrl);
  await migrateDatabase(databaseUrl);

  const preservedAfter = await authCleanupState(database);
  const [schema] = await database<
    Array<{
      apiKeyTable: string | null;
      clerkIdentityTable: string | null;
      mappingNullable: "NO" | "YES";
      mappingUnique: boolean;
      unmappedAccounts: number;
    }>
  >`
    select
      to_regclass('public.api_key')::text as "apiKeyTable",
      to_regclass('public.clerk_identity')::text as "clerkIdentityTable",
      (
        select is_nullable
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'account'
          and column_name = 'merchbase_user_id'
      ) as "mappingNullable",
      exists (
        select from pg_constraint
        where conrelid = 'public.account'::regclass
          and conname = 'account_merchbase_user_id_unique'
          and contype = 'u'
      ) as "mappingUnique",
      (select count(*)::int from account where merchbase_user_id is null) as "unmappedAccounts"
  `;

  expect(preservedAfter).toEqual(preservedBefore);
  expect(schema).toEqual({
    apiKeyTable: null,
    clerkIdentityTable: null,
    mappingNullable: "NO",
    mappingUnique: true,
    unmappedAccounts: 0,
  });
});

test("rolls back final auth cleanup atomically when an account is unmapped", async () => {
  await migrateDatabase(databaseUrl, await stageMigrationPrefix(30));
  const accountId = "00000000-0000-4000-8000-000000000001";
  await database`insert into account (id, name) values (${accountId}, 'unmapped')`;
  await database`
    insert into clerk_identity (clerk_user_id, account_id) values ('user_unmapped', ${accountId})
  `;
  await database`
    insert into api_key (id, account_id, name, secret_hash, suffix)
    values ('10000000-0000-4000-8000-000000000001', ${accountId}, 'evidence',
      ${"a".repeat(64)}, '12345678')
  `;

  await expect(migrateDatabase(databaseUrl)).rejects.toThrow();

  const [state] = await database<
    Array<{
      accounts: number;
      apiKeyTable: string | null;
      clerkIdentityTable: string | null;
      identities: number;
      keys: number;
    }>
  >`
    select
      (select count(*)::int from account) accounts,
      to_regclass('public.api_key')::text as "apiKeyTable",
      to_regclass('public.clerk_identity')::text as "clerkIdentityTable",
      (select count(*)::int from clerk_identity) identities,
      (select count(*)::int from api_key) keys
  `;

  expect(state).toEqual({
    accounts: 1,
    apiKeyTable: "api_key",
    clerkIdentityTable: "clerk_identity",
    identities: 1,
    keys: 1,
  });
});

async function authCleanupState(sql: postgres.Sql) {
  const [state] = await sql`
    select
      (select jsonb_agg(to_jsonb(account) order by id) from account) accounts,
      (
        select jsonb_agg(to_jsonb(role_assignment) order by account_id, role)
        from role_assignment
      ) roles,
      (
        select jsonb_agg(to_jsonb(access_projection) order by issuer, subject)
        from access_projection
      ) projections,
      (
        select jsonb_agg(to_jsonb(access_projection_receipt) order by event_id)
        from access_projection_receipt
      ) receipts,
      (
        select jsonb_agg(to_jsonb(source_artifact) order by product, filename)
        from source_artifact
      ) artifacts,
      (
        select jsonb_agg(to_jsonb(mark) - 'word_mark_folded' order by serial_number) from mark
      ) marks
  `;
  return state;
}

test("the migrations build every index the schema declares", async () => {
  await migrateDatabase(databaseUrl);
  const built = await database<Array<{ name: string }>>`
    select indexname as name from pg_indexes where schemaname = 'public'
  `;
  const declared = [mark, markGoodsServices].flatMap((table) =>
    getTableConfig(table).indexes.map(({ config }) => config.name)
  );
  expect(declared.length).toBeGreaterThan(15);
  expect(built.map(({ name }) => name)).toEqual(expect.arrayContaining(declared));
});

test("rebuilding the match keys refreshes the planner's statistics", async () => {
  const beforeRebuild = await stageMigrationPrefix(34);
  await migrateDatabase(databaseUrl, beforeRebuild);
  await database`
    insert into mark (
      serial_number, word_mark, normalization_version, source_product,
      source_filename, source_sha256, source_physical_record_index
    ) select (70000000 + n)::text, 'MARK ' || n, 'v1', 'TRTYRAP', 'annual.zip', ${"b".repeat(64)}, n
    from generate_series(1, 50) n
  `;
  await migrateDatabase(databaseUrl);
  const columns = await database<Array<{ name: string }>>`
    select attname as name from pg_stats where tablename = 'mark'
  `;
  expect(columns.map(({ name }) => name)).toContain("word_mark_folded");
});
