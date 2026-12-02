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

const REFRESH_EVERY_MS = 15 * 60 * 1000;

/** Minutes since midnight IST, and whether today is a weekday in India. */
function istClock(d = new Date()) {
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  return { minutes: ist.getUTCHours() * 60 + ist.getUTCMinutes(), weekday: ist.getUTCDay() >= 1 && ist.getUTCDay() <= 5, dayStart: Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60 * 1000 };
}

/**
 * True when the ticker is due a refresh: during market hours (9:15 am to 3:30 pm IST, weekdays)
 * at most every 15 minutes, and once after the close if the last fetch was before 3:35 pm.
 * Lets page visits keep the strip current on hosting plans that only allow a daily schedule.
 */
export async function marketRefreshDue(): Promise<boolean> {
  const snap = await latestSnapshot().catch(() => null);
  const now = Date.now(), c = istClock();
  if (!snap) return true;
  const age = now - snap.fetchedAt.getTime();
  if (age < REFRESH_EVERY_MS) return false;
  if (!c.weekday) return false;
  if (c.minutes >= 9 * 60 + 15 && c.minutes <= 15 * 60 + 30) return true;
  const closeToday = c.dayStart + (15 * 60 + 35) * 60 * 1000;
  return c.minutes > 15 * 60 + 35 && snap.fetchedAt.getTime() < closeToday;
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
