import type { TickerItem } from "./engine/config";

// Indices shown in the ticker. `nse` lists the names NSE uses in its allIndices feed;
// `yahoo` is the fallback symbol on Yahoo Finance.
export const TICKER_INDICES: { name: string; nse: string[]; yahoo: string }[] = [
  { name: "NIFTY 50", nse: ["NIFTY 50"], yahoo: "^NSEI" },
  { name: "NIFTY BANK", nse: ["NIFTY BANK"], yahoo: "^NSEBANK" },
  { name: "NIFTY NEXT 50", nse: ["NIFTY NEXT 50"], yahoo: "^NSMIDCP" },
  { name: "NIFTY MIDCAP 100", nse: ["NIFTY MIDCAP 100"], yahoo: "NIFTY_MIDCAP_100.NS" },
  { name: "NIFTY SMLCAP 100", nse: ["NIFTY SMALLCAP 100", "NIFTY SMLCAP 100"], yahoo: "^CNXSC" },
  { name: "NIFTY 500", nse: ["NIFTY 500"], yahoo: "^CRSLDX" },
  { name: "INDIA VIX", nse: ["INDIA VIX"], yahoo: "^INDIAVIX" },
];

export interface MarketFetch { items: TickerItem[]; asOf: Date; source: "NSE" | "Yahoo Finance" }

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** Parses NSE time stamps like "02-Dec-2026 15:30" or "02-Dec-2026 15:30:00" (IST). */
export function parseNseTime(s: string): Date | null {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s?.trim() ?? "");
  if (!m) return null;
  const mon = MONTHS[m[2].toLowerCase()];
  if (mon === undefined) return null;
  // IST is UTC+5:30 all year.
  return new Date(Date.UTC(+m[3], mon, +m[1], +(m[4] ?? 15) - 5, +(m[5] ?? 30) - 30, +(m[6] ?? 0)));
}

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/,/g, "")) : NaN);

/** Reads NSE's /api/allIndices response. */
export function parseNseAllIndices(json: unknown): MarketFetch | null {
  const j = json as { data?: Record<string, unknown>[]; timestamp?: string };
  if (!Array.isArray(j?.data)) return null;
  const items: TickerItem[] = [];
  for (const t of TICKER_INDICES) {
    const row = j.data.find((d) => t.nse.includes(String(d.index ?? d.indexSymbol ?? "").toUpperCase()));
    if (!row) continue;
    const level = num(row.last), change = num(row.percentChange ?? row.pChange);
    if (isFinite(level) && isFinite(change)) items.push({ name: t.name, level, change: Math.round(change * 100) / 100 });
  }
  const asOf = parseNseTime(j.timestamp ?? "") ?? new Date();
  return items.length >= 3 ? { items, asOf, source: "NSE" } : null;
}

/** Reads one Yahoo Finance v8 chart response into a level and % change. */
export function parseYahooChart(json: unknown): { level: number; change: number; time: Date } | null {
  const m = (json as { chart?: { result?: { meta?: Record<string, number> }[] } })?.chart?.result?.[0]?.meta;
  if (!m) return null;
  const level = num(m.regularMarketPrice), prev = num(m.previousClose ?? m.chartPreviousClose);
  if (!isFinite(level) || !isFinite(prev) || !prev) return null;
  return { level, change: Math.round(((level - prev) / prev) * 10000) / 100, time: new Date((m.regularMarketTime ?? Date.now() / 1000) * 1000) };
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

async function fetchNse(): Promise<MarketFetch | null> {
  // NSE wants a session cookie from its home page before the API answers.
  const home = await fetch("https://www.nseindia.com/", { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  const cookies = (home.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const res = await fetch("https://www.nseindia.com/api/allIndices", {
    headers: { "User-Agent": UA, Accept: "application/json", Referer: "https://www.nseindia.com/market-data/live-market-indices", Cookie: cookies },
    signal: AbortSignal.timeout(8000), cache: "no-store",
  });
  if (!res.ok) throw new Error(`NSE answered ${res.status}`);
  return parseNseAllIndices(await res.json());
}

async function fetchYahoo(): Promise<MarketFetch | null> {
  const got = await Promise.all(TICKER_INDICES.map(async (t) => {
    try {
      const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t.yahoo)}?range=5d&interval=1d`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), cache: "no-store" });
      if (!res.ok) return null;
      const p = parseYahooChart(await res.json());
      return p ? { name: t.name, ...p } : null;
    } catch { return null; }
  }));
  const ok = got.filter((g): g is NonNullable<typeof g> => !!g);
  if (ok.length < 3) return null;
  return { items: ok.map(({ name, level, change }) => ({ name, level, change })), asOf: new Date(Math.max(...ok.map((g) => g.time.getTime()))), source: "Yahoo Finance" };
}

/** Tries NSE first, then Yahoo Finance. Returns what it got and every error it met. */
export async function fetchMarket(): Promise<{ data: MarketFetch | null; errors: string[] }> {
  const errors: string[] = [];
  for (const [name, f] of [["NSE", fetchNse], ["Yahoo Finance", fetchYahoo]] as const) {
    try {
      const d = await f();
      if (d) return { data: d, errors };
      errors.push(`${name}: no usable data`);
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : "failed"}`);
    }
  }
  return { data: null, errors };
}

/** Friendly time label in IST, e.g. "2 Dec, 3:30 pm". */
export function istLabel(d: Date) {
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
}
