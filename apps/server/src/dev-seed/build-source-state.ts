import { buildHexToken, buildUuid } from "./identifiers.ts";
import type { SeededRandom } from "./random.ts";
import { dayLabel, shiftDays, shiftMinutes } from "./time-offsets.ts";
import type { SeedRow, SeedSourceFile } from "./types.ts";

const dailyProduct = "TRTDXFAP";
const annualProduct = "TRTYRAP";
const annualBaselineAgeDays = 204;
const parserVersion = "uspto-projection-v2";
const blockedRetryMinutes = 47;

interface DailyShape {
  applied: boolean;
  kind:
    | "applying"
    | "awaiting-application"
    | "blocked"
    | "complete"
    | "deferred"
    | "needs-attention";
}

export interface SourceState {
  artifacts: SeedRow[];
  dataState: SeedRow[];
  files: SeedSourceFile[];
  latestProcessedDate: string;
  workerStatus: SeedRow[];
}

export function buildSourceState(input: {
  dayCount: number;
  now: Date;
  random: SeededRandom;
}): SourceState {
  const { now, random } = input;
  const artifacts: SeedRow[] = [];
  const files: SeedSourceFile[] = [];

  const annual = buildAnnualBaseline({ now, random });
  artifacts.push(annual.row);
  files.push(annual.file);

  for (let offset = input.dayCount; offset >= 1; offset -= 1) {
    const daily = buildDailyArtifact({ dayOffset: offset, now, random });
    artifacts.push(daily.row);
    if (daily.file) {
      files.push(daily.file);
    }
  }

  const latestProcessedDate = files
    .filter((file) => file.applied && file.product === dailyProduct)
    .map((file) => file.day)
    .sort((left, right) => left.localeCompare(right))
    .at(-1);
  if (!latestProcessedDate) {
    throw new Error("The dev seed produced no applied daily source file.");
  }

  return {
    artifacts,
    dataState: [
      {
        id: "uspto",
        last_successful_update_at: shiftMinutes(now, -random.int(9, 40)).toISOString(),
        version: 1000 + artifacts.length * 7,
      },
    ],
    files,
    latestProcessedDate,
    workerStatus: [buildWorkerStatus({ artifacts, now })],
  };
}

function dailyShape(dayOffset: number): DailyShape {
  switch (dayOffset) {
    case 1:
      return { applied: false, kind: "applying" } as const;
    case 3:
      return { applied: false, kind: "awaiting-application" } as const;
    case 5:
      return { applied: false, kind: "blocked" } as const;
    case 8:
      return { applied: false, kind: "needs-attention" } as const;
    case 11:
      return { applied: false, kind: "deferred" } as const;
    default:
      return { applied: true, kind: "complete" } as const;
  }
}

function buildDailyArtifact(input: { dayOffset: number; now: Date; random: SeededRandom }) {
  const { dayOffset, now, random } = input;
  const day = dayLabel(shiftDays(now, -dayOffset));
  const shape = dailyShape(dayOffset);
  const filename = `apc${day.replace(/-/gu, "")}.zip`;
  const sha256 = buildHexToken(random, 64);
  const expectedBytes = random.int(9_000_000, 41_000_000);
  const physicalRecordCount = random.int(3200, 9800);
  const updatedAt = shiftMinutes(now, -random.int(3, 180));

  const base: SeedRow = {
    application_completed_at: null,
    application_state: "pending",
    applied_record_count: 0,
    bytes: null,
    content_revision: 1,
    current_error: null,
    download_request_count: 0,
    download_response_state: null,
    download_state: "pending",
    downloaded_at: null,
    expected_bytes: expectedBytes,
    filename,
    id: buildUuid(random),
    object_key: null,
    parser_version: null,
    physical_record_count: 0,
    processing_disposition: "required",
    product: dailyProduct,
    projected_mark_count: 0,
    sha256: null,
    source_from_date: day,
    source_to_date: day,
    unresolved_record_count: 0,
    updated_at: updatedAt.toISOString(),
  };

  const downloaded: SeedRow = {
    ...base,
    bytes: expectedBytes,
    download_request_count: 1,
    download_state: "downloaded",
    downloaded_at: shiftMinutes(updatedAt, -random.int(4, 30)).toISOString(),
    sha256,
  };

  const row = applyShape({ base, downloaded, expectedBytes, physicalRecordCount, random, shape });

  return {
    file: shape.applied
      ? ({ applied: true, day, filename, product: dailyProduct, sha256 } satisfies SeedSourceFile)
      : null,
    row,
  };
}

