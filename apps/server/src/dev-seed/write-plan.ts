import type postgres from "postgres";

import { legacySeedMerchbaseUserId } from "./plan.ts";
import { seedClearOrder } from "./table-columns.ts";
import type { DevSeedPlan, SeedTableWrite } from "./types.ts";

export async function writeDevSeedPlan(database: postgres.Sql, plan: DevSeedPlan) {
  await database.begin(async (transaction) => {
    await clearSeededData(transaction, plan);

    for (const table of plan.tables) {
      await insertTableRows(transaction, table);
    }

    await grantOperatorRole(transaction);
  });
}

async function clearSeededData(
  transaction: postgres.TransactionSql,
  plan: DevSeedPlan
): Promise<void> {
  for (const table of seedClearOrder) {
    await transaction.unsafe(`delete from ${table}`);
  }

  await transaction`
    delete from role_assignment
    where account_id in (select id from account where ${matchReplacedAccount(transaction, plan)})
  `;
  await transaction`delete from account where ${matchReplacedAccount(transaction, plan)}`;
}

function matchReplacedAccount(transaction: postgres.TransactionSql, plan: DevSeedPlan) {
  return transaction`
    merchbase_user_id = ${plan.merchbaseUserId}
      or (id = ${plan.accountId} and merchbase_user_id = ${legacySeedMerchbaseUserId})
  `;
}

async function insertTableRows(
  transaction: postgres.TransactionSql,
  table: SeedTableWrite
): Promise<void> {
  if (table.rows.length === 0) {
    return;
  }

  const names = Object.keys(table.columns);
  const declaration = names
    .map((name) => `${name} ${table.columns[name as keyof typeof table.columns]}`)
    .join(", ");
  const selection = names.map((name) => `payload.${name}`).join(", ");

  // WARNING: a bare `$1::jsonb` makes postgres.js encode the string twice, so it arrives as a JSON string, not an array.
  await transaction.unsafe(
    `insert into ${table.table} (${names.join(", ")})
     select ${selection}
     from jsonb_to_recordset($1::text::jsonb) as payload(${declaration})`,
    [JSON.stringify(table.rows)]
  );
}

function grantOperatorRole(transaction: postgres.TransactionSql) {
  return transaction`
    insert into role_assignment (account_id, role)
    select id, 'operator' from account
    on conflict (account_id, role) do nothing
  `;
}
