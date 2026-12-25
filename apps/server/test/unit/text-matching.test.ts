import { expect, test } from "bun:test";

import { splitSearchTerms } from "../../src/search/search-patterns.ts";
import { candidateTextTerms, findTextSpans } from "../../src/search/text-matching.ts";

test("finds every overlapping Unicode term with JavaScript UTF-16 offsets", () => {
  const text = "🐢 Cafe\u0301 Society—society";

  const spans = findTextSpans(text, new Set(["café", "café society", "society"]));

  expect(spans).toEqual([
    { end: 16, normalizedTerm: "café society", start: 3 },
    { end: 8, normalizedTerm: "café", start: 3 },
    { end: 16, normalizedTerm: "society", start: 9 },
    { end: 24, normalizedTerm: "society", start: 17 },
  ]);
  expect(spans.map(({ end, start }) => text.slice(start, end))).toEqual([
    "Cafe\u0301 Society",
    "Cafe\u0301",
    "Society",
    "society",
  ]);
});

test("keeps ™ as a sign, so the database can drop it before it becomes the letters TM", () => {
  expect(candidateTextTerms("Just™ Do")).toEqual(["just", "just™ do", "do"]);
});

test("letter-like symbols never hide the word beside them", () => {
  for (const [text, words] of [
    ["NIKEⓇ shoes", ["nike", "shoes"]],
    ["ⒸDISNEY", ["disney"]],
    ["NIKEⓉⓂ", ["nike"]],
    ["NIKE№1", ["nike", "nike№1"]],
    ["SONY㈱", ["sony"]],
    ["NIKE🅱SHOES", ["nike", "shoes"]],
    ["Nⓘke", ["nⓘke"]],
    ["🄽🄸🄺🄴", ["🄽🄸🄺🄴".toLocaleLowerCase("und")]],
  ] as const) {
    expect(candidateTextTerms(text)).toEqual(expect.arrayContaining([...words]));
    expect(splitSearchTerms(text).map((term) => term.toLocaleLowerCase("und"))).toEqual(
      expect.arrayContaining([...words])
    );
  }
});
