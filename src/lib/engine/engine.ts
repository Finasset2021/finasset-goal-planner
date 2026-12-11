import { EngineConfig, PlannerInputs, PROFILES, PRESETS, QBY, QUESTIONS, RETIREMENT, TYPES, EXP_GOLD, EXP_REAL_ESTATE, AssetClass } from "./config";
import { inr } from "./format";

export interface AllocationRow { category: string; weight: number; assetClass: AssetClass; scheme: string; alternate: string }
export type PathPoint = [year: number, value: number, invested: number];

export interface EngineResult {
  estimate: boolean;
  noGoal: boolean;
  capacity: number; tolerance: number;
  capacityLevel: number; toleranceLevel: number; riskLevel: number;
  horizonCap: number; horizonCapBase: number; mustHave: boolean;
  level: number; profile: string; investorType: string; investorTypeText: string;
  rows: AllocationRow[]; byClass: Record<string, number>;
  mixReturn: number; usedReturn: number;
  retirement: boolean; firstYearExpense: number;
  goalFuture: number; existingAtEnd: number;
  path: PathPoint[]; low: PathPoint[]; high: PathPoint[];
  corpus: number; invested: number; growth: number; pctFunded: number;
  sipNeeded: number; sipNeededAny: number; delayYears: number; sipNeededIfDelayed: number;
  goalHitYear: number | null;
  flags: string[]; trace: string[];
}

const levelOf = (avg: number) => (avg < 1.8 ? 1 : avg < 2.6 ? 2 : avg < 3.4 ? 3 : avg < 4.2 ? 4 : 5);
const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Highest-scoring experience among the selected options (multi-select question). */
export function experienceScore(expSel: number[]): number | undefined {
  const o = QBY.exp.o;
  const valid = expSel.filter((i) => o[i]);
  return valid.length ? Math.max(...valid.map((i) => o[i][1])) : undefined;
}

