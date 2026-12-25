import type postgres from "postgres";

import type { BulkCheckInput, BulkCheckResult } from "../api/contracts.ts";
import { foldedMatchKeySql, matchKeySql, respelledMarksSql } from "../db/match-keys.ts";
import { readDataSnapshot } from "./data-snapshot.ts";
import { markTypeSql } from "./mark-page.ts";

interface BulkCheckRow {
  id: string;
  liveExact: number;
  livePartial: number;
  query: string;
}

export function bulkCheck(database: postgres.Sql, input: BulkCheckInput): Promise<BulkCheckResult> {
  return database.begin("isolation level repeatable read read only", async (transaction) => {
    const snapshot = await readDataSnapshot(transaction);
    const query = buildBulkCheckQuery(input);
    const rows = await transaction.unsafe<BulkCheckRow[]>(query.text, query.values);

    return {
      meta: snapshot,
      queries: rows.map((row) => ({
        id: row.id,
        liveMatches: {
          exact: row.liveExact,
          partial: row.livePartial,
        },
        query: row.query,
      })),
    };
  });
}

export function buildBulkCheckQuery(input: BulkCheckInput) {
  const typePredicate = input.type === "all" ? "" : `and ${markTypeSql} = $2`;
  const values =
    input.type === "all"
      ? [JSON.stringify(input.queries)]
      : [JSON.stringify(input.queries), input.type];
  const markKey = matchKeySql("m.word_mark_folded", input.singular);
  const contains = (column: string, value: string) =>
    `${column} like '%' || ${likeLiteralSql(value)} || '%' escape E'\\\\'`;
  const containsKey = input.singular ? ` or ${contains(markKey, "q.query_key")}` : "";
  return {
    text: `with input_queries as (
      select id, query, ordinality, folded_query,
        ${matchKeySql("folded_query", input.singular)} as query_key
      from (
        select source.value ->> 'id' as id, source.value ->> 'query' as query,
          source.ordinality,
          ${foldedMatchKeySql("source.value ->> 'query'")} as folded_query
        from jsonb_array_elements($1::text::jsonb) with ordinality
          as source(value, ordinality)
      ) folded_queries
    ),
    hits as (
      select id, serial_number, bool_or(exact) as exact from (
        select q.id, m.serial_number, ${markKey} = q.query_key as exact
        from input_queries q
        join mark m on m.search_status <> 'dead' and q.folded_query <> ''
          and (${contains("m.word_mark_folded", "q.folded_query")}${containsKey})
          ${typePredicate}
        union all
        select q.id, m.serial_number, true
        from input_queries q
        join ${respelledMarksSql("select query_key from input_queries where folded_query <> ''", input.singular)}
          respelled on respelled.key = q.query_key
        join mark m on m.serial_number = respelled.serial_number and m.search_status <> 'dead'
          ${typePredicate}
      ) candidates group by id, serial_number
    )
    select q.id, q.query,
      count(hits.serial_number) filter (where hits.exact)::int as "liveExact",
      count(hits.serial_number) filter (where not hits.exact)::int as "livePartial"
    from input_queries q
    left join hits on hits.id = q.id
    group by q.id, q.query, q.ordinality
    order by q.ordinality`,
    values,
  };
}

function likeLiteralSql(value: string) {
  return `replace(
    replace(replace(${value}, chr(92), chr(92) || chr(92)), '%', chr(92) || '%'),
    '_',
    chr(92) || '_'
  )`;
}
