import "server-only";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { DEFAULT_CONFIG, EngineConfig } from "./engine/config";

export interface LiveConfig { id: string; version: number; config: EngineConfig; createdAt: Date; note: string | null }

/** The newest engine settings version, merged over defaults so new fields always exist. */
export async function getLiveConfig(): Promise<LiveConfig> {
  const [row] = await db.select().from(schema.engineConfigs).orderBy(desc(schema.engineConfigs.version)).limit(1);
  if (!row) throw new Error("No engine settings found. Run `npm run db:seed`.");
  const stored = row.config as Partial<EngineConfig>;
  return { id: row.id, version: row.version, createdAt: row.createdAt, note: row.note, config: { ...DEFAULT_CONFIG, ...stored } };
}

/** Config safe to send to the public page: scheme names are removed, so clients see categories only. */
export function publicConfig(c: EngineConfig): EngineConfig {
  return { ...c, cats: Object.fromEntries(Object.entries(c.cats).map(([k, v]) => [k, [v[0], ""]])) as EngineConfig["cats"] };
}
