/**
 * Creates (or resets the password of) an administrator account.
 *
 *   npm run admin:create                       -> prompts for username + password (password is not echoed)
 *   ADMIN_USERNAME=organiser ADMIN_PASSWORD='long passphrase' npm run admin:create   -> non-interactive
 *
 * Passwords are stored as salted scrypt hashes. There is NO default account: until you run this, nobody can log in.
 */
import "dotenv/config";
import { createInterface } from "node:readline";
import { eq } from "drizzle-orm";

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // mute echo while the password is typed
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
        if (s.includes(question)) process.stdout.write(s);
      };
    }
    rl.question(question, (a) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(a);
    });
  });
}

async function main() {
  const { db, pool } = await import("../src/db");
  const { adminSessions, admins } = await import("../src/db/schema");
  const { hashPassword } = await import("../src/server/security");

  const username = (process.env.ADMIN_USERNAME ?? (await ask("Admin username: "))).trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? (await ask("Admin password (min 12 characters): ", true));
  if (!/^[a-z0-9._-]{3,64}$/.test(username)) throw new Error("Username must be 3-64 characters: a-z, 0-9, . _ -");
  if (password.length < 12) throw new Error("Password must be at least 12 characters.");
  if (!process.env.ADMIN_PASSWORD) {
    const again = await ask("Repeat password: ", true);
    if (again !== password) throw new Error("Passwords do not match.");
  }

  const passwordHash = await hashPassword(password);
  const existing = await db.select({ id: admins.id }).from(admins).where(eq(admins.username, username)).limit(1);
  if (existing[0]) {
    await db.update(admins).set({ passwordHash }).where(eq(admins.id, existing[0].id));
    await db.delete(adminSessions).where(eq(adminSessions.adminId, existing[0].id));
    console.log(`Password updated for admin "${username}" (existing sessions were signed out).`);
  } else {
    await db.insert(admins).values({ username, passwordHash });
    console.log(`Admin "${username}" created. Sign in at /#/admin`);
  }
  await pool.end();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
