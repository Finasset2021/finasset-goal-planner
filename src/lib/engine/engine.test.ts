import { describe, expect, it } from "vitest";
import { compute, sanitize, summaryText } from "./engine";
import { DEFAULT_CONFIG, FRESH_INPUTS, SAMPLE_INPUTS, PlannerInputs } from "./config";
import { inr } from "./format";

const cfg = DEFAULT_CONFIG;
const sample = (p: Partial<PlannerInputs> = {}): PlannerInputs => ({ ...SAMPLE_INPUTS, ...p, ans: { ...SAMPLE_INPUTS.ans, ...(p.ans ?? {}) } });

describe("engine matches the approved prototype", () => {
  it("sample client: Growth Seeker, 89% funded", () => {
    const r = compute(sample(), cfg);
    expect(r.profile).toBe("Moderately aggressive");
    expect(r.investorType).toBe("Growth Seeker");
    expect(inr(r.goalFuture)).toBe("₹37.6 L");
    expect(inr(r.corpus)).toBe("₹33.5 L");
    expect(Math.round(r.pctFunded)).toBe(89);
    expect(r.sipNeeded).toBe(17600);
    expect(r.sipNeededIfDelayed).toBe(30900);
    expect(r.byClass).toEqual({ Equity: 70, Hybrid: 20, Gold: 10 });
  });

  it("retirement corpus from expenses: ₹50k/mo, 25 yrs out, lasts 25 yrs", () => {
    const r = compute(sample({ goal: 2, years: 25 }), cfg);
    expect(r.retirement).toBe(true);
    expect(r.goalFuture / 1e7).toBeCloseTo(5.77, 1);
  });

  it("short horizon forces the parking model", () => {
    const r = compute(sample({ years: 2 }), cfg);
    expect(r.level).toBe(0);
    expect(r.rows.map((x) => x.category)).toEqual(["Liquid", "Arbitrage", "Short Duration"]);
  });

  it("must-have goal lowers the horizon cap by one", () => {
    const flexible = compute(sample({ years: 8, ans: { imp: 3 } }), cfg);
    const must = compute(sample({ years: 8, ans: { imp: 1 } }), cfg);
    expect(flexible.horizonCap).toBe(4);
    expect(must.horizonCap).toBe(3);
    expect(must.mustHave).toBe(true);
  });

  it("risk profile is the lower of capacity and tolerance", () => {
    const r = compute(sample({ years: 20, ans: { loss: 1, feel: 1, regret: 2, pref: 1 } }), cfg);
    expect(r.toleranceLevel).toBeLessThan(r.capacityLevel);
    expect(r.riskLevel).toBe(r.toleranceLevel);
  });

  it("experience uses the most market-linked selection and flags gold and property", () => {
    const r = compute(sample({ expSel: [1, 2, 3, 5] }), cfg);
    expect(r.trace[1]).toContain("Physical gold");
    expect(r.flags.some((f) => f.includes("physical gold"))).toBe(true);
    expect(r.flags.some((f) => f.includes("real estate"))).toBe(true);
  });

  it("fresh client starts at 0% funded with no goal", () => {
    const r = compute(FRESH_INPUTS, cfg, { estimate: true });
    expect(r.noGoal).toBe(true);
    expect(r.pctFunded).toBe(0);
    expect(r.usedReturn).toBe(10);
  });

  it("new goals: marriage plans normally, short trips get the parking model", () => {
    const marriage = compute(sample({ goal: 6, target: 1500000, years: 5 }), cfg);
    expect(marriage.noGoal).toBe(false);
    expect(Math.round(marriage.goalFuture)).toBe(Math.round(1500000 * Math.pow(1.06, 5)));
    expect(marriage.level).toBe(3); // a 5-year horizon allows up to Moderate
    const trip = compute(sample({ goal: 7, target: 400000, years: 2 }), cfg);
    expect(trip.level).toBe(0);
    expect(trip.rows.map((x) => x.category)).toEqual(["Liquid", "Arbitrage", "Short Duration"]);
    expect(sanitize({ ...SAMPLE_INPUTS, goal: 8 }).goal).toBe(8);
    expect(sanitize({ ...SAMPLE_INPUTS, goal: 99 }).goal).toBe(8);
  });

  it("sanitize rejects junk values", () => {
    const s = sanitize({ ...SAMPLE_INPUTS, years: 400, sip: -5, ans: { age: 9, inc: 4 }, expSel: [1, 99] });
    expect(s.years).toBe(40);
    expect(s.sip).toBe(0);
    expect(s.ans).toEqual({ inc: 4 });
    expect(s.expSel).toEqual([1]);
  });

  it("summary carries the disclaimer and ARN", () => {
    const r = compute(sample(), cfg);
    expect(summaryText(sample(), r, cfg, "House down payment")).toContain("ARN-195172");
  });
});
