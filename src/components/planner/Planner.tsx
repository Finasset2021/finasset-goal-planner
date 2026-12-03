"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { FiniAction } from "./Fini";
import { compute, experienceScore, summaryText } from "@/lib/engine/engine";
import { EngineConfig, FRESH_INPUTS, PRESETS, PlannerInputs, QBY, QUESTIONS, RETIREMENT, SAMPLE_INPUTS, EXP_NONE } from "@/lib/engine/config";
import { inr } from "@/lib/engine/format";
import { Badge, CountUp, Donut, Face, GoalChart, GoalGauge, MarketBg, RiskDial, SafetyBar, Ticker, useReducedMotion } from "./visuals";
import { LeadForm, MeetingSaveForm } from "./LeadForm";
import { DISCLAIMER, MF_RISK } from "@/lib/consent";

// The 3D robot loads after the page is interactive, so the planner never waits for it.
const Fini = dynamic(() => import("./Fini"), { ssr: false, loading: () => <div className="fini" aria-hidden="true" /> });

type Card = { ch: 0 | 1 | 2; type?: "goal" | "amount" | "money"; q?: string };
const CARDS: Card[] = [
  { ch: 0, type: "goal" }, { ch: 0, type: "amount" }, { ch: 0, type: "money" },
  ...["age", "inc", "dep", "emi", "emg", "exp", "loss", "feel", "regret", "imp", "pref"].map((id) => ({ ch: QBY[id].ch, q: id }) as Card),
];
const CHS = ["Your goal", "Your situation", "How you feel", "Your plan"];
const STORE = "finasset-gp-v1";
const LIM: Record<string, [number, number, boolean]> = { years: [1, 40, true], ryrs: [1, 50, true], step: [0, 25, false], eret: [0, 20, false], rret: [0, 15, false] };

export interface PlannerProps {
  config: EngineConfig;
  mode: "client" | "advisor";
  ticker?: { items: { name: string; level: number; change: number }[]; label: string } | null;
}

