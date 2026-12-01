import "dotenv/config";
import bcrypt from "bcryptjs";
import { count, eq } from "drizzle-orm";
import { db, schema } from "./index";
import { DEFAULT_CONFIG } from "../lib/engine/config";

// Creates the first admin from .env and engine settings v1. Safe to run more than once.
async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || password.length < 10) throw new Error("Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 10 characters in .env");

  let [admin] = await db.select().from(schema.advisors).where(eq(schema.advisors.email, email));
  if (!admin) {
    [admin] = await db.insert(schema.advisors).values({ email, name: process.env.ADMIN_NAME || "Finasset Admin", role: "ADMIN", passwordHash: await bcrypt.hash(password, 12) }).returning();
    console.log(`Admin created: ${admin.email}`);
  } else console.log(`Admin already exists: ${admin.email}`);

  const [{ n }] = await db.select({ n: count() }).from(schema.engineConfigs);
  if (!n) {
    await db.insert(schema.engineConfigs).values({ version: 1, config: DEFAULT_CONFIG, note: "Initial settings from the approved prototype", createdById: admin.id });
    console.log("Engine settings v1 created");
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