export function compute(inputs: PlannerInputs, cfg: EngineConfig, opts: { estimate?: boolean } = {}): EngineResult {
  const st = sanitize(inputs);
  const ans = { ...st.ans };
  const exp = experienceScore(st.expSel);
  if (exp !== undefined) ans.exp = exp;
  const A = (id: string) => ans[id] ?? 3;

  const capScores: number[] = [], tolScores: number[] = [];
  for (const q of QUESTIONS) {
    if (q.grp === "cap") capScores.push(A(q.id));
    if (q.grp === "tol") tolScores.push(A(q.id));
  }
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const capacity = avg(capScores), tolerance = avg(tolScores);
  const capacityLevel = levelOf(capacity), toleranceLevel = levelOf(tolerance);
  const riskLevel = Math.min(capacityLevel, toleranceLevel);

  const horizonCapBase = (cfg.caps.find((c) => st.years < c[0]) ?? cfg.caps[cfg.caps.length - 1])[1];
  const mustHave = A("imp") === 1 && horizonCapBase > 1;
  const horizonCap = mustHave ? horizonCapBase - 1 : horizonCapBase;
  const level = Math.min(riskLevel, horizonCap);

  const model = cfg.models[level];
  const rows: AllocationRow[] = Object.entries(model).map(([category, weight]) => {
    const c = cfg.cats[category];
    return { category, weight, assetClass: c[0], scheme: c[1], alternate: (c[2] ?? "").trim() };
  });
  const byClass: Record<string, number> = {};
  rows.forEach((r) => (byClass[r.assetClass] = (byClass[r.assetClass] ?? 0) + r.weight));
  const mixReturn = rows.reduce((s, r) => s + (r.weight / 100) * cfg.ret[r.assetClass], 0);
  const usedReturn = opts.estimate ? cfg.estimateRate : mixReturn;

  const noGoal = st.goal == null;
  const retirement = st.goal === RETIREMENT;
  const g = cfg.infl / 100;
  let goalFuture = 0, firstYearExpense = 0;
  if (!noGoal) {
    if (retirement) {
      const q = (1 + g) / (1 + st.rret / 100);
      firstYearExpense = st.rexp * 12 * Math.pow(1 + g, st.years);
      goalFuture = Math.abs(q - 1) < 1e-9 ? firstYearExpense * st.ryrs : (firstYearExpense * (1 - Math.pow(q, st.ryrs))) / (1 - q);
    } else goalFuture = st.target * Math.pow(1 + g, st.years);
  }

  const existingAt = (y: number) => st.exist * Math.pow(1 + st.eret / 100, y);
  const existingAtEnd = existingAt(st.years);
  // Monthly compounding; SIP paid at the start of each month; step-up applied yearly.
  const simulate = (sip: number, rate: number, n: number): PathPoint[] => {
    const rm = Math.pow(1 + rate / 100, 1 / 12) - 1;
    let v = st.lump, inv = st.lump, m = sip;
    const out: PathPoint[] = [[0, v, inv]];
    for (let y = 1; y <= n; y++) {
      for (let k = 0; k < 12; k++) { v = (v + m) * (1 + rm); inv += m; }
      out.push([y, v, inv]);
      m = m * (1 + st.step / 100);
    }
    return out;
  };
  const withExisting = (a: PathPoint[]): PathPoint[] => a.map(([y, v, i]) => [y, v + existingAt(y), i + st.exist]);
  const path = withExisting(simulate(st.sip, usedReturn, st.years));
  const low = withExisting(simulate(st.sip, Math.max(0, usedReturn - 2), st.years));
  const high = withExisting(simulate(st.sip, usedReturn + 2, st.years));
  const corpus = path[path.length - 1][1], invested = path[path.length - 1][2];

  const solve = (n: number) => {
    if (simulate(0, usedReturn, n)[n][1] + existingAtEnd >= goalFuture) return 0;
    let a = 0, b = 1e8;
    for (let i = 0; i < 70; i++) { const c = (a + b) / 2; if (simulate(c, usedReturn, n)[n][1] + existingAtEnd >= goalFuture) b = c; else a = c; }
    return Math.ceil(b / 100) * 100;
  };
  const sipNeededAny = noGoal ? 0 : solve(st.years);
  const sipNeeded = corpus >= goalFuture ? 0 : sipNeededAny;
  const delayYears = st.years >= 6 ? 2 : st.years >= 3 ? 1 : 0;
  const sipNeededIfDelayed = delayYears && !noGoal ? solve(st.years - delayYears) : 0;
  const hit = noGoal ? -1 : path.findIndex((p) => p[1] >= goalFuture);
  const pctFunded = noGoal || goalFuture <= 0 ? 0 : (corpus / goalFuture) * 100;

  const flags: string[] = [];
  if (ans.emi === 1) flags.push("EMIs take over 40% of income: keep the SIP comfortably affordable and the emergency reserve full before stepping up.");
  if (ans.emg !== undefined && ans.emg <= 2) flags.push("Build an emergency reserve of about six months of expenses in a liquid fund before starting equity SIPs.");
  if (st.expSel.includes(EXP_GOLD)) flags.push("Already holds physical gold: consider trimming the gold sleeve so total gold across physical and funds stays sensible.");
  if (st.expSel.includes(EXP_REAL_ESTATE)) flags.push("Owns real estate: overall wealth is already property-heavy and illiquid, so keep this plan liquid and diversified.");
  if (ans.exp === 1 && level >= 3) flags.push("First-time investor in an equity-heavy mix: walk through how much the value can swing before starting.");
  if (ans.loss !== undefined && ans.pref !== undefined && ans.loss <= 2 && ans.pref >= 4) flags.push("Says growth matters most, but would sell in a 20% fall: discuss this gap before finalising.");
  if (toleranceLevel < capacityLevel - 1) flags.push("Comfort with risk is well below capacity: the mix follows comfort. Worth discussing whether a slightly higher equity share suits the goal.");
  if (capacityLevel < toleranceLevel - 1) flags.push("Keen on risk, but finances limit how much loss can be absorbed: the mix follows capacity.");
  if (horizonCap < riskLevel) flags.push(`The goal is ${st.years} year${st.years > 1 ? "s" : ""} away${mustHave ? " and must-have" : ""}, so equity is capped below the risk profile.`);

  const label = (id: string) => QBY[id].o.find((o) => o[1] === ans[id])?.[0] ?? "not answered";
  const expText = st.expSel.map((i) => QBY.exp.o[i]?.[0]).filter(Boolean).join(", ") || "not answered";
  const trace = [
    `Risk capacity ${capacity.toFixed(2)} of 5 → ${PROFILES[capacityLevel]} (age, income, dependents, EMIs, emergency fund).`,
    `Risk tolerance ${tolerance.toFixed(2)} of 5 → ${PROFILES[toleranceLevel]} (experience: ${expText}; loss reaction: ${label("loss")}; feeling: ${label("feel")}; regret: ${label("regret")}; preference: ${label("pref")}).`,
    `Risk profile is the lower of the two → ${PROFILES[riskLevel]}.`,
    `Horizon of ${st.years} yr allows at most ${PROFILES[horizonCapBase]}${mustHave ? `; must-have goal lowers it to ${PROFILES[horizonCap]}` : ""}.`,
    ...(retirement && !noGoal ? [`Retirement: expenses of ${inr(st.rexp)}/mo today ≈ ${inr(firstYearExpense / 12)}/mo at retirement; corpus to last ${st.ryrs} yrs at ${st.rret}% → ${inr(goalFuture)}.`] : []),
    ...(st.exist > 0 ? [`Existing investments of ${inr(st.exist)} grow at ${st.eret}% → ${inr(existingAtEnd)}.`] : []),
    `Final model → ${PROFILES[level]} (${TYPES[level][0]}), blended assumed return ${mixReturn.toFixed(2)}%, inflation ${cfg.infl}%.`,
  ];

  return {
    estimate: !!opts.estimate, noGoal,
    capacity, tolerance, capacityLevel, toleranceLevel, riskLevel,
    horizonCap, horizonCapBase, mustHave,
    level, profile: PROFILES[level], investorType: TYPES[level][0], investorTypeText: TYPES[level][1],
    rows, byClass, mixReturn, usedReturn,
    retirement, firstYearExpense, goalFuture, existingAtEnd,
    path, low, high, corpus, invested, growth: corpus - invested, pctFunded,
    sipNeeded, sipNeededAny, delayYears, sipNeededIfDelayed,
    goalHitYear: hit < 0 ? null : hit,
    flags, trace,
  };
}

