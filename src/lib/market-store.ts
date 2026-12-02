import "server-only";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import type { EngineConfig, TickerItem } from "./engine/config";
import { fetchMarket, istLabel } from "./market";

const MAX_AGE_DAYS = 4; // covers a long weekend; older data is hidden rather than shown as current

export interface TickerStrip { items: TickerItem[]; label: string }

/** Fetches fresh index levels and stores them. Used by the scheduled job and the "Refresh now" button. */
export async function refreshMarket(): Promise<{ ok: boolean; message: string }> {
  const { data, errors } = await fetchMarket();
  if (!data) return { ok: false, message: `Could not fetch index levels. ${errors.join("; ")}` };
  await db.insert(schema.marketSnapshots).values({ asOf: data.asOf, source: data.source, items: data.items });
  return { ok: true, message: `Updated ${data.items.length} indices from ${data.source}, as of ${istLabel(data.asOf)}.` };
}

export async function latestSnapshot() {
  const [row] = await db.select().from(schema.marketSnapshots).orderBy(desc(schema.marketSnapshots.fetchedAt)).limit(1);
  return row ?? null;
}

/**
 * What the public ticker shows: the latest automatic update if it is recent,
 * otherwise the levels an admin typed into Engine settings, otherwise nothing.
 */
export async function tickerStrip(cfg: EngineConfig): Promise<TickerStrip | null> {
  const snap = await latestSnapshot().catch(() => null);
  if (snap && Date.now() - snap.asOf.getTime() < MAX_AGE_DAYS * 864e5) {
    return { items: snap.items as TickerItem[], label: `${snap.source} · ${istLabel(snap.asOf)} IST · may be delayed` };
  }
  // Manual levels follow the same freshness rule, so old numbers never pass as current.
  const manualDate = new Date(cfg.ticker.asOf);
  if (cfg.ticker.items.length && !isNaN(manualDate.getTime()) && Date.now() - manualDate.getTime() < MAX_AGE_DAYS * 864e5) {
    return { items: cfg.ticker.items, label: `NSE close, ${manualDate.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}` };
  }
  return null;
}
