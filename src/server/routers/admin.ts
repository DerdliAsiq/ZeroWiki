import { desc, eq, sql } from 'drizzle-orm';
import { LIMITS } from '../../shared/rules.ts';
import { db } from '../db/index.ts';
import { auditLog, pages, users } from '../db/schema.ts';
import { adminProcedure, router } from '../trpc.ts';

export const adminRouter = router({
  audit: adminProcedure.query(() =>
    db
      .select({ id: auditLog.id, action: auditLog.action, details: auditLog.details, createdAt: auditLog.createdAt, actorName: users.name })
      .from(auditLog)
      .innerJoin(users, eq(users.id, auditLog.actorId))
      .orderBy(desc(auditLog.id))
      .limit(200),
  ),

  usage: adminProcedure.query(async () => {
    const [row] = await db.execute<{ bytes: string }>(sql`select pg_database_size(current_database()) as bytes`);
    return { bytes: Number(row!.bytes), maxBytes: LIMITS.dbBytes, pages: await db.$count(pages), maxPages: LIMITS.pages };
  }),
});
