import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { ServiceAccessError } from "@merchbaseco/access";
import postgres from "postgres";

import { searchInputSchema } from "../../src/api/search-input.ts";
import { buildServer } from "../../src/api/server.ts";
import { migrateDatabase } from "../../src/db/migrate.ts";
import type { ProjectedMark } from "../../src/ingestion/mark-types.ts";
import { buildBulkCheckQuery } from "../../src/queries/bulk-check.ts";
import { readTrademarkApplicationActivity } from "../../src/queries/operator-sync-repository.ts";
import { buildSearchQueries } from "../../src/queries/search.ts";
import { createOperatorSyncService } from "../../src/services/operator-sync-service.ts";
import { authorizedAccess, fakeTmterminalAccess } from "../fake-access.ts";
import { resetTestDatabase } from "./test-database.ts";
import { createTestMarkRepository } from "./test-mark-repository.ts";

const databaseUrl = process.env.TMTERMINAL_TEST_DATABASE_URL;
if (!databaseUrl) {
  throw new Error("TEST_DATABASE_URL is required for PostgreSQL integration tests");
}

const database = postgres(databaseUrl, { max: 2, prepare: false });
let server: Awaited<ReturnType<typeof buildServer>>;

function previousWeek(today: Date) {
  const current = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );
  const day = current.getUTCDay() || 7;
  current.setUTCDate(current.getUTCDate() - day - 6);
  const from = current.toISOString().slice(0, 10);
  current.setUTCDate(current.getUTCDate() + 6);
  return { from, to: current.toISOString().slice(0, 10) };
}

function mark(
  serialNumber: string,
  wordMark: string,
  options: Partial<ProjectedMark["mark"]> = {}
): ProjectedMark {
  return {
    classes: [{ internationalCode: "025", statusCode: "6", statusDate: "2026-07-10" }],
    contributors: [],
    goodsServices: [{ text: "shirts and sweatshirts", typeCode: "GS0251" }],
    kind: "resolved",
    mark: {
      filingDate: "2026-01-01",
      markDrawingCode: "4",
      registrationDate: null,
      registrationNumber: null,
      serialNumber,
      sourceTransactionDate: "2026-07-10",
      statusCode: "616",
      statusDate: "2026-07-10",
      wordMark,
      ...options,
    },
    owners: [{ entryNumber: "1", partyName: "TERMINAL GOODS LLC", partyType: "16" }],
    statusEvents: [],
    versions: {
      authorityPolicy: "uspto-authority-v1",
      normalization: "uspto-normalization-v1",
      projection: "uspto-projection-v2",
      sourceProfile: "uspto-application-xml-v2.0-v1",
    },
  };
}