/** Clamp and clean inputs so the engine never sees impossible values. */
export function sanitize(i: PlannerInputs): PlannerInputs {
  const n = (v: unknown, lo: number, hi: number, d: number) => {
    const x = typeof v === "number" && isFinite(v) ? v : d;
    return clampNum(x, lo, hi);
  };
  const goal = i.goal == null ? null : Math.round(n(i.goal, 0, PRESETS.length - 1, 0));
  const ans: Record<string, number> = {};
  for (const q of QUESTIONS) {
    const v = i.ans?.[q.id];
    if (typeof v === "number" && q.o.some((o) => o[1] === v)) ans[q.id] = v;
  }
  return {
    goal,
    target: n(i.target, 0, 1e11, 0),
    years: Math.round(n(i.years, 1, 40, 7)),
    lump: n(i.lump, 0, 1e11, 0),
    sip: n(i.sip, 0, 1e9, 0),
    step: n(i.step, 0, 25, 10),
    exist: n(i.exist, 0, 1e11, 0),
    eret: n(i.eret, 0, 20, 7),
    rexp: n(i.rexp, 0, 1e9, 50000),
    ryrs: Math.round(n(i.ryrs, 1, 50, 25)),
    rret: n(i.rret, 0, 15, 7),
    expSel: Array.isArray(i.expSel) ? [...new Set(i.expSel.filter((x) => Number.isInteger(x) && x >= 0 && x < QBY.exp.o.length))] : [],
    ans,
  };
}

/** WhatsApp-length summary an advisor can paste to the client. */
export function summaryText(inputs: PlannerInputs, r: EngineResult, cfg: EngineConfig, goalName: string): string {
  const st = sanitize(inputs);
  const lines = [
    `Finasset Goal Planner: ${goalName} (${r.investorType})`,
    r.retirement
      ? `Retirement in ${st.years} yrs: expenses ${inr(st.rexp)}/mo today ≈ ${inr(r.firstYearExpense / 12)}/mo then; corpus needed ${inr(r.goalFuture)} to last ${st.ryrs} yrs`
      : `Target ${inr(st.target)} today ≈ ${inr(r.goalFuture)} in ${st.years} yrs (${cfg.infl}% inflation)`,
    ...(st.exist > 0 ? [`Existing investments ${inr(st.exist)} → about ${inr(r.existingAtEnd)} by then`] : []),
    `Profile: ${r.profile} | ${Object.entries(r.byClass).map(([k, v]) => `${k} ${v}%`).join(", ")}`,
    `Plan: ${inr(st.lump)} now + ${inr(st.sip)}/month SIP, stepping up ${st.step}% a year`,
    ...r.rows.map((x) => `• ${x.scheme}${x.alternate ? " or " + x.alternate : ""} (${x.weight}%): ${inr(Math.round((st.sip * x.weight) / 100))}/mo`),
    `Projected ${inr(r.corpus)} at an assumed ${r.usedReturn.toFixed(1)}% a year${r.sipNeeded ? `; SIP of ${inr(r.sipNeeded)}/month needed to reach the goal.` : "; on track for the goal."}`,
    "Illustrative, not guaranteed. Mutual Fund investments are subject to market risks, read all scheme related documents carefully. Finasset, ARN-195172.",
  ];
  return lines.join("\n");
}
