// Questionnaire, goal presets and the default engine configuration.
// The engine config (returns, inflation, schemes, models, caps) is editable by
// advisors and stored as numbered versions in the database. Every saved client
// profile records the version that produced its recommendation.

export type AssetClass = "Equity" | "Hybrid" | "Debt" | "Gold" | "Liquid";

export interface Question {
  id: string;
  grp: "cap" | "tol" | "goal";
  ch: 1 | 2;
  t: string;
  type?: "loss" | "feel";
  multi?: boolean;
  o: [label: string, score: number][];
  r: string[];
}

export const QUESTIONS: Question[] = [
  { id: "age", grp: "cap", ch: 1, t: "How old are you?", o: [["Under 30", 5], ["30–40", 4], ["40–50", 3], ["50–60", 2], ["Over 60", 1]], r: ["Time is on your side.", "A great decade to build wealth.", "Still plenty of runway.", "We will balance growth with safety.", "We will keep things steady."] },
  { id: "inc", grp: "cap", ch: 1, t: "How would you describe your income?", o: [["Stable and growing", 5], ["Stable salary", 4], ["Business, it varies", 3], ["Irregular", 2], ["Pension or none", 1]], r: ["That supports regular investing.", "A steady salary makes SIPs easy.", "We will keep a buffer for lean months.", "We will keep commitments flexible.", "We will focus on stability."] },
  { id: "dep", grp: "cap", ch: 1, t: "How many people depend on your income?", o: [["None", 5], ["1–2", 4], ["3 or more", 2]], r: ["More freedom to take a long view.", "Noted, we will plan with them in mind.", "Noted, your family’s safety comes first."] },
  { id: "emi", grp: "cap", ch: 1, t: "How much of your monthly income goes to loan EMIs?", o: [["No loans", 5], ["Under 20%", 4], ["20–40%", 3], ["Over 40%", 1]], r: ["No loans, more room to invest.", "Comfortable EMIs. Good.", "We will keep the SIP affordable.", "EMIs are heavy, so we will go gently."] },
  { id: "emg", grp: "cap", ch: 1, t: "How much emergency savings do you keep?", o: [["6+ months of expenses", 5], ["3–6 months", 4], ["Under 3 months", 2], ["None yet", 1]], r: ["A solid cushion. Nice.", "A decent cushion.", "Worth topping this up first.", "Let us build a safety fund first."] },
  { id: "exp", grp: "tol", ch: 2, multi: true, t: "Where have you invested before?", o: [["Nowhere yet", 1], ["FDs and RDs", 2], ["Physical gold", 2], ["Real estate", 2], ["Debt or hybrid funds", 3], ["Equity mutual funds", 4], ["Shares directly", 5]], r: ["Everyone starts somewhere.", "FDs are a good base.", "Gold, a classic Indian safe store.", "Property is a solid base.", "You have seen funds move.", "You know how equity behaves.", "An experienced investor."] },
  { id: "loss", grp: "tol", ch: 2, type: "loss", t: "What would you do?", o: [["Invest more while prices are low", 5], ["Stay calm and wait", 4], ["Feel uneasy, but hold on", 3], ["Sell some to stop the fall", 2], ["Sell everything", 1]], r: ["Bold. You see dips as a sale.", "Calm heads do well over time.", "Honest. Most people feel the same.", "Noted, we will cushion the swings.", "Noted, we will keep it steady."] },
  { id: "feel", grp: "tol", ch: 2, type: "feel", t: "When markets are in the news for falling, how do you feel?", o: [["Very anxious", 1], ["Uneasy", 2], ["Neutral", 3], ["Mostly calm", 4], ["Relaxed", 5]], r: ["We will keep the ride smooth.", "Noted, fewer bumps for you.", "Fair enough.", "Good, you can ride the waves.", "Relaxed investors usually stay the course."] },
  { id: "regret", grp: "tol", ch: 2, t: "Which would bother you more?", o: [["Losing ₹10,000 I invested", 2], ["Both about the same", 3], ["Missing out on a ₹20,000 gain", 5]], r: ["Losses sting more for you. Noted.", "A balanced view.", "You hate missing out. Noted."] },
  { id: "imp", grp: "goal", ch: 2, t: "If you reached only 80% of this goal, how would you feel?", o: [["Fine, I can adjust", 3], ["Disappointed, but OK", 2], ["It would really hurt", 1]], r: ["Flexible goals can take a little more risk.", "Noted, we will aim to get you there.", "A must-have goal. We will play it safer."] },
  { id: "pref", grp: "tol", ch: 2, t: "In the end, what matters most to you?", o: [["Protect my capital", 1], ["Steady income", 2], ["Balance of both", 3], ["Growth", 4], ["Maximum growth", 5]], r: ["Safety first, got it.", "Steady income, got it.", "A balance of both, got it.", "Growth, got it.", "Maximum growth, got it."] },
];

export const QBY: Record<string, Question> = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));

export const EXP_GOLD = 2;
export const EXP_REAL_ESTATE = 3;
export const EXP_NONE = 0;

export const PRESETS: { name: string; target: number; years: number; hint: string }[] = [
  { name: "House down payment", target: 2500000, years: 7, hint: "Usually 5 to 10 years away" },
  { name: "Child education", target: 3000000, years: 12, hint: "College fees grow fast" },
  { name: "Retirement", target: 30000000, years: 25, hint: "We size it from your expenses" },
  { name: "Car", target: 1000000, years: 4, hint: "A short-term goal" },
  { name: "Wealth creation", target: 5000000, years: 10, hint: "Long-term growth" },
  { name: "Park surplus", target: 500000, years: 1, hint: "Keep money safe and ready" },
];
export const RETIREMENT = 2;