beforeAll(async () => {
  await resetTestDatabase(database);
  await migrateDatabase(databaseUrl);
  const repository = createTestMarkRepository(database);
  const [clock] = await database<[{ today: Date }]>`select now() as today`;
  const reportWindow = previousWeek(clock.today);
  await repository.replace(mark("10000001", "Caf\u00E9 Society"));
  await repository.replace(mark("10000002", "Cafe\u0301"));
  await repository.replace(mark("10000003", "THE CAF\u00C9 SOCIETY CLUB", { statusCode: "626" }));
  await repository.replace(mark("10000004", "TERMINAL", { sourceTransactionDate: "2026-07-09" }));
  await repository.replace(
    mark("10000005", "TERMINAL CLUB", { sourceTransactionDate: "2026-07-11" })
  );
  await repository.replace(
    mark("10000006", "TERMINAL SOCIETY", { sourceTransactionDate: "2026-07-11" })
  );
  await repository.replace(mark("10000007", "50% SYMBOL"));
  await repository.replace(mark("10000008", "50X SYMBOL"));
  await repository.replace(mark("10000009", "A_B SYMBOL"));
  await repository.replace(mark("10000010", "AXB SYMBOL"));
  await repository.replace(mark("10000011", "PATH\\MARK SYMBOL"));
  await repository.replace(mark("10000012", "PATHXMARK SYMBOL"));
  await repository.replace(mark("10000013", "ᴬ"));
  await repository.replace(
    mark("10000014", "EMBLEMZETA", {
      markDrawingCode: "2",
      sourceTransactionDate: "2026-07-08",
    })
  );
  await repository.replace(mark("11000001", "Naïve 東京 Club"));
  await repository.replace(mark("11000002", "Naïve 東京"));
  await repository.replace(mark("11000003", "東京 Club"));
  await repository.replace(mark("11000004", "Naïve"));
  await repository.replace(mark("11000005", "東京"));
  await repository.replace(mark("11000006", "Club"));
  await repository.replace(mark("11000007", "Naïve Club"));
  await repository.replace(mark("11000008", "Naïve"));
  await repository.replace(mark("11000009", "PUNCTALPHA PUNCTBETA"));
  await repository.replace(mark("11000010", "PUNCTALPHA"));
  await repository.replace(mark("11000011", "PUNCTBETA"));
  await repository.replace(mark("11000012", "IT'S FINE"));
  await repository.replace(mark("11000013", "ITS FINE"));
  await repository.replace(mark("11000014", "IT S FINE"));
  await repository.replace({
    ...mark("50000001", "FILED REPORT MARK", {
      filingDate: reportWindow.from,
    }),
    goodsServices: [
      { text: "Color is not claimed as a feature of the mark.", typeCode: "CC0000" },
      { text: "shirts and sweatshirts", typeCode: "GS0251" },
    ],
  });
  await repository.replace(
    mark("50000002", "REGISTERED REPORT MARK", {
      registrationDate: reportWindow.to,
      registrationNumber: "4000002",
    })
  );
  await repository.replace(
    mark("50000003", "OPPOSITION REPORT MARK", {
      statusCode: "686",
    })
  );
  await repository.replace(
    mark("50000004", "FILTERED FILED REPORT MARK", {
      filingDate: reportWindow.to,
      markDrawingCode: "2",
      registrationNumber: "5000004",
      sourceTransactionDate: "2026-07-08",
      statusCode: "626",
    })
  );
  await database`
    insert into mark ${database(
      Array.from({ length: 26 }, (_, index) => ({
        filing_date: reportWindow.from,
        mark_drawing_code: "4",
        normalization_version: "uspto-normalization-v1",
        serial_number: String(51_000_001 + index),
        source_filename: "test.zip",
        source_physical_record_index: index + 1,
        source_product: "TRTYRAP",
        source_sha256: "a".repeat(64),
        source_transaction_date: "2026-07-09",
        status_code: "616",
        word_mark: `REPORT PAGE ${index + 1}`,
      }))
    )}
  `;
  await repository.replace(
    mark("30000001", "POLICY ACTIVE 25", {
      markDrawingCode: "4",
      registrationNumber: "3000001",
      statusCode: "616",
    })
  );
  await repository.replace(
    mark("30000002", "POLICY DESIGN", { markDrawingCode: "2", statusCode: "616" })
  );
  await repository.replace({
    ...mark("30000003", "POLICY INACTIVE 25", { statusCode: "616" }),
    classes: [{ internationalCode: "025", statusCode: "8", statusDate: "2026-07-10" }],
  });
  await repository.replace({
    ...mark("30000004", "POLICY DEAD 25", { statusCode: "626" }),
    classes: [{ internationalCode: "025", statusCode: "8", statusDate: "2026-07-10" }],
  });
  await repository.replace(mark("30000005", "POLICY UNKNOWN 25", { statusCode: "000" }));
  await repository.replace({
    ...mark("30000006", "POLICY REPEATED 25", { statusCode: "616" }),
    classes: [
      { internationalCode: "025", statusCode: "6", statusDate: "2026-07-10" },
      { internationalCode: "025", statusCode: "6", statusDate: "2026-07-11" },
    ],
  });
  await repository.replace(mark("30000007", "POLICY INDIFFERENT 622", { statusCode: "622" }));
  await repository.replace(mark("30000008", "POLICY INDIFFERENT 715", { statusCode: "715" }));
  await repository.replace(mark("30000009", "POLICY INDIFFERENT 970", { statusCode: "970" }));
  await repository.replace(mark("30000010", "POLICY NULL STATUS", { statusCode: null }));
  await repository.replace(mark("30000011", "POLICY FUTURE STATUS", { statusCode: "999" }));
  await database`
    insert into mark ${database(
      Array.from({ length: 27 }, (_, index) => ({
        mark_drawing_code: "4",
        normalization_version: "uspto-normalization-v1",
        registration_number: String(2_000_001 + index),
        serial_number: String(20_000_001 + index),
        source_filename: "test.zip",
        source_physical_record_index: index + 1,
        source_product: "TRTYRAP",
        source_sha256: "a".repeat(64),
        source_transaction_date: "2026-07-10",
        status_code: "616",
        word_mark: `PAGINATION ${String(index + 1).padStart(2, "0")}`,
      }))
    )}
  `;
  await database`
    insert into mark_class (serial_number, ordinal, international_code, status_code, status_date,
      source_product, source_filename, source_sha256, source_physical_record_index)
    select serial_number, 1, '025', '6', '2026-07-10',
      source_product, source_filename, source_sha256, source_physical_record_index
    from mark where word_mark like 'PAGINATION %'
  `;
  await database`
    insert into mark ${database(
      Array.from({ length: 27 }, (_, index) => ({
        mark_drawing_code: "4",
        normalization_version: "uspto-normalization-v1",
        registration_number: String(6_000_001 + index),
        serial_number: String(22_000_001 + index),
        source_filename: "test.zip",
        source_physical_record_index: index + 1,
        source_product: "TRTYRAP",
        source_sha256: "a".repeat(64),
        source_transaction_date: "2026-07-10",
        status_code: "616",
        word_mark: "SPLIT PAGE",
      }))
    )}
  `;
  await database`
    insert into mark_class (serial_number, ordinal, international_code, status_code, status_date,
      source_product, source_filename, source_sha256, source_physical_record_index)
    select serial_number, 1, '025', '6', '2026-07-10',
      source_product, source_filename, source_sha256, source_physical_record_index
    from mark where word_mark = 'SPLIT PAGE'
  `;
  await repository.replace(
    mark("20000028", "PAGINATION WRONG STATUS", {
      registrationNumber: "2000028",
      statusCode: "626",
    })
  );
  await repository.replace(
    mark("20000030", "PAGINATION WRONG TYPE", {
      markDrawingCode: "2",
      registrationNumber: "2000030",
    })
  );
  await repository.replace(mark("20000031", "PAGINATION UNREGISTERED"));
  await database`
    update data_state
    set version = 7
    where id = 'uspto'
  `;
  await database`
    insert into source_artifact (
      id, product, filename, expected_bytes, source_from_date, source_to_date, updated_at
    ) values
      ('81000000-0000-4000-8000-000000000001', 'TRTDXFAP', 'source-part-01.zip',
        1, '2026-01-01', '2026-01-01', '2026-07-18T03:00:00Z'),
      ('81000000-0000-4000-8000-000000000002', 'TRTDXFAP', 'source-part-02.zip',
        1, '2026-01-02', '2026-01-02', '2026-07-18T02:00:00Z'),
      ('81000000-0000-4000-8000-000000000003', 'TRTDXFAP', 'source-part-03.zip',
        1, '2026-01-03', '2026-01-03', '2026-07-18T01:00:00Z')
  `;
  server = await buildServer({
    access: fakeTmterminalAccess({
      api: (token) =>
        token === "key-assertion"
          ? Promise.resolve(
              authorizedAccess("00000000-0000-4000-8000-000000000001", "mbu_prd65", "api_key")
            )
          : Promise.reject(new ServiceAccessError("unauthenticated")),
      interactive: (token) => {
        let credentialKind: "api_key" | "session" | undefined;
        if (token === "interactive-assertion") {
          credentialKind = "session";
        } else if (token === "key-assertion") {
          credentialKind = "api_key";
        }
        if (!credentialKind) {
          return Promise.reject(new ServiceAccessError("unauthenticated"));
        }
        return Promise.resolve(
          authorizedAccess("00000000-0000-4000-8000-000000000001", "mbu_prd65", credentialKind)
        );
      },
    }),
    databaseUrl,
    devOperatorMerchbaseUserId: "mbu_prd65",
    logger: false,
  });
}, 30_000);

