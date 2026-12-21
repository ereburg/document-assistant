import "server-only";

import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { rowsOf } from "@/server/db/rows";

let tableReady: Promise<void> | undefined;

async function ensureQuotaTable() {
  tableReady ??= getDb()
    .execute(sql`
      create table if not exists visitor_quotas (
        scope text not null,
        bucket text not null,
        day text not null,
        count integer not null,
        primary key (scope, bucket, day)
      )
    `)
    .then(() => undefined);
  await tableReady;
}

export async function takePersistentQuota(scope: string, bucket: string, limit: number, now = new Date()) {
  await ensureQuotaTable();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(now);
  const result = await getDb().execute(sql`
    insert into visitor_quotas (scope, bucket, day, count)
    values (${scope}, ${bucket}, ${day}, 1)
    on conflict (scope, bucket, day)
    do update set count = visitor_quotas.count + 1
    where visitor_quotas.count < ${limit}
    returning count
  `);
  return rowsOf(result).length > 0;
}