export const PROFILES = ["Parking", "Conservative", "Moderately conservative", "Moderate", "Moderately aggressive", "Aggressive"];

export const TYPES: [string, string][] = [
  ["Safe Keeper", "Your money stays safe, liquid and ready when you need it."],
  ["Careful Guardian", "You protect what you have and let it grow gently."],
  ["Steady Builder", "You build wealth step by step and prefer a smooth ride."],
  ["Balanced Planner", "You balance growth with stability, and stay patient through the bumps."],
  ["Growth Seeker", "You accept bumps along the way for stronger long-term growth."],
  ["Bold Compounder", "You ride big swings for the most long-term growth."],
];

export interface TickerItem { name: string; level: number; change: number }

export interface EngineConfig {
  ret: Record<AssetClass, number>;
  infl: number;
  estimateRate: number;
  cats: Record<string, [AssetClass, string, string?]>;
  models: Record<string, number>[];
  caps: [maxYearsExclusive: number, maxLevel: number][];
  ticker: { asOf: string; items: TickerItem[] };
}

export const DEFAULT_CONFIG: EngineConfig = {
  ret: { Equity: 12, Hybrid: 10, Debt: 7, Gold: 8, Liquid: 6.5 },
  infl: 6,
  estimateRate: 10,
  cats: {
    "Large Cap": ["Equity", "ICICI Prudential Large Cap Fund"],
    "Flexi Cap": ["Equity", "HSBC Flexi Cap Fund"],
    "Large & Mid Cap": ["Equity", "WhiteOak Capital Large & Mid Cap Fund"],
    "Mid Cap": ["Equity", "HDFC Mid Cap Fund"],
    "Small Cap": ["Equity", "Nippon India Small Cap Fund"],
    "Multi Asset Allocation": ["Hybrid", "ICICI Prudential Multi-Asset Fund", "WhiteOak Capital Multi Asset Allocation Fund"],
    "Balanced Advantage": ["Hybrid", "ICICI Prudential Balanced Advantage Fund"],
    "Corporate Bond": ["Debt", "HDFC Corporate Bond Fund"],
    "Short Duration": ["Debt", "Axis Short Duration Fund"],
    Arbitrage: ["Liquid", "Kotak Arbitrage Fund"],
    Liquid: ["Liquid", "Aditya Birla Sun Life Liquid Fund"],
    Gold: ["Gold", "Nippon India Gold Savings Fund"],
  },
  models: [
    { Liquid: 40, Arbitrage: 40, "Short Duration": 20 },
    { "Large Cap": 10, "Balanced Advantage": 15, "Multi Asset Allocation": 15, "Short Duration": 25, "Corporate Bond": 25, Gold: 10 },
    { "Large Cap": 15, "Flexi Cap": 10, "Balanced Advantage": 15, "Multi Asset Allocation": 20, "Corporate Bond": 20, "Short Duration": 10, Gold: 10 },
    { "Large Cap": 10, "Flexi Cap": 25, "Large & Mid Cap": 15, "Multi Asset Allocation": 25, "Corporate Bond": 15, Gold: 10 },
    { "Flexi Cap": 25, "Large & Mid Cap": 20, "Mid Cap": 15, "Small Cap": 10, "Multi Asset Allocation": 20, Gold: 10 },
    { "Flexi Cap": 25, "Large & Mid Cap": 15, "Mid Cap": 20, "Small Cap": 20, "Multi Asset Allocation": 10, Gold: 10 },
  ],
  caps: [[3, 0], [5, 2], [7, 3], [10, 4], [99, 5]],
  ticker: {
    asOf: "1 Dec 2026",
    items: [
      { name: "NIFTY 50", level: 25893.25, change: -0.98 },
      { name: "NIFTY BANK", level: 64168.05, change: -0.96 },
      { name: "NIFTY NEXT 50", level: 73801.1, change: -0.24 },
      { name: "NIFTY MIDCAP 100", level: 62725.5, change: -0.4 },
      { name: "NIFTY SMLCAP 100", level: 19816.05, change: 0.79 },
      { name: "NIFTY 500", level: 24248.8, change: -0.58 },
      { name: "INDIA VIX", level: 15.88, change: -1.71 },
    ],
  },
};

export interface PlannerInputs {
  goal: number | null;
  target: number;
  years: number;
  lump: number;
  sip: number;
  step: number;
  exist: number;
  eret: number;
  rexp: number;
  ryrs: number;
  rret: number;
  expSel: number[];
  ans: Record<string, number>;
}

export const FRESH_INPUTS: PlannerInputs = {
  goal: null, target: 0, years: 7, lump: 0, sip: 0, step: 10, exist: 0, eret: 7,
  rexp: 50000, ryrs: 25, rret: 7, expSel: [], ans: {},
};

export const SAMPLE_INPUTS: PlannerInputs = {
  goal: 0, target: 2500000, years: 7, lump: 200000, sip: 15000, step: 10, exist: 300000, eret: 7,
  rexp: 50000, ryrs: 25, rret: 7, expSel: [1, 5],
  ans: { age: 4, inc: 4, dep: 4, emi: 4, emg: 4, exp: 4, loss: 4, feel: 4, regret: 3, imp: 2, pref: 4 },
};