afterAll(async () => {
  await server?.close();
  await database.end({ timeout: 1 });
});

function search(input: Record<string, unknown>, assertion = "interactive-assertion") {
  return server.inject({
    headers: {
      "cf-access-jwt-assertion": assertion,
      host: assertion === "key-assertion" ? "tmterminal-api.merchbase.co" : "localhost",
    },
    method: "GET",
    url: `/api/trpc/marks.search?input=${encodeURIComponent(JSON.stringify(input))}`,
  });
}

function listMarks(input: Record<string, unknown>) {
  return server.inject({
    headers: { "cf-access-jwt-assertion": "interactive-assertion" },
    method: "GET",
    url: `/api/trpc/marks.list?input=${encodeURIComponent(JSON.stringify(input))}`,
  });
}

function matchTexts(input: Record<string, unknown>) {
  return server.inject({
    headers: { "cf-access-jwt-assertion": "interactive-assertion" },
    method: "GET",
    url: `/api/trpc/marks.match?input=${encodeURIComponent(JSON.stringify(input))}`,
  });
}

function bulkCheck(input: Record<string, unknown>) {
  return server.inject({
    headers: { "cf-access-jwt-assertion": "interactive-assertion" },
    method: "GET",
    url: `/api/trpc/marks.bulkCheck?input=${encodeURIComponent(JSON.stringify(input))}`,
  });
}

function operatorArtifacts(input: Record<string, unknown>) {
  return server.inject({
    headers: { "cf-access-jwt-assertion": "interactive-assertion" },
    method: "GET",
    url: `/api/trpc/ops.sync.artifacts?input=${encodeURIComponent(JSON.stringify(input))}`,
  });
}

test("public status exposes catalog activity without operator diagnostics", async () => {
  const response = await server.inject({ method: "GET", url: "/api/status" });
  const status = response.json();

  expect(response.statusCode).toBe(200);
  expect(status.catalog.earliestFilingDate).toBe("2026-01-01");
  expect(status.catalog.totalMarkCount).toBeGreaterThan(0);
  expect(status.source.applicationActivity).toHaveLength(30);
  expect(status.attention).toBeUndefined();
  expect(status.provider).toBeUndefined();

  const privateResponse = await server.inject({
    method: "GET",
    url: `/api/trpc/ops.sync.artifacts?input=${encodeURIComponent(
      JSON.stringify({ limit: 1, offset: 0 })
    )}`,
  });
  expect(privateResponse.statusCode).toBe(401);
});

test("trademark activity separates new applications from application updates", async () => {
  const activity = await readTrademarkApplicationActivity(database, "2026-07-11");
  const julyTenth = activity.find((point) => point.date === "2026-07-10");

  expect(activity).toHaveLength(30);
  expect(julyTenth?.applicationUpdates).toBeGreaterThan(0);
  expect(julyTenth?.newApplications).toBe(0);
});

test("operator artifact pagination orders source files newest first", async () => {
  await database`
    update source_artifact set updated_at = '2026-07-18T04:00:00Z'
    where filename = 'source-part-01.zip'
  `;
  await database`
    insert into source_artifact (
      id, product, filename, expected_bytes, source_from_date, source_to_date
    ) values (
      '81000000-0000-4000-8000-000000000004', 'TRTDXFAP', 'source-part-04.zip',
      1, '2026-01-04', '2026-01-04'
    )
  `;
  const first = await operatorArtifacts({ limit: 2, offset: 0 });
  const second = await operatorArtifacts({ limit: 2, offset: 2 });

  expect(first.statusCode).toBe(200);
  expect(first.json().result.data.items.map((item: { filename: string }) => item.filename)).toEqual(
    ["source-part-04.zip", "source-part-03.zip"]
  );
  expect(
    second.json().result.data.items.map((item: { filename: string }) => item.filename)
  ).toEqual(["source-part-02.zip", "source-part-01.zip"]);
});

test("operator status presents processed cleanup and actionable source failures", async () => {
  await database`
    update source_artifact set download_state = 'downloaded', application_state = 'complete',
      physical_record_count = 155000, projected_mark_count = 221, sha256 = ${"a".repeat(64)},
      application_completed_at = current_timestamp, applied_record_count = 155000,
      updated_at = '2026-07-18T04:00:00Z'
    where filename = 'source-part-01.zip'
  `;
  await database`
    update source_artifact set download_state = 'blocked', application_state = 'needs_attention',
      current_error = 'provider rejected download',
      download_response_state = jsonb_build_object(
        'status', 429,
        'providerRequestCount', 15,
        'retryAfterSeconds', 604800,
        'observedAt', '2026-07-18T05:00:00.000Z',
        'retryNotBefore', '2026-07-25T05:00:00.000Z'
      ),
      updated_at = '2026-07-18T05:00:00Z'
    where filename = 'source-part-02.zip'
  `;
  const service = createOperatorSyncService(database);

  const [status, page, attentionPage] = await Promise.all([
    service.status(),
    service.artifacts({ limit: 25, offset: 0 }),
    service.artifacts({ filter: "needs-attention", limit: 25, offset: 0 }),
  ]);
  const [catalog] = await database<Array<{ totalMarkCount: number }>>`
    select count(*)::int as "totalMarkCount" from mark
  `;

  expect(status.source.latestProcessedDate).toBe("2026-01-01");
  expect(status.catalog.earliestFilingDate).toBe("2026-01-01");
  expect(status.catalog).toMatchObject(catalog ?? {});
  expect(status.source.applicationActivity).toHaveLength(30);
  expect(status.source.applicationActivity.at(-1)).toEqual({
    applicationUpdates: 0,
    date: "2026-01-01",
    newApplications: 44,
  });
  expect(status.attention).toMatchObject({
    items: [
      {
        filename: "source-part-02.zip",
        httpStatus: 429,
        providerRequestCount: 15,
        retryNotBefore: "2026-07-25T05:00:00.000Z",
        stage: "download",
      },
    ],
    total: 1,
  });
  expect(page.counts).toEqual({
    all: 4,
    needsAttention: 1,
  });
  expect(attentionPage.total).toBe(1);
  expect(attentionPage.items.map((item) => item.filename)).toEqual(["source-part-02.zip"]);
  expect(page.items.find((item) => item.filename === "source-part-01.zip")).toMatchObject({
    physicalRecordCount: 155_000,
    projectedMarkCount: 221,
    storageState: "cleaned-up",
  });
});