function applyShape(input: {
  base: SeedRow;
  downloaded: SeedRow;
  expectedBytes: number;
  physicalRecordCount: number;
  random: SeededRandom;
  shape: DailyShape;
}): SeedRow {
  const { base, downloaded, physicalRecordCount, random, shape } = input;
  const appliedRecordCount = Math.floor(physicalRecordCount * random.between(0.82, 0.97));

  switch (shape.kind) {
    case "complete":
      return {
        ...downloaded,
        application_completed_at: String(downloaded.updated_at),
        application_state: "complete",
        applied_record_count: appliedRecordCount,
        parser_version: parserVersion,
        physical_record_count: physicalRecordCount,
        projected_mark_count: appliedRecordCount,
        unresolved_record_count: physicalRecordCount - appliedRecordCount,
      };
    case "applying":
      return { ...downloaded, application_state: "applying" };
    case "awaiting-application":
      return downloaded;
    case "blocked":
      return {
        ...base,
        download_request_count: random.int(2, 4),
        download_response_state: {
          providerRequestCount: random.int(2, 4),
          retryNotBefore: shiftMinutes(
            new Date(String(base.updated_at)),
            blockedRetryMinutes
          ).toISOString(),
          status: 429,
        },
        download_state: "blocked",
      };
    case "needs-attention":
      return {
        ...downloaded,
        application_state: "needs_attention",
        current_error: "Trademark record 98261145 is missing a case-file header",
        object_key: `uspto/${String(base.filename)}`,
        parser_version: parserVersion,
        physical_record_count: physicalRecordCount,
      };
    case "deferred":
      return { ...base, processing_disposition: "deferred" };
    default:
      return shape.kind satisfies never;
  }
}

function buildAnnualBaseline(input: { now: Date; random: SeededRandom }) {
  const { now, random } = input;
  const day = dayLabel(shiftDays(now, -annualBaselineAgeDays));
  const year = new Date(day).getUTCFullYear();
  const filename = `apc${year}.zip`;
  const sha256 = buildHexToken(random, 64);
  const physicalRecordCount = random.int(2_400_000, 2_900_000);
  const appliedRecordCount = Math.floor(physicalRecordCount * 0.94);
  const updatedAt = shiftDays(now, -annualBaselineAgeDays + 1);

  return {
    file: { applied: true, day, filename, product: annualProduct, sha256 } satisfies SeedSourceFile,
    row: {
      application_completed_at: updatedAt.toISOString(),
      application_state: "complete",
      applied_record_count: appliedRecordCount,
      bytes: 6_180_331_008,
      content_revision: 1,
      current_error: null,
      download_request_count: 1,
      download_response_state: null,
      download_state: "downloaded",
      downloaded_at: shiftDays(now, -annualBaselineAgeDays).toISOString(),
      expected_bytes: 6_180_331_008,
      filename,
      id: buildUuid(random),
      object_key: null,
      parser_version: parserVersion,
      physical_record_count: physicalRecordCount,
      processing_disposition: "covered",
      product: annualProduct,
      projected_mark_count: appliedRecordCount,
      sha256,
      source_from_date: `${year}-01-01`,
      source_to_date: day,
      unresolved_record_count: physicalRecordCount - appliedRecordCount,
      updated_at: updatedAt.toISOString(),
    } satisfies SeedRow,
  };
}

function buildWorkerStatus(input: { artifacts: SeedRow[]; now: Date }): SeedRow {
  const applying = input.artifacts.find((artifact) => artifact.application_state === "applying");

  return {
    activity: "applying",
    current_error: null,
    current_filename: applying ? String(applying.filename) : null,
    id: "uspto",
    last_discovery_at: shiftMinutes(input.now, -18).toISOString(),
    last_heartbeat_at: input.now.toISOString(),
    updated_at: input.now.toISOString(),
  };
}
