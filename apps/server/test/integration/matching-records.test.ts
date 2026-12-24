import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";

import postgres from "postgres";

import { bulkCheckInputSchema, matchTextsInputSchema } from "../../src/api/marks-input.ts";
import { searchInputSchema } from "../../src/api/search-input.ts";
import { migrateDatabase } from "../../src/db/migrate.ts";
import { applyTrademarkBatch } from "../../src/ingestion/trademark-application.ts";
import { streamTrademarkProjections } from "../../src/ingestion/trademark-projection.ts";
import { createMarksService } from "../../src/services/marks-service.ts";
import { resetTestDatabase } from "./test-database.ts";

const databaseUrl = process.env.TMTERMINAL_TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("TEST_DATABASE_URL is required for PostgreSQL integration tests");
}
const database = postgres(databaseUrl, { max: 2, prepare: false });
const marks = createMarksService(database);
const longWordMark = Array.from({ length: 900 }, (_, index) => `WORD${index}`).join(" ");
const markText = /<mark-identification>.*?<\/mark-identification>/su;

const realRecord = (name: string) => readFile(`fixtures/uspto/records/${name}.xml`, "utf8");

async function ingest(records: string[], filename = "apc18840407-20251231-16.zip") {
  const result = await streamTrademarkProjections({
    coordinate: {
      contentRevision: 1,
      filename,
      parserVersion: "uspto-projection-v2",
      product: filename.includes("-") ? "TRTYRAP" : "TRTDXFAP",
      sha256: "a".repeat(64),
    },
    onBatch: (batch) =>
      database.begin((transaction) =>
        applyTrademarkBatch(transaction, batch, new Date("2026-01-02T12:00:00Z"))
      ),
    xml: Readable.from([
      `<?xml version="1.0" encoding="UTF-8"?><trademark-applications-daily><version><version-no>2.0</version-no><version-date>20041108</version-date></version><application-information><file-segments><file-segment>1</file-segment><action-keys><action-key>TX</action-key>${records.join("")}</action-keys></file-segments></application-information></trademark-applications-daily>`,
    ]),
  });
  expect(result).toMatchObject({ firstError: null, unresolvedRecordCount: 0 });
}

async function screened(text: string, singular = true) {
  const result = await marks.match(
    matchTextsInputSchema.parse({ singular, texts: [{ id: "text", text }] })
  );
  return result.texts.flatMap(({ matches }) =>
    matches.flatMap(({ end, start, trademarks }) =>
      trademarks.map(({ wordMark }) => [text.slice(start, end), wordMark])
    )
  );
}

async function bulkCounts(query: string) {
  const result = await marks.bulkCheck(
    bulkCheckInputSchema.parse({ queries: [{ id: "query", query }] })
  );
  return result.queries[0]?.liveMatches;
}

async function searched(query: string, options: Record<string, unknown> = {}) {
  const page = await marks.search(searchInputSchema.parse({ mode: "multi", query, ...options }));
  return page.items.map(({ match, status, wordMark }) => [wordMark, status, match]);
}

beforeAll(async () => {
  await resetTestDatabase(database);
  await migrateDatabase(databaseUrl);
  const guessJeans = await realRecord("annual-2025-large-class025-tx-74668071");
  await ingest([
    guessJeans,
    await realRecord("annual-2025-malformed-class-date-tx-74800000"),
    guessJeans
      .replace("74668071", "74668072")
      .replace("1974886", "9999999")
      .replace(markText, `<mark-identification>${longWordMark}</mark-identification>`),
  ]);
  await ingest([await realRecord("publication-before-79366581")], "apc240914.zip");
});

afterAll(() => database.end());

test("a registered mark is found in every screen, however the seller types it", async () => {
  for (const [text, span] of [
    ["Vintage Guess Jeans Tee", "Guess Jeans"],
    ["guess-jeans outfit", "guess-jeans"],
    ["GUESS JEAN shirt", "GUESS JEAN"],
    ["my Guess Jean\u2019s shirt", "Guess Jean\u2019s"],
  ] as const) {
    expect(await screened(text)).toContainEqual([span, "GUESS JEANS"]);
  }
  expect(await bulkCounts("guess jeans")).toEqual({ exact: 1, partial: 0 });
  expect(await bulkCounts("guess")).toEqual({ exact: 0, partial: 1 });
  expect(await searched("guess jeans")).toEqual([["GUESS JEANS", "live", "exact"]]);
  expect(await searched("retro guess jeans tee", { mode: "split" })).toEqual([
    ["GUESS JEANS", "live", "exact"],
  ]);
});

test("a cancelled mark never flags a design but stays searchable", async () => {
  expect(await screened("Grigioperla swim")).toEqual([]);
  expect(await bulkCounts("grigioperla")).toEqual({ exact: 0, partial: 0 });
  expect(await searched("grigioperla")).toEqual([["GRIGIOPERLA", "dead", "exact"]]);
});

test("an application still counts after a later record drops its clothing class", async () => {
  expect(await screened("nitro glisserin")).toEqual([["nitro glisserin", "NITRO GLISSERIN"]]);

  await ingest([await realRecord("publication-after-79366581")], "apc240925.zip");

  expect(await screened("nitro glisserin")).toEqual([["nitro glisserin", "NITRO GLISSERIN"]]);
});

test("a mark too long for an ordinary index is stored and found whole", async () => {
  expect(await searched("word898 word899")).toEqual([[longWordMark, "live", "partial"]]);
});
