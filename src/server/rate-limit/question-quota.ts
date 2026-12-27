import "server-only";
import { getPool } from "@/server/db/client";

const limit = 5;
const dayMs = 86_400_000;
const dayStart = (now: Date) => new Date(Math.floor(now.getTime() / dayMs) * dayMs);

export async function questionQuota(userId: string, now = new Date()) {
  const start = dayStart(now);
  const {
    rows: [row],
  } = await getPool().query<{ used: number; pending: number }>(
    `
   select count(*) filter (where expires_at is null)::int as used,
          count(*) filter (where expires_at > $3)::int as pending
   from question_quota where user_id=$1 and day_start=$2`,
    [userId, start, now],
  );
  const { used, pending } = row!;
  return {
    limit,
    used,
    pending,
    remaining: Math.max(0, limit - used - pending),
    resetsAt: new Date(start.getTime() + dayMs).toISOString(),
  };
}

// The unique (user, slot) pair arbitrates parallel requests without holding a
// transaction open while streaming. A crashed worker cannot lock a slot all day.
export async function reserveQuestion(userId: string, now = new Date()) {
  const start = dayStart(now);
  const reservation = crypto.randomUUID();
  for (let slot = 0; slot < limit; slot++) {
    const result = await getPool().query(
      `
    insert into question_quota (user_id,slot,day_start,reservation,expires_at)
    values ($1,$2,$3,$4,$5::timestamptz + interval '5 minutes')
    on conflict (user_id,slot) do update set
      day_start=excluded.day_start,reservation=excluded.reservation,expires_at=excluded.expires_at
    where question_quota.day_start < excluded.day_start or question_quota.expires_at <= $5
    returning slot`,
      [userId, slot, start, reservation, now],
    );
    if (result.rows.length) {
      // A late callback must never release the next owner's reservation.
      return async (success: boolean, finishedAt = new Date()) => {
        const condition = "where user_id=$1 and slot=$2 and reservation=$3 and expires_at > $4";
        await getPool().query(
          (success ? "update question_quota set expires_at=null " : "delete from question_quota ") +
            condition,
          [userId, slot, reservation, finishedAt],
        );
      };
    }
  }
  return null;
}
