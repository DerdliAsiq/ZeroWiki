// Kullanım: ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... pnpm admin:create
// Hesap varsa admin yapılır ve şifresi yenilenir (kilitlenme durumunda kurtarma).
import { eq } from 'drizzle-orm';
import { passwordProblem } from '../shared/rules.ts';
import { hashPassword } from './auth.ts';
import { client, db } from './db/index.ts';
import { emailCodes, sessions, users } from './db/schema.ts';

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const name = process.env.ADMIN_NAME?.trim();
const password = process.env.ADMIN_PASSWORD ?? '';
const problem = !email || !name ? 'ADMIN_EMAIL ve ADMIN_NAME gerekli' : passwordProblem(password);
if (problem) {
  console.error(problem);
  process.exit(1);
}

const values = { role: 'admin', status: 'active', passwordHash: await hashPassword(password), mustChangePassword: false } as const;
const [user] = await db
  .insert(users)
  .values({ email: email!, name: name!, ...values })
  .onConflictDoUpdate({ target: users.email, set: values })
  .returning();
await db.delete(sessions).where(eq(sessions.userId, user!.id));
await db.delete(emailCodes).where(eq(emailCodes.userId, user!.id)); // admin e-posta kodu beklemez
await client.end();
console.log(`Admin hazır: ${email}`);
