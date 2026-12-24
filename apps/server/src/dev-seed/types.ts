export type SeedRow = Record<string, unknown>;

export interface DevSeedOptions {
  dayCount: number;
  markCount: number;
  merchbaseUserId: string;
  now: Date;
  seed: string;
}

export interface MarkDetailSink {
  classes: SeedRow[];
  goodsServices: SeedRow[];
  owners: SeedRow[];
  statusEvents: SeedRow[];
}

export interface SeedTableWrite {
  columns: Record<string, string>;
  rows: SeedRow[];
  table: string;
}

export interface DevSeedPlan {
  accountId: string;
  latestProcessedDate: string;
  merchbaseUserId: string;
  showcaseWordMarks: string[];
  summary: Record<string, number>;
  tables: SeedTableWrite[];
}

export interface SeedSourceFile {
  applied: boolean;
  day: string;
  filename: string;
  product: string;
  sha256: string;
}
