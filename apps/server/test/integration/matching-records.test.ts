import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";

import postgres from "postgres";

import { bulkCheckInputSchema, matchTextsInputSchema } from "../../src/api/marks-input.ts";
import { screenTexts } from "../../src/api/screen-text.ts";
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
const unclearStatusCodes = ["000", "622", "715", "970"];
const symbolMarks = [
  { typed: ["$wag shirt", "wag shirt"], wordMark: "$WAG" },
  { typed: ["just™ do it", "JUST DO IT® tee"], wordMark: "JUST DO IT" },
  { typed: ["boys club", "boy's club", "BOY’S CLUB"], wordMark: "BOY`S CLUB" },
  { typed: ["surfers club", "surfer´s club"], wordMark: "SURFER´S CLUB" },
  { typed: ["love life", "love~life"], wordMark: "LOVE~LIFE" },
  { typed: ["dad = hero", "dad hero"], wordMark: "DAD=HERO" },
  { typed: ["cafe life", "café life", "CAFE\u0301 LIFE"], wordMark: "CAFÉ LIFE" },
  { typed: ["i <3 cats"], wordMark: "<3 CATS" },
  {
    typed: ["ⓙⓤⓢⓣ ⓓⓞ ⓘⓣ", "\u200EJUST\u200E DO IT", "JUST\u200BDO\u200BIT"],
    wordMark: "JUST DO IT",
  },
  { typed: ["№ 1 dad", "no 1 dad"], wordMark: "NO 1 DAD" },
  { typed: ["strasse", "STRASSE tee"], wordMark: "STRAßE" },
  { typed: ["i ❤️ tacos", "i ♥ tacos"], wordMark: "I ❤ TACOS" },
  { typed: ["hawaii vibes", "hawai‘i vibes"], wordMark: "HAWAIʻI VIBES" },
] as const;
const madridFilings =
  /<madrid-international-filing-requests>.*<\/madrid-international-filing-requests>/su;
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

function guessJeansAs(record: string, index: number, wordMark: string, statusCode = "800") {
  return record
    .replace("74668071", String(74_700_000 + index))
    .replace("1974886", String(9_000_000 + index))
    .replace(/<status-code>800<\/status-code>/u, `<status-code>${statusCode}</status-code>`)
    .replace(markText, () => `<mark-identification><![CDATA[${wordMark}]]></mark-identification>`);
}

beforeAll(async () => {
  await resetTestDatabase(database);
  await migrateDatabase(databaseUrl);
  const guessJeans = await realRecord("annual-2025-large-class025-tx-74668071");
  const small = guessJeans.replace(madridFilings, "");
  const sargent = await realRecord("annual-2025-repeated-international-codes-tx-71060608");
  await ingest([
    guessJeans,
    await realRecord("annual-2025-malformed-class-date-tx-74800000"),
    ...[...new Set([...symbolMarks.map(({ wordMark }) => wordMark), "♥", longWordMark])].map(
      (wordMark, index) => guessJeansAs(small, index, wordMark)
    ),
    sargent.replaceAll(
      /<international-code>\d+<\/international-code>/gu,
      "<international-code>025</international-code>"
    ),
    guessJeansAs(small, 200, "SERGEANT PEPPERS"),
    ...unclearStatusCodes.map((code, index) =>
      guessJeansAs(small, 100 + index, `UNCLEAR ${code}`, code)
    ),
  ]);
  await ingest([await realRecord("publication-before-79366581")], "apc240914.zip");
}, 60_000);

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

test("signs, accents and odd apostrophes never hide a mark", async () => {
  for (const { typed, wordMark } of symbolMarks) {
    for (const text of typed) {
      expect([text, (await screened(text)).map(([, found]) => found)]).toEqual([
        text,
        expect.arrayContaining([wordMark]),
      ]);
    }
  }
  for (const query of ["♥", "♥™"]) {
    expect([query, await bulkCounts(query)]).toEqual([query, { exact: 1, partial: 0 }]);
  }
  for (const query of [
    "№ 1 dad",
    "ⓙⓤⓢⓣ ⓓⓞ ⓘⓣ",
    "\u200EJUST DO IT",
    "just do it®",
    "just™ do it",
    "cafe life",
    "$wag",
  ]) {
    expect([query, await bulkCounts(query)]).toEqual([query, { exact: 1, partial: 0 }]);
    expect(await searched(query)).toHaveLength(1);
    expect(await searched(query, { mode: "split" })).toHaveLength(1);
  }
});

test("a mark whose status USPTO leaves unclear is found and labelled unknown", async () => {
  for (const code of unclearStatusCodes) {
    const result = await marks.match(
      matchTextsInputSchema.parse({ texts: [{ id: "text", text: `unclear ${code}` }] })
    );
    expect(result.texts[0]?.matches[0]?.trademarks).toEqual([
      expect.objectContaining({ status: "unknown", wordMark: `UNCLEAR ${code}` }),
    ]);
    expect(await bulkCounts(`unclear ${code}`)).toEqual({ exact: 1, partial: 0 });
    expect(await searched(`unclear ${code}`, { status: "live" })).toEqual([
      [`UNCLEAR ${code}`, "unknown", "exact"],
    ]);
    expect(await searched(`unclear ${code}`, { status: "dead" })).toEqual([]);
  }
});

test("USPTO's own respelling of a mark is a hit that says so", async () => {
  const result = await marks.match(
    matchTextsInputSchema.parse({ texts: [{ id: "text", text: "Drill Sergeants, not Sargent" }] })
  );
  expect(
    result.texts[0]?.matches.map(({ trademarks }) =>
      trademarks.map(({ respelling, wordMark }) => [wordMark, respelling])
    )
  ).toEqual([[["SARGENT", "SERGEANT"]], [["SARGENT", null]]]);
  expect(await bulkCounts("sergeant")).toEqual({ exact: 1, partial: 1 });
  for (const options of [{}, { match: "exact" }, { mode: "split" }]) {
    const page = await marks.search(
      searchInputSchema.parse({ mode: "multi", query: "sergeant", ...options })
    );
    expect(page.items[0]).toMatchObject({
      match: "exact",
      respelling: "SERGEANT",
      wordMark: "SARGENT",
    });
    expect(page.liveMatchCounts.exact).toBe(1);
  }
  expect(await searched("sergeant", { match: "partial" })).toEqual([
    ["SERGEANT PEPPERS", "live", "partial"],
  ]);
  expect(await searched("sergeant")).toEqual([
    ["SARGENT", expect.any(String), "exact"],
    ["SERGEANT PEPPERS", "live", "partial"],
  ]);
});

test("a screened mark shows a respelling only when its own words are absent", async () => {
  for (const [text, respelling] of [
    ["sergeant", "SERGEANT"],
    ["sergeant sargent", null],
    ["sargent sergeant", null],
  ] as const) {
    const result = await screenTexts(marks, { singular: true, text, type: "all" });
    expect(result).toMatchObject({ trademarks: [{ respelling, wordMark: "SARGENT" }] });
  }
});
