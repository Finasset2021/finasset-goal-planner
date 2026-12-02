import { describe, expect, it } from "vitest";
import { parseNseAllIndices, parseNseTime, parseYahooChart, istLabel } from "./market";

describe("market feed parsing", () => {
  it("reads NSE allIndices, maps full names, keeps our order", () => {
    const r = parseNseAllIndices({
      timestamp: "02-Dec-2026 15:30",
      data: [
        { index: "INDIA VIX", last: 15.2, percentChange: -4.28 },
        { index: "NIFTY 50", last: "26,010.40", percentChange: 0.45 },
        { index: "NIFTY BANK", last: 64500.1, percentChange: 0.52 },
        { index: "NIFTY SMALLCAP 100", last: 19900, percentChange: 0.42 },
        { index: "NIFTY IT", last: 40000, percentChange: 1 },
      ],
    })!;
    expect(r.source).toBe("NSE");
    expect(r.items.map((i) => i.name)).toEqual(["NIFTY 50", "NIFTY BANK", "NIFTY SMLCAP 100", "INDIA VIX"]);
    expect(r.items[0].level).toBe(26010.4);
    expect(istLabel(r.asOf)).toMatch(/2 Dec.*3:30\s?pm/i);
  });

  it("rejects responses without enough indices", () => {
    expect(parseNseAllIndices({ data: [{ index: "NIFTY 50", last: 1, percentChange: 1 }] })).toBeNull();
    expect(parseNseAllIndices("<html>blocked</html>")).toBeNull();
  });

  it("parses NSE times as IST", () => {
    expect(parseNseTime("01-Dec-2026 15:30:00")!.toISOString()).toBe("2026-12-01T10:00:00.000Z");
    expect(parseNseTime("nonsense")).toBeNull();
  });

  it("reads a Yahoo chart response", () => {
    const p = parseYahooChart({ chart: { result: [{ meta: { regularMarketPrice: 26010.4, chartPreviousClose: 25893.25, regularMarketTime: 1796200200 } }] } })!;
    expect(p.level).toBe(26010.4);
    expect(p.change).toBe(0.45);
    expect(parseYahooChart({ chart: { result: [] } })).toBeNull();
  });
});