test("operator status includes a stopped ingestion worker", async () => {
  await database`
    update worker_status set current_error = 'artifact disk is full',
      last_heartbeat_at = current_timestamp where id = 'uspto'
  `;
  try {
    const status = await createOperatorSyncService(database).status();
    expect(status.attention.items[0]).toMatchObject({
      artifactId: "worker",
      filename: "Ingestion worker",
      message: "artifact disk is full",
      stage: "worker",
    });
    expect(status.attention.total).toBe(2);
  } finally {
    await database`update worker_status set current_error = null where id = 'uspto'`;
  }
});

test("operator status reports a worker that never heartbeated", async () => {
  await database`
    update worker_status set current_error = null, last_heartbeat_at = null,
      updated_at = current_timestamp - interval '6 minutes' where id = 'uspto'
  `;

  const status = await createOperatorSyncService(database).status();

  expect(status.attention.items[0]).toMatchObject({
    artifactId: "worker",
    filename: "Ingestion worker",
    message: "The ingestion worker has not reported activity in more than five minutes.",
    stage: "worker",
  });
});

test("list returns source transaction activity in stable pages", async () => {
  const first = await listMarks({});
  const missingVersion = await listMarks({ offset: 25 });
  const second = await listMarks({ expectedDataVersion: "7", offset: 25 });

  expect(first.statusCode).toBe(200);
  expect(first.json().result.data).toMatchObject({
    limit: 25,
    meta: { dataVersion: "7" },
    offset: 0,
    total: 126,
  });
  expect(first.json().result.data.items.slice(0, 2)).toEqual([
    expect.objectContaining({ serialNumber: "10000005" }),
    expect.objectContaining({ serialNumber: "10000006" }),
  ]);
  expect(first.json().result.data.items).toHaveLength(25);
  expect(missingVersion.statusCode).toBe(400);
  expect(second.statusCode).toBe(200);
  expect(second.json().result.data).toMatchObject({ limit: 25, offset: 25, total: 126 });
  expect(
    new Set(
      [...first.json().result.data.items, ...second.json().result.data.items].map(
        (item: { serialNumber: string }) => item.serialNumber
      )
    ).size
  ).toBe(50);
});

test("list returns a typed conflict after live data changes", async () => {
  await database`update data_state set version = 8 where id = 'uspto'`;
  const response = await listMarks({ expectedDataVersion: "7", offset: 25 });
  await database`update data_state set version = 7 where id = 'uspto'`;

  expect(response.statusCode).toBe(409);
  expect(response.json().error.data.code).toBe("CONFLICT");
});

test("text matching returns every live overlap with JavaScript UTF-16 offsets", async () => {
  const text = "💻 TERMINAL CLUB—terminal EMBLEMZETA";
  const response = await matchTexts({ texts: [{ id: "title", text }] });
  const [result] = response.json().result.data.texts as Array<{
    id: string;
    matches: Array<{
      end: number;
      start: number;
      trademarks: Array<{ serialNumber: string }>;
    }>;
    text: string;
  }>;
  if (!result) {
    throw new Error("Text match result is unavailable");
  }
  const { matches } = result;
  const flattened = matches.flatMap((match) =>
    match.trademarks.map((trademark) => ({
      end: match.end,
      serialNumber: trademark.serialNumber,
      start: match.start,
    }))
  );

  expect(response.statusCode).toBe(200);
  expect(response.json().result.data.meta).toEqual({
    dataVersion: "7",
  });
  expect(result).toMatchObject({ id: "title", text });
  expect(
    flattened.map((match) => [
      match.serialNumber,
      match.start,
      match.end,
      text.slice(match.start, match.end),
    ])
  ).toEqual([
    ["10000005", 3, 16, "TERMINAL CLUB"],
    ["10000004", 3, 11, "TERMINAL"],
    ["11000006", 12, 16, "CLUB"],
    ["10000004", 17, 25, "terminal"],
    ["10000014", 26, 36, "EMBLEMZETA"],
  ]);
});

test("text matching evaluates named documents in one stable snapshot", async () => {
  const response = await matchTexts({
    texts: [
      { id: "title", text: "TERMINAL CLUB" },
      { id: "brand", text: "Cafe\u0301 Society" },
    ],
    type: "text",
  });
  const results = response.json().result.data.texts as Array<{
    id: string;
    matches: Array<{
      end: number;
      start: number;
      trademarks: Array<{ serialNumber: string }>;
    }>;
  }>;

  expect(response.statusCode).toBe(200);
  expect(results.map((result) => result.id)).toEqual(["title", "brand"]);
  expect(
    results.map((result) =>
      result.matches.flatMap((match) => match.trademarks.map((trademark) => trademark.serialNumber))
    )
  ).toEqual([
    ["10000005", "10000004", "11000006"],
    ["10000001", "10000002"],
  ]);
});

