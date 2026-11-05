import { and, eq, sql } from "drizzle-orm";
import { rateLimitCounter } from "../db/schema/index.js";
import type { Executor } from "./executor.js";

// Counts one more try and returns how many this window now holds. It is a single statement, so
// requests that arrive together can't all see the same count. Once the window is over, the count
// starts again.
export async function countAttempt(
  executor: Executor,
  userId: string,
  action: string,
  windowSeconds: number,
) {
  const windowOver = sql`${rateLimitCounter.windowStartedAt} <= now() - make_interval(secs => ${windowSeconds})`;
  const [row] = await executor
    .insert(rateLimitCounter)
    .values({ userId, action, attempts: 1 })
    .onConflictDoUpdate({
      target: [rateLimitCounter.userId, rateLimitCounter.action],
      set: {
        attempts: sql`case when ${windowOver} then 1 else ${rateLimitCounter.attempts} + 1 end`,
        windowStartedAt: sql`case when ${windowOver} then now() else ${rateLimitCounter.windowStartedAt} end`,
      },
    })
    .returning({ attempts: rateLimitCounter.attempts });
  if (!row) throw new Error("Failed to count a rate limited attempt");
  return row.attempts;
}

// Gives back a try that turned out not to count.
export async function uncountAttempt(executor: Executor, userId: string, action: string) {
  await executor
    .update(rateLimitCounter)
    .set({ attempts: sql`greatest(${rateLimitCounter.attempts} - 1, 0)` })
    .where(and(eq(rateLimitCounter.userId, userId), eq(rateLimitCounter.action, action)));
}
