import type postgres from "postgres";

import type { SearchInput, SearchPage } from "../api/contracts.ts";
import { foldedMatchKeySql, matchKeySql, respelledMarksSql } from "../db/match-keys.ts";
import { splitSearchTerms } from "../search/search-patterns.ts";
import { assertDataVersion, readDataSnapshot } from "./data-snapshot.ts";
import { markFilterConditions, markSummarySql } from "./mark-page.ts";

type QueryValue = number | string;

function matchQuery(input: SearchInput) {
  const singular = input.mode !== "wildcard" && input.singular;
  if (input.mode === "split") {
    return {
      join: "join matched on matched.serial_number = m.serial_number",
      kind: "'exact'",
      normalized: `split_terms as (
        select distinct on (value) value, rank from (
          select ${matchKeySql(foldedMatchKeySql("term"), singular)} as value,
            (ordinal - 1)::int as rank
          from jsonb_array_elements_text($1::text::jsonb) with ordinality as terms(term, ordinal)
        ) folded_terms where value <> '' order by value, rank
      ),
      matched as (
        select distinct on (serial_number) serial_number, rank, respelling from (
          select m.serial_number, split_terms.rank, null as respelling
          from mark m
          join split_terms on ${matchKeySql("m.word_mark_folded", singular)} = split_terms.value
          union all
          select respelled.serial_number, split_terms.rank, respelled.text
          from ${respelledMarksSql("select value from split_terms", singular)} respelled
          join split_terms on split_terms.value = respelled.key
        ) candidates order by serial_number, respelling nulls first, rank
      )`,
      predicate: "true",
      relevanceOrder: "matched.rank, m.serial_number",
      respelling: "matched.respelling",
      values: [JSON.stringify(splitSearchTerms(input.query))] satisfies QueryValue[],
    };
  }

  const wildcard = input.mode === "wildcard";
  const column = wildcard ? "m.word_mark_normalized" : "m.word_mark_folded";
  const key = matchKeySql(column, singular);
  const value = wildcard
    ? `lower(normalize(btrim($1::text), NFKC) collate "und-x-icu") collate "default"`
    : foldedMatchKeySql("$1::text");
  const contains = (markValue: string, patternColumn: string) =>
    `${markValue} like '%' || normalized.${patternColumn} || '%' escape E'\\\\'`;
  const containsKey = singular ? ` or ${contains(key, "key_pattern")}` : "";
  const containsPredicate = `normalized.value <> '' and (${contains(column, "pattern")}${containsKey})`;
  const respelled = "m.serial_number = any(array(select serial_number from respelled))";
  const exact = wildcard ? `${key} = normalized.key` : `(${key} = normalized.key or ${respelled})`;
  let predicate = `(${containsPredicate} or ${respelled})`;
  if (wildcard) {
    predicate = input.query.normalize("NFKC").includes("*")
      ? `${column} like normalized.pattern escape E'\\\\'`
      : `${column} = normalized.value`;
  } else if (input.match === "exact") {
    predicate = exact;
  } else if (input.match === "partial") {
    predicate = `${containsPredicate} and not ${exact}`;
  }
  const escapedLiteral = (literal: string) => `replace(
    replace(replace(${literal}, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'),
    '_', chr(92) || '_'
  )`;
  const pattern = wildcard
    ? `replace(${escapedLiteral("value")}, '*', '%')`
    : escapedLiteral("value");

  return {
    join: "cross join normalized",
    kind: `case when ${exact} then 'exact' else 'partial' end`,
    normalized: `query_value as (
        select value, ${matchKeySql("value", singular)} as key
        from (select ${value} as value) query_input
      ),
      normalized as (
        select value, key, ${pattern} as pattern, ${escapedLiteral("key")} as key_pattern
        from query_value
      )${
        wildcard
          ? ""
          : `,
      respelled as materialized (
        select * from ${respelledMarksSql("select key from query_value where key <> ''", singular)} hits
      )`
      }`,
    predicate,
    relevanceOrder: `case when ${key} = normalized.key then 0 when ${exact} then 1 else 2 end,
      similarity(${column}, normalized.value) desc,
      m.serial_number`,
    respelling: wildcard
      ? "null"
      : `case when ${key} <> normalized.key then (
          select text from respelled where serial_number = m.serial_number limit 1
        ) end`,
    values: [input.query] satisfies QueryValue[],
  };
}

export function buildSearchQueries(input: SearchInput) {
  const match = matchQuery(input);
  const values: QueryValue[] = [...match.values];
  const parameter = (value: QueryValue) => {
    values.push(value);
    return `$${values.length}`;
  };
  const conditions = [match.predicate, ...markFilterConditions(input, parameter)];
  const predicate = conditions.join(" and ");
  let orderBy = match.relevanceOrder;
  if (input.sort === "newest-activity") {
    orderBy = "m.source_transaction_date desc nulls last, m.serial_number";
  } else if (input.sort === "oldest-activity") {
    orderBy = "m.source_transaction_date asc nulls last, m.serial_number";
  }
  const itemValues: QueryValue[] = [...values, input.limit, input.offset];
  const limitParameter = `$${values.length + 1}`;
  const offsetParameter = `$${values.length + 2}`;

  return {
    count: {
      text: `with ${match.normalized}
        select count(*)::int as total,
          count(*) filter (
            where m.search_status <> 'dead' and ${match.kind} = 'exact'
          )::int as "liveExact",
          count(*) filter (
            where m.search_status <> 'dead' and ${match.kind} = 'partial'
          )::int as "livePartial"
        from mark m ${match.join} where ${predicate}`,
      values,
    },
    items: {
      text: `with ${match.normalized}
        select
          ${markSummarySql},
          ${match.kind} as match,
          ${match.respelling} as respelling
        from mark m ${match.join} where ${predicate}
        order by ${orderBy}
        limit ${limitParameter} offset ${offsetParameter}`,
      values: itemValues,
    },
  };
}

export function searchMarks(database: postgres.Sql, input: SearchInput): Promise<SearchPage> {
  return database.begin("isolation level repeatable read read only", async (transaction) => {
    const snapshot = await readDataSnapshot(transaction);
    assertDataVersion(snapshot, input.expectedDataVersion);

    const queries = buildSearchQueries(input);
    const [count] = await transaction.unsafe<
      Array<{ liveExact: number; livePartial: number; total: number }>
    >(queries.count.text, queries.count.values);
    if (!count) {
      throw new Error("Trademark search count query returned no row");
    }
    const items = await transaction.unsafe<SearchPage["items"]>(
      queries.items.text,
      queries.items.values
    );

    return {
      items,
      limit: input.limit,
      liveMatchCounts: { exact: count.liveExact, partial: count.livePartial },
      meta: snapshot,
      offset: input.offset,
      total: count.total,
    };
  });
}