test("bulk screening preserves query order and counts live exact and partial matches", async () => {
  const response = await bulkCheck({
    queries: [
      { id: "clear", query: "NO MARK LIKE THIS" },
      { id: "exact", query: "TERMINAL" },
      { id: "partial", query: "CAFE\u0301" },
    ],
  });

  expect(response.statusCode).toBe(200);
  expect(response.json().result.data).toEqual({
    meta: { dataVersion: "7" },
    queries: [
      {
        id: "clear",
        liveMatches: { exact: 0, partial: 0 },
        query: "NO MARK LIKE THIS",
      },
      {
        id: "exact",
        liveMatches: { exact: 1, partial: 2 },
        query: "TERMINAL",
      },
      {
        id: "partial",
        liveMatches: { exact: 1, partial: 1 },
        query: "CAFE\u0301",
      },
    ],
  });
});

test("bulk screening counts on the punctuation-folded key", async () => {
  const response = await bulkCheck({
    queries: [
      { id: "apostrophe", query: "it's fine" },
      { id: "hyphen", query: "ITS-FINE" },
      { id: "word", query: "fine" },
      { id: "punctuation", query: "!!!" },
    ],
  });

  expect(response.statusCode).toBe(200);
  expect(
    response
      .json()
      .result.data.queries.map(({ id, liveMatches }: Record<string, unknown>) => [id, liveMatches])
  ).toEqual([
    ["apostrophe", { exact: 2, partial: 0 }],
    ["hyphen", { exact: 2, partial: 0 }],
    ["word", { exact: 0, partial: 3 }],
    ["punctuation", { exact: 0, partial: 0 }],
  ]);
});

test("screening carries drawing codes for each matching mark in one or several texts", async () => {
  const text = "EMBLEMZETA TERMINAL";
  const screen = (input: object) =>
    server.inject({
      headers: { "cf-access-jwt-assertion": "interactive-assertion" },
      method: "GET",
      url: `/api/trpc/marks.screen?input=${encodeURIComponent(JSON.stringify(input))}`,
    });
  const [single, batch] = await Promise.all([
    screen({ text }),
    screen({ texts: [{ id: "title", text }] }),
  ]);
  expect([single.statusCode, batch.statusCode]).toEqual([200, 200]);
  for (const marks of [
    single.json().result.data.trademarks,
    batch.json().result.data.texts[0].trademarks,
  ]) {
    expect(marks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ markDrawingCode: "2", serialNumber: "10000014" }),
        expect.objectContaining({ markDrawingCode: "4", serialNumber: "10000004" }),
      ])
    );
  }
});

test("text matching groups trademark records on the same occurrence", async () => {
  const response = await matchTexts({
    texts: [{ id: "title", text: "Naïve" }],
  });
  const matches = response.json().result.data.texts[0].matches as Array<{
    end: number;
    start: number;
    trademarks: Array<{ serialNumber: string }>;
  }>;

  expect(response.statusCode).toBe(200);
  expect(matches).toEqual([
    expect.objectContaining({
      trademarks: expect.arrayContaining([
        expect.objectContaining({ serialNumber: "11000004" }),
        expect.objectContaining({ serialNumber: "11000008" }),
      ]),
    }),
  ]);
});

test("text matching normalizes Unicode without destabilizing consumer slicing", async () => {
  const text = "Cafe\u0301 Society";
  const response = await matchTexts({ texts: [{ id: "body", text }], type: "text" });
  const matches = response.json().result.data.texts[0].matches as Array<{
    end: number;
    start: number;
    trademarks: Array<{ serialNumber: string }>;
  }>;

  expect(response.statusCode).toBe(200);
  expect(
    matches.flatMap((match) =>
      match.trademarks.map((trademark) => [
        trademark.serialNumber,
        text.slice(match.start, match.end),
      ])
    )
  ).toEqual([
    ["10000001", "Cafe\u0301 Society"],
    ["10000002", "Cafe\u0301"],
  ]);
});

test("text matching applies only its explicit mark type filter", async () => {
  const response = await matchTexts({
    texts: [{ id: "body", text: "emblemzeta" }],
    type: "design",
  });

  expect(response.statusCode).toBe(200);
  expect(response.json().result.data.texts[0].matches).toEqual([
    expect.objectContaining({
      end: 10,
      start: 0,
      trademarks: [expect.objectContaining({ serialNumber: "10000014" })],
    }),
  ]);
});

test("Multi returns the same page through interactive and API-key credentials", async () => {
  const input = { mode: "multi", query: "terminal", status: "live" };
  const interactive = await search(input);
  const apiKey = await search(input, "key-assertion");
  const anonymous = await search(input, "");

  expect(apiKey.statusCode).toBe(200);
  expect(apiKey.json().result.data).toEqual(interactive.json().result.data);
  expect(anonymous.statusCode).toBe(401);
  expect(anonymous.json().error.data.code).toBe("UNAUTHORIZED");
});