export default function Planner({ config, mode, ticker }: PlannerProps) {
  const advisor = mode === "advisor";
  const [st, setSt] = useState<PlannerInputs>(FRESH_INPUTS);
  const [cur, setCur] = useState(0);
  const [done, setDone] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [reply, setReply] = useState("");
  const [bot, setBot] = useState<{ type: FiniAction; n: number }>({ type: "wave", n: 0 });
  const act = (type: FiniAction) => setBot((b) => ({ type, n: b.n + 1 }));
  const prevPct = useRef(0);
  const [loaded, setLoaded] = useState(advisor);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const curRef = useRef(0);
  curRef.current = cur;
  const stageRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  // Restore a client's progress on this device only.
  useEffect(() => {
    if (advisor) return;
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || "null");
      if (s?.st) { setSt({ ...FRESH_INPUTS, ...s.st }); setCur(Math.min(s.cur ?? 0, CARDS.length - 1)); setDone(!!s.done); }
    } catch {}
    setLoaded(true);
  }, [advisor]);
  useEffect(() => {
    if (advisor || !loaded) return;
    try { localStorage.setItem(STORE, JSON.stringify({ st, cur, done })); } catch {}
  }, [st, cur, done, advisor, loaded]);
  useEffect(() => {
    document.body.classList.toggle("advisor", advisor);
    document.body.classList.toggle("done", !advisor && done);
  }, [advisor, done]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const card = CARDS[cur];
  const estimate = !advisor && !done && card.ch === 0;
  const r = useMemo(() => compute(st, config, { estimate }), [st, config, estimate]);

  // Fini reacts to where the client is in the quiz.
  useEffect(() => {
    if (advisor || done) return;
    const c = CARDS[cur], first = CARDS.findIndex((x) => x.ch === c.ch) === cur;
    if (c.q === "loss") setBot((b) => ({ type: "worried", n: b.n + 1 }));
    else if (cur === 0) setBot((b) => ({ type: "wave", n: b.n + 1 }));
    else if (first) setBot((b) => ({ type: "point", n: b.n + 1 }));
  }, [cur, done, advisor]);
  // Cheer when the client's numbers first cover the whole goal.
  useEffect(() => {
    const was = prevPct.current;
    prevPct.current = r.pctFunded;
    if (!advisor && !done && CARDS[cur].ch === 0 && was < 100 && r.pctFunded >= 100 && !r.noGoal) {
      setBot((b) => ({ type: "celebrate", n: b.n + 1 }));
      setReply("That covers your whole goal!");
    }
  }, [r.pctFunded, r.noGoal, advisor, done, cur]);

  const set = (patch: Partial<PlannerInputs>) => setSt((s) => ({ ...s, ...patch }));
  const setNum = (k: keyof PlannerInputs, raw: string) => {
    let v = raw === "" ? 0 : parseFloat(raw);
    if (!isFinite(v) || v < 0) return;
    const lim = LIM[k as string];
    if (lim) { v = Math.max(lim[0], Math.min(lim[1], v)); if (lim[2]) v = Math.round(v); }
    set({ [k]: v } as Partial<PlannerInputs>);
  };
  const setAns = (id: string, v: number) => setSt((s) => ({ ...s, ans: { ...s.ans, [id]: v } }));
  const pickGoal = (i: number) => set({ goal: i, target: PRESETS[i].target, years: PRESETS[i].years });
  const toggleExp = (i: number) => setSt((s) => {
    let xs = s.expSel.includes(i) ? s.expSel.filter((x) => x !== i) : i === EXP_NONE ? [EXP_NONE] : [...s.expSel.filter((x) => x !== EXP_NONE), i];
    xs = [...new Set(xs)];
    const ans = { ...s.ans };
    const e = experienceScore(xs);
    if (e === undefined) delete ans.exp; else ans.exp = e;
    return { ...s, expSel: xs, ans };
  });

  const go = (n: number) => {
    if (timer.current) clearTimeout(timer.current);
    setReply("");
    if (n >= CARDS.length) {
      setDone(true);
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      return;
    }
    setCur(Math.max(0, n));
    const el = stageRef.current;
    if (el) { const y = el.getBoundingClientRect().top + scrollY - 8; if (scrollY > y) window.scrollTo({ top: y }); }
  };
  const later = (fn: () => void, ms: number) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };

  /* ---------- quiz card ---------- */
  const numField = (k: keyof PlannerInputs, label: string, hint?: string) => (
    <div className="fld" key={k}>
      <label htmlFor={`q_${k}`}>{label}</label>
      <input id={`q_${k}`} type="number" min={0} inputMode="numeric" placeholder="0" value={(st[k] as number) || ""} onChange={(e) => setNum(k, e.target.value)} />
      <small>{hint ? hint + " · " : ""}{inr(st[k] as number)}</small>
    </div>
  );
  const rangeField = (k: "years" | "ryrs", label: string, mn: number, mx: number) => (
    <div className="fld" key={k}>
      <label htmlFor={`q_${k}`}>{label} <output>{st[k]} yrs</output></label>
      <input id={`q_${k}`} type="range" min={mn} max={mx} step={1} value={st[k]} onChange={(e) => setNum(k, e.target.value)} />
    </div>
  );
  const cont = (disabled = false) => <button className="btn wide" type="button" disabled={disabled} onClick={() => go(cur + 1)}>Continue</button>;

  function renderQuiz() {
    if (card.type === "goal")
      return (<>
        <h2 className="qt" tabIndex={-1}>What are you saving for?</h2>
        <div className="tiles">
          {PRESETS.map((p, i) => (
            <button key={p.name} type="button" className={"tile" + (st.goal === i ? " sel" : "")} onClick={() => { pickGoal(i); act("thumbs"); setReply(`${p.name}: a great goal to plan for.`); const at = cur; later(() => { if (curRef.current === at) go(at + 1); }, 350); }}>
              <b>{p.name}</b><small>{p.hint}</small>
            </button>
          ))}
        </div>
      </>);
    if (card.type === "amount")
      return st.goal === RETIREMENT ? (<>
        <h2 className="qt" tabIndex={-1}>Let us size your retirement</h2>
        {rangeField("years", "Years until you retire", 1, 40)}
        {numField("rexp", "Monthly household expenses today (₹)")}
        {rangeField("ryrs", "Years the money must last", 5, 40)}
        {cont()}
      </>) : (<>
        <h2 className="qt" tabIndex={-1}>How much, and when?</h2>
        {numField("target", "Amount needed, in today’s money (₹)")}
        {rangeField("years", "Years from now", 1, 30)}
        {cont(!st.target)}
      </>);
    if (card.type === "money")
      return (<>
        <h2 className="qt" tabIndex={-1}>What can you put in?</h2>
        {numField("lump", "Amount you can invest now (₹)")}
        {numField("sip", "Monthly SIP you can start (₹)")}
        {numField("exist", "Savings already set aside for this goal (₹)", "Funds, FDs or savings")}
        {cont()}
      </>);

    const q = QBY[card.q!];
    if (q.multi)
      return (<>
        <h2 className="qt" tabIndex={-1}>{q.t}</h2>
        <p className="split" style={{ marginTop: -8 }}>Pick all that apply.</p>
        <div className="opts">
          {q.o.map((o, i) => (
            <button key={o[0]} type="button" className={"opt" + (st.expSel.includes(i) ? " sel" : "")} aria-pressed={st.expSel.includes(i)}
              onClick={() => {
                toggleExp(i);
                const next = st.expSel.includes(i) ? st.expSel.filter((x) => x !== i) : i === EXP_NONE ? [EXP_NONE] : [...st.expSel.filter((x) => x !== EXP_NONE), i];
                const top = next.length ? next.reduce((a, b) => (q.o[b][1] >= q.o[a][1] ? b : a)) : null;
                setReply(top == null ? "" : q.r[top]);
                act("nod");
              }}>
              <span>{o[0]}</span>
            </button>
          ))}
        </div>
        {cont(!st.expSel.length)}
      </>);
    if (q.type === "feel") {
      const v = st.ans.feel ?? 3, i = q.o.findIndex((o) => o[1] === v);
      return (<>
        <h2 className="qt" tabIndex={-1}>{q.t}</h2>
        <div className="feel">
          <Face m={v} />
          <b>{q.o[i][0]}</b>
          <input type="range" min={1} max={5} step={1} value={v} aria-label="How you feel, from very anxious to relaxed" onChange={(e) => setAns("feel", +e.target.value)} />
          <div className="meta" style={{ margin: "2px 0 0" }}><span>Very anxious</span><span>Relaxed</span></div>
        </div>
        <button className="btn wide" type="button" onClick={() => { if (st.ans.feel == null) setAns("feel", 3); go(cur + 1); }}>Continue</button>
      </>);
    }
    const opts = (
      <>
        <div className="opts">
          {q.o.map((o, i) => (
            <button key={o[0]} type="button" className={"opt" + (st.ans[q.id] === o[1] ? " sel" : "")}
              onClick={() => { setAns(q.id, o[1]); setReply(q.r[i]); act(q.type === "loss" ? (o[1] >= 3 ? "relieved" : "nod") : o[1] >= 3 ? "thumbs" : "nod"); const at = cur; later(() => { if (curRef.current === at) go(at + 1); }, 1000); }}>
              {q.type === "loss" && <Face m={o[1]} />}<span>{o[0]}</span>
            </button>
          ))}
        </div>
      </>
    );
    if (q.type === "loss") return (<>
      <h2 className="qt" tabIndex={-1}>You invest ₹1,00,000. Six months later, it shows ₹80,000.</h2>
      <LossCard />
      <h2 className="qt" style={{ fontSize: 20 }}>{q.t}</h2>
      {opts}
    </>);
    return (<><h2 className="qt" tabIndex={-1}>{q.t}</h2>{opts}</>);
  }

  /* ---------- results ---------- */
  const on = r.corpus >= r.goalFuture && !r.noGoal;
  const sipMax = Math.max(50000, Math.ceil((Math.max(st.sip, r.sipNeededAny) * 1.6) / 5000) * 5000);
  const sipTotal = r.invested - st.lump - st.exist;
  const [copied, setCopied] = useState("");
  const summary = advisor ? summaryText(st, r, config, st.goal == null ? "Goal not chosen" : PRESETS[st.goal].name) : "";

  const results = (
    <aside className="res" id="res" aria-live="polite">
      {advisor && <h2>Recommendation</h2>}
      <div className="resgrid">
        <div>
          <div className="dials"><RiskDial r={r} /><GoalGauge r={r} years={st.years} /></div>
          <h3>Where each rupee goes</h3>
          <p className="split">{Object.entries(r.byClass).map(([k, v]) => `${k} ${v}%`).join(" · ")}</p>
          <Donut r={r} sip={st.sip} sel={sel} onSel={setSel} />
          <h3>The maths</h3>
          <div className="maths">
            <div><i /><span>Goal today {r.retirement ? `(from ${inr(st.rexp)}/mo expenses)` : inr(st.target)}<small>{r.retirement ? `Expenses grow at ${config.infl}% to ${inr(r.firstYearExpense / 12)}/mo; corpus lasts ${st.ryrs} yrs at ${st.rret}%` : `× (1 + ${config.infl}% inflation)^${st.years} yrs`}</small></span><b><CountUp value={r.goalFuture} /></b></div>
            <div><i /><span>You put in<small>{inr(st.lump)} now + {inr(sipTotal)} in SIPs{st.exist ? ` + ${inr(st.exist)} already saved` : ""}</small></span><b><CountUp value={r.invested} /></b></div>
            <div><i>+</i><span>Growth<small>at an assumed {r.usedReturn.toFixed(1)}% a year{st.exist ? ` (${st.eret}% on savings)` : ""}</small></span><b className="ok"><CountUp value={r.growth} /></b></div>
            <div className="tot"><i>=</i><span>Projected corpus<small>{r.noGoal ? "Choose a goal to compare" : on ? `Surplus of ${inr(r.corpus - r.goalFuture)} over the goal` : `Short of the goal by ${inr(r.goalFuture - r.corpus)}`}</small></span><b><CountUp value={r.corpus} /></b></div>
          </div>
        </div>
        <div>
          <h3>Goal track</h3>
          <p className="split">Drag or hover across the chart to see any year. The shaded band shows returns 2% a year lower or higher.</p>
          <GoalChart r={r} />
          <div className="play">
            <h3>Try it: move the sliders</h3>
            <div className="sl"><label htmlFor="sipR">Monthly SIP <output>{inr(st.sip)}/mo</output></label><input type="range" id="sipR" min={0} max={sipMax} step={500} value={st.sip} onChange={(e) => set({ sip: +e.target.value })} /></div>
            <div className="sl"><label htmlFor="stepR">Yearly step-up <output>{st.step}% a year</output></label><input type="range" id="stepR" min={0} max={25} step={1} value={st.step} onChange={(e) => set({ step: +e.target.value })} /></div>
          </div>
          <div className="kpis">
            {[[r.retirement ? "Corpus needed" : "Goal in future money", inr(r.goalFuture), ""], ["Projected corpus", inr(r.corpus), on ? "ok" : "gap"], [on ? "Surplus" : "Shortfall", inr(Math.abs(r.corpus - r.goalFuture)), on ? "ok" : "gap"], ["SIP needed for goal", r.sipNeeded ? `${inr(r.sipNeeded)}/mo` : "On track", r.sipNeeded ? "gap" : "ok"]].map((k) => (
              <div className="kpi" key={k[0]}><small>{k[0]}</small><b className={k[2]}>{k[1]}</b></div>
            ))}
          </div>
          {r.delayYears > 0 && r.sipNeededIfDelayed > r.sipNeededAny && (
            <p className="delay">Cost of waiting: starting {r.delayYears} year{r.delayYears > 1 ? "s" : ""} later raises the SIP needed from <b>{inr(r.sipNeededAny)}</b> to <b>{inr(r.sipNeededIfDelayed)}</b> a month.</p>
          )}
          {advisor ? (
            <>
              {r.flags.length > 0 && <div className="note"><b>Points to discuss</b><ul>{r.flags.map((f) => <li key={f}>{f}</li>)}</ul></div>}
              <h3>How the engine decided</h3>
              <ol className="trace">{r.trace.map((t) => <li key={t}>{t}</li>)}</ol>
              <h3>Scheme-wise SIP</h3>
              <div className="scroll"><table><thead><tr><th>Scheme</th><th className="r">Weight</th><th className="r">SIP / month</th><th className="r">Now</th></tr></thead>
                <tbody>{r.rows.map((x) => (
                  <tr key={x.category}><td>{x.scheme}{x.alternate && <><br /><small>or {x.alternate}</small></>}<br /><small style={{ color: "var(--mute)" }}>{x.category}</small></td>
                    <td className="r">{x.weight}%</td><td className="r">{inr(Math.round((st.sip * x.weight) / 100))}</td><td className="r">{inr(Math.round((st.lump * x.weight) / 100))}</td></tr>
                ))}</tbody></table></div>
              <h3>Client summary</h3>
              <textarea readOnly value={summary} aria-label="Client summary text" />
              <div className="btns">
                <button className="btn" type="button" onClick={async () => { try { await navigator.clipboard.writeText(summary); setCopied("Copied"); } catch { setCopied("Select the text above and copy it"); } }}>Copy summary</button>
                <span className="split" style={{ alignSelf: "center" }}>{copied}</span>
              </div>
              <MeetingSaveForm inputs={st} disabled={st.goal == null} />
            </>
          ) : (
            <LeadForm inputs={st} investorType={r.investorType} />
          )}
        </div>
      </div>
    </aside>
  );

  /* ---------- advisor one-page form ---------- */
  const advForm = (
    <div id="advForm" style={{ display: "block" }}>
      <section className="q">
        <h2>Goal</h2>
        <div className="chips" style={{ margin: "10px 0 14px" }}>
          {PRESETS.map((p, i) => (
            <label key={p.name}><input type="radio" name="aGoal" checked={st.goal === i} onChange={() => pickGoal(i)} /><span>{p.name}</span></label>
          ))}
        </div>
        <div className="grid2">
          {([["target", "Amount needed today (₹)", st.goal !== RETIREMENT], ["years", "Years to goal", true], ["rexp", "Monthly expenses today (₹)", st.goal === RETIREMENT], ["ryrs", "Years corpus must last", st.goal === RETIREMENT], ["rret", "Return after retiring (%)", st.goal === RETIREMENT], ["lump", "Invest now (₹)", true], ["sip", "Monthly SIP (₹)", true], ["step", "Yearly step-up (%)", true], ["exist", "Existing investments (₹)", true], ["eret", "Return on existing (%)", true]] as [keyof PlannerInputs, string, boolean][])
            .filter((f) => f[2]).map(([k, l]) => (
              <div className="fld" key={k}><label htmlFor={`a_${k}`}>{l}</label><input id={`a_${k}`} type="number" min={0} value={st[k] as number} onChange={(e) => setNum(k, e.target.value)} /></div>
            ))}
        </div>
      </section>
      <section className="q">
        <h2>Client answers</h2>
        <p className="split">Capacity: age, income, dependents, EMIs, emergency fund. Tolerance: experience, loss reaction, market feeling, regret, preference. Goal importance adjusts the horizon cap.</p>
        {QUESTIONS.map((q) => (
          <div className="qq" key={q.id} role={q.multi ? "group" : "radiogroup"} aria-label={q.t}>
            <p>{q.type === "loss" ? "If ₹1,00,000 fell to ₹80,000 in six months, you would" : q.t}</p>
            <div className="chips">
              {q.o.map((o, i) => q.multi ? (
                <label key={o[0]}><input type="checkbox" checked={st.expSel.includes(i)} onChange={() => toggleExp(i)} /><span>{o[0]}</span></label>
              ) : (
                <label key={o[0]}><input type="radio" name={`a_${q.id}`} checked={st.ans[q.id] === o[1]} onChange={() => setAns(q.id, o[1])} /><span>{o[0]}</span></label>
              ))}
            </div>
          </div>
        ))}
        <div className="btns">
          <button className="btn alt" type="button" onClick={() => setSt(SAMPLE_INPUTS)}>Load sample client</button>
          <button className="btn alt" type="button" onClick={() => setSt(FRESH_INPUTS)}>Start a blank client</button>
        </div>
      </section>
    </div>
  );

  if (advisor) return <main className="band"><div className="wrap">{advForm}{results}</div></main>;

  const inCh = CARDS.filter((c) => c.ch === card.ch), pos = inCh.indexOf(card), rem = CARDS.length - cur;
  const feelIdx = QBY.feel.o.findIndex((o) => o[1] === (st.ans.feel ?? 3));
  const prompt =
    card.type === "goal" ? "Hi, I'm Fini! Pick a goal and I'll help you plan for it."
    : card.type === "amount" ? (st.goal === RETIREMENT ? "Tell me about your retirement. I'll work out the money you'll need." : "How much do you need, and when? Today's prices are fine.")
    : card.type === "money" ? "What can you put in? Watch the gauge fill up."
    : card.q === "loss" ? "Imagine this happened to your money…"
    : card.q === "feel" ? QBY.feel.r[feelIdx]
    : card.q === "exp" ? "Pick all that apply, then tap Continue."
    : pos === 0 && card.ch === 1 ? "Now a few quick questions about your situation."
    : pos === 0 && card.ch === 2 ? "Last chapter: how you feel about ups and downs."
    : "Tap the answer that fits you best.";
  const bubble = card.q === "feel" ? prompt : reply || prompt;
  return (
    <>
      <header className="band mkt">
        <MarketBg h={200} seed={11} />
        <div className="wrap">
          <div className="brand">
            <span className="logo"><img src="/finasset-logo.png" width={520} height={382} alt="Finasset, Loans and Investment" /></span>
            <div><h1>Goal Planner</h1><p className="sub">Two minutes, four short chapters, one clear plan</p></div>
          </div>
        </div>
      </header>
      {ticker && <Ticker items={ticker.items} label={ticker.label} />}

      {done && (
        <section className="band mkt reveal" id="reveal">
          <MarketBg h={300} seed={29} />
          <div className="wrap">
            <div className="revbots">
              <Fini action={{ type: "celebrate", n: 1 }} className="fini-lg" />
              <Badge level={r.level} />
            </div>
            <div>
              <p className="you">You are a</p>
              <p className="type">{r.investorType}</p>
              <p className="desc">{r.investorTypeText} Risk profile: {r.profile}.</p>
              <button className="btn" type="button" onClick={() => { setDone(false); setCur(0); }}>Change my answers</button>
            </div>
          </div>
        </section>
      )}

      <main className="band"><div className="wrap">
        {!done && loaded && (
          <div id="stage" className="stage" ref={stageRef}>
            <div className="prog" aria-hidden="true">
              {[0, 1, 2, 3].map((i) => <i key={i}><b style={{ width: (i < card.ch ? 100 : i === card.ch ? (pos / inCh.length) * 100 : 0) + "%" }} /></i>)}
            </div>
            <div className="meta">
              <span><strong>Chapter {card.ch + 1} of 4: {CHS[card.ch]}</strong> · question {pos + 1} of {inCh.length}</span>
              <span>{rem <= 3 ? "Almost done" : `About ${Math.max(1, Math.round((rem * 8) / 60))} min left`}</span>
            </div>
            <div className="slot">
              {card.ch === 0 ? <GoalGauge r={r} years={st.years} compact /> : card.ch === 1 ? <SafetyBar r={r} /> : <RiskDial r={r} compact />}
            </div>
            <div className="guide">
              <Fini action={bot} mood={card.q === "feel" ? (st.ans.feel ?? 3) : null} />
              <p className="bubble" aria-live="polite" key={bubble}>{bubble}</p>
            </div>
            <div className="card" key={cur}>{renderQuiz()}</div>
            <div className="meta" style={{ marginTop: 8 }}>
              <button className="linkbtn" type="button" style={{ visibility: cur ? "visible" : "hidden" }} onClick={() => go(cur - 1)}>← Back</button>
              <span className="split" style={{ margin: 0 }}>Your answers stay on this device until you choose to share them.</span>
            </div>
          </div>
        )}
        {done && results}
      </div></main>

      <footer className="band"><div className="wrap">
        <img className="flogo" src="/finasset-logo.png" width={520} height={382} alt="Finasset" />
        <p><b>NLF Adhira Asset Services LLP (Finasset)</b>, AMFI-registered Mutual Fund Distributor, ARN-195172, Bhubaneswar. Call 0674-2542670 or write to nlfadhira@gmail.com.</p>
        <p>{DISCLAIMER} Index levels in the ticker are for information only, may be delayed, and are not a recommendation.</p>
        <p><b>{MF_RISK}</b></p>
      </div></footer>
    </>
  );
}

function LossCard() {
  // Value line falling from ₹1,00,000 to ₹80,000, drawn once on mount.
  let s = 5;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  let d = "M0,14";
  for (let i = 1; i <= 30; i++) { const v = i === 30 ? 92 : Math.min(96, Math.max(10, 14 + 78 * Math.pow(i / 30, 1.3) + (rnd() - 0.5) * 14)); d += ` L${i * 10},${v.toFixed(1)}`; }
  return (
    <div className="loss">
      <svg viewBox="0 0 300 110" preserveAspectRatio="none" aria-hidden="true">
        <line x1={0} x2={300} y1={14} y2={14} stroke="var(--line)" strokeDasharray="4 4" />
        <path className="draw" pathLength={100} d={d} fill="none" stroke="var(--red)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
      </svg>
      <small>Value today</small>
      <span className="big"><LossCount /></span>
    </div>
  );
}
function LossCount() {
  const [v, setV] = useState(100000);
  useEffect(() => { const t = setTimeout(() => setV(80000), 300); return () => clearTimeout(t); }, []);
  return <CountUp value={v} fmt={(x) => "₹" + (Math.round(x / 100) * 100).toLocaleString("en-IN")} />;
}