test("Multi normalizes one literal Unicode query and keeps exact and partial independent", async () => {
  const exact = await search({ match: "exact", mode: "multi", query: "  CAFE\u0301  " });
  const partial = await search({ match: "partial", mode: "multi", query: "  CAFE\u0301  " });
  const both = await search({ match: "both", mode: "multi", query: "  CAFE\u0301  " });

  expect(exact.statusCode).toBe(200);
  expect(exact.json().result.data).toMatchObject({
    items: [{ match: "exact", serialNumber: "10000002", wordMark: "Cafe\u0301" }],
    limit: 25,
    liveMatchCounts: { exact: 1, partial: 0 },
    meta: { dataVersion: "7" },
    offset: 0,
    total: 1,
  });
  expect(
    partial.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000001", "10000003"]);
  expect(
    both
      .json()
      .result.data.items.map((item: { match: string; serialNumber: string }) => [
        item.serialNumber,
        item.match,
      ])
  ).toEqual([
    ["10000002", "exact"],
    ["10000001", "partial"],
    ["10000003", "partial"],
  ]);
});

test("Multi result excerpts prefer goods statements over source color claims", async () => {
  const response = await search({ match: "exact", mode: "multi", query: "FILED REPORT MARK" });

  expect(response.statusCode).toBe(200);
  expect(response.json().result.data.items[0]?.goodsServicesExcerpt).toBe("shirts and sweatshirts");
});

test("Multi lowercases compatibility characters after NFKC", async () => {
  const exact = await search({ match: "exact", mode: "multi", query: "a" });

  expect(exact.statusCode).toBe(200);
  expect(exact.json().result.data).toMatchObject({
    items: [{ match: "exact", serialNumber: "10000013", wordMark: "ᴬ" }],
    total: 1,
  });
});

test("Split searches every adjacent Unicode word-token combination in stable relevance order", async () => {
  const response = await search({ mode: "split", query: "  NAI\u0308VE—東京, club  " });

  expect(response.statusCode).toBe(200);
  expect(response.json().result.data).toMatchObject({
    items: [
      { match: "exact", serialNumber: "11000001" },
      { match: "exact", serialNumber: "11000002" },
      { match: "exact", serialNumber: "11000003" },
      { match: "exact", serialNumber: "11000004" },
      { match: "exact", serialNumber: "11000008" },
      { match: "exact", serialNumber: "11000005" },
      { match: "exact", serialNumber: "11000006" },
    ],
    meta: { dataVersion: "7" },
    total: 7,
  });
  expect(
    response.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).not.toContain("11000007");
});

test("Split rejects punctuation-only queries and Multi-only match selection", async () => {
  const punctuation = await search({ mode: "split", query: "—!?" });
  const match = await search({ match: "exact", mode: "split", query: "terminal club" });

  expect(punctuation.statusCode).toBe(400);
  expect(punctuation.json().error.data.code).toBe("BAD_REQUEST");
  expect(match.statusCode).toBe(400);
  expect(match.json().error.data.code).toBe("BAD_REQUEST");
});

test("Split treats retained word punctuation as token separators", async () => {
  const responses = await Promise.all(
    ["punctalpha.punctbeta", "punctalpha_punctbeta"].map((query) =>
      search({ mode: "split", query })
    )
  );

  for (const response of responses) {
    expect(response.statusCode).toBe(200);
    expect(
      response.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
    ).toEqual(["11000009", "11000010", "11000011"]);
  }
});

test("Split drops apostrophes instead of splitting on them", async () => {
  const responses = await Promise.all(
    ["it's fine", "ITS FINE", "It\u2019s  fine!", "punctalpha'punctbeta"].map((query) =>
      search({ mode: "split", query })
    )
  );
  const serials = responses.map((response) => {
    expect(response.statusCode).toBe(200);
    return response
      .json()
      .result.data.items.map((item: { serialNumber: string }) => item.serialNumber);
  });

  expect(serials).toEqual([
    ["11000012", "11000013"],
    ["11000012", "11000013"],
    ["11000012", "11000013"],
    ["11000010", "11000011"],
  ]);
});

test("text matching folds apostrophes and punctuation in each named document", async () => {
  const text = "It's fine. its-fine";
  const response = await matchTexts({
    texts: [
      { id: "apostrophe", text },
      { id: "spaced", text: "it s fine" },
    ],
  });
  const results = response.json().result.data.texts as Array<{
    id: string;
    matches: Array<{ end: number; start: number; trademarks: Array<{ serialNumber: string }> }>;
  }>;

  expect(response.statusCode).toBe(200);
  expect(
    results.map(({ id, matches }) => [
      id,
      matches
        .filter(({ trademarks }) => trademarks.length > 0)
        .map(({ end, start, trademarks }) => [
          (id === "apostrophe" ? text : "it s fine").slice(start, end),
          trademarks.map((trademark) => trademark.serialNumber),
        ]),
    ])
  ).toEqual([
    [
      "apostrophe",
      [
        ["It's fine", ["11000012", "11000013"]],
        ["its-fine", ["11000012", "11000013"]],
      ],
    ],
    ["spaced", [["it s fine", ["11000014"]]]],
  ]);
});

test("Wildcard matches the whole normalized mark and treats SQL pattern characters literally", async () => {
  const whole = await search({ mode: "wildcard", query: "terminal" });
  const zeroOrMore = await search({ mode: "wildcard", query: "terminal*club" });
  const percent = await search({ mode: "wildcard", query: "*50% symbol" });
  const underscore = await search({ mode: "wildcard", query: "a_b symbol*" });
  const backslash = await search({ mode: "wildcard", query: "path\\mark*" });

  expect(
    whole.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000004"]);
  expect(
    zeroOrMore.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000005"]);
  expect(
    percent.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000007"]);
  expect(
    underscore.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000009"]);
  expect(
    backslash.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000011"]);
});

test("Wildcard rejects unindexed degenerate patterns and Multi-only match selection", async () => {
  const onlyStars = await search({ mode: "wildcard", query: "***" });
  const shortRuns = await search({ mode: "wildcard", query: "*a*b*" });
  const sqlMetacharactersOnly = await search({ mode: "wildcard", query: "%_\\*" });
  const match = await search({ match: "partial", mode: "wildcard", query: "terminal*" });

  expect(onlyStars.statusCode).toBe(400);
  expect(onlyStars.json().error.data.code).toBe("BAD_REQUEST");
  expect(shortRuns.statusCode).toBe(400);
  expect(shortRuns.json().error.data.code).toBe("BAD_REQUEST");
  expect(sqlMetacharactersOnly.statusCode).toBe(400);
  expect(sqlMetacharactersOnly.json().error.data.code).toBe("BAD_REQUEST");
  expect(match.statusCode).toBe(400);
  expect(match.json().error.data.code).toBe("BAD_REQUEST");
});

test("Split and Wildcard preserve filters, count, and pinned 25-item pagination", async () => {
  const filters = { registered: "yes", status: "live", type: "text" };
  const pages = await Promise.all(
    [
      { mode: "split", query: "split page" },
      { mode: "wildcard", query: "split*" },
    ].map((input) =>
      Promise.all([
        search({ ...filters, ...input }),
        search({
          ...filters,
          ...input,
          expectedDataVersion: "7",
          offset: 25,
        }),
      ])
    )
  );

  for (const [first, second] of pages) {
    expect(first.statusCode).toBe(200);
    expect(first.json().result.data).toMatchObject({ limit: 25, offset: 0, total: 27 });
    expect(first.json().result.data.items).toHaveLength(25);
    expect(second.statusCode).toBe(200);
    expect(second.json().result.data).toMatchObject({ offset: 25, total: 27 });
    expect(second.json().result.data.items).toHaveLength(2);
  }
});

test("search modes never interpret exact identity fields as word-mark matches", async () => {
  const inputs = [
    { mode: "multi", query: "10000004" },
    { mode: "split", query: "10000004" },
    { mode: "wildcard", query: "10000004" },
    { mode: "multi", query: "3000001" },
    { mode: "split", query: "3000001" },
    { mode: "wildcard", query: "3000001" },
  ];

  const responses = await Promise.all(inputs.map((input) => search(input)));
  for (const response of responses) {
    expect(response.statusCode).toBe(200);
    expect(response.json().result.data).toMatchObject({ items: [], total: 0 });
  }
});

test("exact lookups return not found when an identity is absent", async () => {
  const absentSerial = await server.inject({
    headers: { "cf-access-jwt-assertion": "interactive-assertion" },
    method: "GET",
    url: `/api/trpc/marks.get?input=${encodeURIComponent(JSON.stringify({ serialNumber: "99999999" }))}`,
  });
  const absentRegistration = await server.inject({
    headers: { "cf-access-jwt-assertion": "interactive-assertion" },
    method: "GET",
    url: `/api/trpc/marks.get?input=${encodeURIComponent(JSON.stringify({ registrationNumber: "9999999" }))}`,
  });
  expect(absentSerial.statusCode).toBe(404);
  expect(absentSerial.json().error.data.code).toBe("NOT_FOUND");
  expect(absentRegistration.statusCode).toBe(404);
  expect(absentRegistration.json().error.data.code).toBe("NOT_FOUND");
});

test("exact mark detail reports the stored parser provenance", async () => {
  const response = await server.inject({
    headers: { "cf-access-jwt-assertion": "interactive-assertion" },
    method: "GET",
    url: `/api/trpc/marks.get?input=${encodeURIComponent(JSON.stringify({ serialNumber: "10000001" }))}`,
  });

  expect(response.statusCode).toBe(200);
  expect(response.json().result.data.provenance.versions.projection).toBe("uspto-projection-v1");
});

test("Multi folds percent, underscore, and backslash like other punctuation", async () => {
  const percent = await search({ match: "partial", mode: "multi", query: "50%" });
  const underscore = await search({ match: "partial", mode: "multi", query: "A_B" });
  const backslash = await search({ match: "partial", mode: "multi", query: "PATH\\MARK" });

  expect(
    percent.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000007", "10000008"]);
  expect(
    underscore.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000009"]);
  expect(
    backslash.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000011"]);
});

test("Multi matches apostrophe variants and finds nothing for punctuation alone", async () => {
  const exact = await search({ match: "exact", mode: "multi", query: "it's fine" });
  const partial = await search({ match: "partial", mode: "multi", query: "fine" });
  const punctuation = await search({ mode: "multi", query: "!!!" });
  const serials = (response: Awaited<ReturnType<typeof search>>) =>
    response.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber);

  expect(serials(exact)).toEqual(["11000012", "11000013"]);
  expect(serials(partial).sort()).toEqual(["11000012", "11000013", "11000014"]);
  expect(punctuation.statusCode).toBe(200);
  expect(punctuation.json().result.data.total).toBe(0);
});

test("activity sorts use source transaction date and serial-number tie-breakers", async () => {
  const newest = await search({ mode: "multi", query: "terminal", sort: "newest-activity" });
  const oldest = await search({ mode: "multi", query: "terminal", sort: "oldest-activity" });

  expect(
    newest.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000005", "10000006", "10000004"]);
  expect(
    oldest.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["10000004", "10000005", "10000006"]);
});

test("continuations are fixed at 25 items and reject a changed data version", async () => {
  const filters = { registered: "yes", status: "live", type: "text" };
  const first = await search({ ...filters, mode: "multi", query: "pagination" });
  const missingVersion = await search({
    ...filters,
    mode: "multi",
    offset: 25,
    query: "pagination",
  });
  const second = await search({
    ...filters,
    expectedDataVersion: "7",
    mode: "multi",
    offset: 25,
    query: "pagination",
  });
  await database`update data_state set version = 8 where id = 'uspto'`;
  const conflict = await search({
    ...filters,
    expectedDataVersion: "7",
    mode: "multi",
    offset: 25,
    query: "pagination",
  });
  await database`update data_state set version = 7 where id = 'uspto'`;

  expect(first.json().result.data).toMatchObject({ limit: 25, offset: 0, total: 27 });
  expect(first.json().result.data.items).toHaveLength(25);
  expect(missingVersion.statusCode).toBe(400);
  expect(missingVersion.json().error.data.code).toBe("BAD_REQUEST");
  expect(second.json().result.data).toMatchObject({ offset: 25, total: 27 });
  expect(second.json().result.data.items).toHaveLength(2);
  expect(conflict.statusCode).toBe(409);
  expect(conflict.json().error).toMatchObject({
    data: { code: "CONFLICT" },
    message: "Trademark data changed during pagination",
  });
});

test("status and type filters apply to live Class 025 data", async () => {
  const live = await search({
    mode: "multi",
    query: "policy",
    sort: "oldest-activity",
    status: "live",
  });
  const dead = await search({
    mode: "multi",
    query: "policy",
    sort: "oldest-activity",
    status: "dead",
  });
  const all = await search({
    mode: "multi",
    query: "policy",
    sort: "oldest-activity",
    status: "all",
  });
  const combined = await search({
    mode: "multi",
    query: "policy",
    registered: "no",
    sort: "oldest-activity",
    status: "live",
    type: "design",
  });

  expect(
    live
      .json()
      .result.data.items.map((item: { serialNumber: string; status: string }) => [
        item.serialNumber,
        item.status,
      ])
  ).toEqual([
    ["30000001", "live"],
    ["30000002", "live"],
    ["30000003", "live"],
    ["30000005", "unknown"],
    ["30000006", "live"],
    ["30000007", "unknown"],
    ["30000008", "unknown"],
    ["30000009", "unknown"],
    ["30000010", "unknown"],
    ["30000011", "unknown"],
  ]);
  expect(live.json().result.data.total).toBe(10);
  expect(
    dead.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["30000004"]);
  expect(
    all
      .json()
      .result.data.items.map((item: { serialNumber: string; status: string }) => [
        item.serialNumber,
        item.status,
      ])
  ).toEqual([
    ["30000001", "live"],
    ["30000002", "live"],
    ["30000003", "live"],
    ["30000004", "dead"],
    ["30000005", "unknown"],
    ["30000006", "live"],
    ["30000007", "unknown"],
    ["30000008", "unknown"],
    ["30000009", "unknown"],
    ["30000010", "unknown"],
    ["30000011", "unknown"],
  ]);
  expect(all.json().result.data.total).toBe(11);
  expect(
    combined.json().result.data.items.map((item: { serialNumber: string }) => item.serialNumber)
  ).toEqual(["30000002"]);
});

test("rejects the retired class-filter input", async () => {
  const response = await search({ classes: ["025"], mode: "multi", query: "terminal" });

  expect(response.statusCode).toBe(400);
  expect(response.json().error.data.code).toBe("BAD_REQUEST");
});

describe("at representative scale", () => {
  beforeAll(async () => {
    await database`
    insert into mark (
      serial_number,
      word_mark,
      status_code,
      source_transaction_date,
      normalization_version, source_product, source_filename, source_sha256, source_physical_record_index
    )
    select
      '4' || lpad(value::text, 7, '0'),
      'PLAN NEEDLE ' || lpad(value::text, 6, '0'),
      case when value % 10 = 0 then '616' else '626' end,
      '2026-07-10',
      'uspto-normalization-v1', 'TRTYRAP', 'plan.zip', ${"b".repeat(64)}, value
    from generate_series(1, 100000) value
  `;
    await database.unsafe("vacuum analyze mark");
  }, 60_000);

  test("representative-scale search modes use exact and trigram indexes", async () => {
    async function indexPlan(input: unknown) {
      const query = buildSearchQueries(searchInputSchema.parse(input));
      const plan = await database.unsafe(
        `explain (format json) ${query.items.text}`,
        query.items.values
      );
      return JSON.stringify(plan);
    }

    const generalExact = await indexPlan({
      match: "exact",
      mode: "multi",
      query: "plan needle 042421",
    });
    const generalPartial = await indexPlan({
      match: "partial",
      mode: "multi",
      query: "needle 042421",
    });
    const liveExact = await indexPlan({
      match: "exact",
      mode: "multi",
      query: "plan needle 042400",
      status: "live",
    });
    const livePartial = await indexPlan({
      match: "partial",
      mode: "multi",
      query: "needle 042400",
      status: "live",
    });
    const split = await indexPlan({
      mode: "split",
      query: "plan needle 042421",
    });
    const wildcard = await indexPlan({
      mode: "wildcard",
      query: "plan*042421",
    });
    const singularExact = await indexPlan({
      match: "exact",
      mode: "multi",
      query: "plan needles 042421",
      singular: true,
    });
    const singularLivePartial = await indexPlan({
      match: "partial",
      mode: "multi",
      query: "needles 042400",
      singular: true,
      status: "live",
    });

    expect(generalExact).toContain("mark_word_mark_folded_idx");
    expect(generalPartial).toContain("mark_word_mark_folded_trgm_idx");
    expect(liveExact).toContain("mark_live_word_mark_folded_idx");
    expect(livePartial).toContain("mark_live_word_mark_folded_trgm_idx");
    expect(split).toContain("mark_word_mark_folded_idx");
    const bulk = buildBulkCheckQuery({
      queries: [{ id: "plan", query: "needle 042400" }],
      singular: false,
      type: "all",
    });
    const bulkPlan = JSON.stringify(
      await database.unsafe(`explain (format json) ${bulk.text}`, bulk.values)
    );
    expect(bulkPlan).toContain("mark_live_word_mark_folded_trgm_idx");
    expect(singularExact).toContain("mark_word_mark_singular_idx");
    expect(singularLivePartial).toContain("mark_live_word_mark_folded_trgm_idx");
    expect(singularLivePartial).toContain("mark_live_word_mark_singular_trgm_idx");
    const singularBulk = buildBulkCheckQuery({
      queries: [{ id: "plan", query: "needles 042400" }],
      singular: true,
      type: "all",
    });
    const singularBulkPlan = JSON.stringify(
      await database.unsafe(`explain (format json) ${singularBulk.text}`, singularBulk.values)
    );
    expect(singularBulkPlan).toContain("mark_live_word_mark_singular_trgm_idx");
    expect(wildcard).toContain("mark_word_mark_normalized_trgm_idx");
  });
});
