"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { EngineResult } from "@/lib/engine/engine";
import type { TickerItem } from "@/lib/engine/config";
import { inr } from "@/lib/engine/format";

export const RISKC = ["#2e9a58", "#8cc63f", "#f2c230", "#ec8a1f", "#d9442b"];
export const CLASS_COLOURS: Record<string, string[]> = {
  Equity: ["var(--blue)", "var(--blue2)", "var(--blue3)", "var(--blue4)"],
  Hybrid: ["#6f5bd0"],
  Debt: ["var(--green)", "var(--green2)"],
  Gold: ["var(--orange)"],
  Liquid: ["#29a3a3", "#7fcfcf"],
};
export function rowColours(r: EngineResult) {
  const used: Record<string, number> = {};
  return r.rows.map((x) => {
    const a = CLASS_COLOURS[x.assetClass];
    used[x.assetClass] = used[x.assetClass] ?? 0;
    return a[used[x.assetClass]++ % a.length];
  });
}

function seeded(s: number) {
  let seed = s;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

export const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const f = () => setR(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return r;
}

/** Counts smoothly from the previous value to the new one. */
export function CountUp({ value, fmt = inr }: { value: number; fmt?: (v: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const reduced = useReducedMotion();
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (reduced || start === value) { setShown(value); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - k, 3);
      setShown(start + (value - start) * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return <>{fmt(shown)}</>;
}

/* ---------- market background and ticker ---------- */
function marketSvg(w: number, h: number, s: number) {
  const rnd = seeded(s);
  let v = h * 0.6, candles = "", line = "";
  const n = 80, dx = w / n;
  for (let i = 0; i <= n; i++) {
    const o = v;
    v = Math.max(h * 0.15, Math.min(h * 0.85, v + (rnd() - 0.53) * h * 0.09));
    const x = i * dx;
    line += (i ? " L" : "M") + x.toFixed(1) + "," + v.toFixed(1);
    if (i % 2 === 0) {
      const up = v < o, c = up ? "#5fd08a" : "#ff8a75";
      const top = Math.min(o, v) - rnd() * 8, bot = Math.max(o, v) + rnd() * 8;
      candles += `<line x1="${x}" x2="${x}" y1="${top.toFixed(1)}" y2="${bot.toFixed(1)}" stroke="${c}"/><rect x="${x - 3}" y="${Math.min(o, v).toFixed(1)}" width="6" height="${Math.max(2, Math.abs(o - v)).toFixed(1)}" fill="${c}"/>`;
    }
  }
  let grid = "";
  for (let i = 1; i < 5; i++) grid += `<line x1="0" x2="${w}" y1="${(h * i) / 5}" y2="${(h * i) / 5}" stroke="#fff" stroke-opacity=".25" stroke-dasharray="2 6"/>`;
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${grid}<g opacity=".7">${candles}</g><path d="${line} L${w},${h} L0,${h}Z" fill="#fff" fill-opacity=".07"/><path d="${line}" fill="none" stroke="#fff" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
export function MarketBg({ h, seed }: { h: number; seed: number }) {
  const svg = marketSvg(1200, h, seed);
  return (
    <div className="bg" aria-hidden="true">
      <div className="drift" dangerouslySetInnerHTML={{ __html: svg + svg }} />
    </div>
  );
}

export function Ticker({ items, asOf }: { items: TickerItem[]; asOf: string }) {
  if (!items.length) return null;
  const row = (k: string) => (
    <>
      {items.map((t) => (
        <span key={k + t.name}>
          <b>{t.name}</b>
          {t.level.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{" "}
          <span className={t.change >= 0 ? "up" : "dn"} style={{ padding: 0, border: 0 }}>{t.change >= 0 ? "▲ " : "▼ "}{Math.abs(t.change).toFixed(2)}%</span>
        </span>
      ))}
      <span key={k + "asof"}><em>NSE close, {asOf} · snapshot, not live</em></span>
    </>
  );
  return (
    <div className="tick" aria-label={`NSE index closing levels on ${asOf}`}>
      <div className="track">{row("a")}{row("b")}</div>
    </div>
  );
}

/* ---------- dials ---------- */
const P = (r: number, a: number) => `${(100 + r * Math.cos((a * Math.PI) / 180)).toFixed(2)},${(108 - r * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
const arc = (r: number, a0: number, a1: number) => `M${P(r, a0)} A${r} ${r} 0 0 1 ${P(r, a1)}`;

/** Sets a style one frame after mount so CSS transitions animate from the starting position. */
function useNextFrame<T>(value: T, initial: T) {
  const [v, setV] = useState(initial);
  useEffect(() => { const id = requestAnimationFrame(() => setV(value)); return () => cancelAnimationFrame(id); }, [value]);
  return v;
}

export function RiskDial({ r, compact }: { r: EngineResult; compact?: boolean }) {
  const ang = r.level === 0 ? 176 : 180 - (r.level - 0.5) * 36;
  const rot = useNextFrame(90 - ang, -90);
  return (
    <figure className="dial">
      <svg viewBox="0 0 200 128" aria-hidden="true">
        {RISKC.map((c, i) => <path key={c} d={arc(80, 180 - i * 36 - (i ? 1 : 0), 180 - (i + 1) * 36 + (i < 4 ? 1 : 0))} stroke={c} strokeWidth={20} fill="none" />)}
        {!compact && <><text x={20} y={126} textAnchor="middle">Low</text><text x={180} y={126} textAnchor="middle">High</text></>}
        <g className="needle" style={{ transform: `rotate(${rot}deg)` }}>
          <polygon points="95,108 100,40 105,108" fill="var(--ink)" />
          <circle cx={100} cy={108} r={8} fill="var(--ink)" />
          <circle cx={100} cy={108} r={3} fill="var(--bg)" />
        </g>
      </svg>
      <figcaption>
        <b>{r.profile}</b>
        <span>{r.level === 0 ? "Short horizon: money kept safe and liquid" : `Assumed return about ${r.mixReturn.toFixed(1)}% a year`}</span>
      </figcaption>
    </figure>
  );
}

export function GoalGauge({ r, years, compact }: { r: EngineResult; years: number; compact?: boolean }) {
  const pc = Math.max(0, Math.min(100, r.pctFunded)), full = r.pctFunded >= 100;
  const off = useNextFrame(100 - pc, 100);
  const caption = r.noGoal ? "Pick a goal to start"
    : full ? (r.goalHitYear != null && r.goalHitYear < years ? `funded: goal reached in year ${r.goalHitYear}` : "of goal funded: on track")
    : r.estimate ? (r.pctFunded > 0 ? `of goal funded (estimate at ${r.usedReturn}% a year)` : "Add your investments to fill this up")
    : "of goal funded";
  return (
    <figure className="dial">
      <svg viewBox="0 0 200 128" aria-hidden="true">
        <path d={arc(80, 180, 0)} stroke="var(--line)" strokeWidth={20} fill="none" strokeLinecap="round" />
        <path className="gfill" d={arc(80, 180, 0)} pathLength={100} strokeDasharray="100 200" strokeDashoffset={off} stroke={full ? "var(--green)" : "var(--orange)"} strokeWidth={20} fill="none" strokeLinecap="round" />
        {!compact && <><text x={20} y={126} textAnchor="middle">0</text><text x={180} y={126} textAnchor="middle">Goal</text></>}
      </svg>
      <figcaption>
        <b style={{ color: full ? "var(--green)" : "var(--orange)" }}><CountUp value={Math.round(r.pctFunded)} fmt={(v) => Math.round(v) + "%"} /></b>
        <span>{caption}</span>
      </figcaption>
    </figure>
  );
}

export function SafetyBar({ r }: { r: EngineResult }) {
  const name = ["Thin", "Building", "Moderate", "Strong", "Very strong"][r.capacityLevel - 1];
  const w = useNextFrame(((r.capacity - 1) / 4) * 100, 0);
  return (
    <figure className="dial safe">
      <figcaption><b>Safety net: {name}</b><span>How much risk your finances can absorb</span></figcaption>
      <div className="bar"><i style={{ width: w + "%" }} /></div>
    </figure>
  );
}

/* ---------- donut ---------- */
export function Donut({ r, sip, sel, onSel }: { r: EngineResult; sip: number; sel: number | null; onSel: (i: number | null) => void }) {
  const cols = rowColours(r);
  const sec = (r1: number, r2: number, s: number, e: number) => {
    const L = e - s > 180 ? 1 : 0;
    const p = (rr: number, a: number) => `${(110 + rr * Math.cos((a * Math.PI) / 180)).toFixed(2)},${(110 + rr * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
    return `M${p(r1, s)} A${r1} ${r1} 0 ${L} 1 ${p(r1, e)} L${p(r2, e)} A${r2} ${r2} 0 ${L} 0 ${p(r2, s)}Z`;
  };
  let a = -90;
  const outer = r.rows.map((x, i) => { const sw = Math.min(x.weight * 3.6, 359.5), d = sec(104, 76, a + 0.7, a + sw - 0.7); a += x.weight * 3.6; return { d, i, x }; });
  a = -90;
  const inner = Object.entries(r.byClass).map(([c, w]) => { const sw = Math.min(w * 3.6, 359.5), d = sec(70, 60, a + 0.7, a + sw - 0.7); a += w * 3.6; return { d, c }; });
  const x = sel == null ? null : r.rows[sel];
  return (
    <div className="mix" onMouseLeave={() => onSel(null)}>
      <svg viewBox="0 0 220 220" id="donut" role="img" aria-label="Allocation by category">
        {outer.map(({ d, i, x }) => (
          <path key={x.category} d={d} fill={cols[i]} tabIndex={0} data-i={i} className={sel === i ? "on" : sel != null ? "dim" : ""}
            onMouseEnter={() => onSel(i)} onFocus={() => onSel(i)} onClick={() => onSel(i)}>
            <title>{`${x.category} ${x.weight}%`}</title>
          </path>
        ))}
        {inner.map(({ d, c }) => <path key={c} d={d} fill={CLASS_COLOURS[c][0]} opacity={0.55} />)}
        <text className="dsm" x={110} y={94} textAnchor="middle">{x ? (x.category.length > 18 ? x.category.slice(0, 17) + "…" : x.category) : "Monthly SIP"}</text>
        <text x={110} y={120} textAnchor="middle" style={{ fontSize: 24, fontWeight: 800 }}>{x ? x.weight + "%" : inr(sip)}</text>
        <text className="dsm" x={110} y={142} textAnchor="middle">{x ? `${inr(Math.round((sip * x.weight) / 100))} a month` : `${r.rows.length} categories`}</text>
      </svg>
      <ul className="legend">
        {r.rows.map((x, i) => (
          <li key={x.category} className={sel === i ? "on" : ""} onMouseEnter={() => onSel(i)} onClick={() => onSel(i)}>
            <span className="n"><span className="sw" style={{ background: cols[i] }} />{x.category}</span>
            <em>{x.weight}% · {inr(Math.round((sip * x.weight) / 100))}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- goal chart ---------- */
export function GoalChart({ r }: { r: EngineResult }) {
  const box = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ W: 0, H: 0 });
  const [scrub, setScrub] = useState<number | null>(null);
  const [tipPos, setTipPos] = useState({ left: 0, top: 4 });
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth, H: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const n = r.path.length - 1 || 1, { W, H } = size, narrow = W < 520;
  const m = { l: 10, r: narrow ? 62 : 74, t: 22, b: 28 }, iw = W - m.l - m.r, ih = H - m.t - m.b;
  const maxV = Math.max(r.goalFuture, r.high[r.high.length - 1][1], 1000) * 1.06;
  const x = (k: number) => m.l + (iw * k) / n, y = (v: number) => m.t + ih * (1 - v / maxV);
  const pts = (a: typeof r.path, i: 1 | 2) => a.map((p) => `${x(p[0]).toFixed(1)},${y(p[i]).toFixed(1)}`);
  const area = (a: typeof r.path, i: 1 | 2) => `M${x(0)},${y(0)} L${pts(a, i).join(" L")} L${x(n)},${y(0)}Z`;
  const k = scrub == null ? n : Math.min(scrub, n), kx = x(k), p = r.path[k];
  const step = n > 12 ? (narrow ? 10 : 5) : n > 6 ? 2 : 1;
  const ty = y(r.goalFuture), ey = y(r.corpus), sep = Math.abs(ty - ey) < 34;

  useIsoLayoutEffect(() => {
    const t = tipRef.current;
    if (!t || !W) return;
    const tw = t.offsetWidth;
    setTipPos({ left: Math.max(tw / 2 + 2, Math.min(W - tw / 2 - 2, kx)), top: y(p[1]) < m.t + 70 && kx > W / 2 ? y(0) - t.offsetHeight - 6 : 4 });
  }, [W, H, k, r]);

  const scrubAt = (e: React.PointerEvent) => {
    const b = (e.currentTarget as SVGElement).getBoundingClientRect();
    setScrub(Math.max(0, Math.min(n, Math.round(((e.clientX - b.left - m.l) / iw) * n))));
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setScrub(Math.max(0, Math.min(n, (scrub ?? n) + (e.key === "ArrowRight" ? 1 : -1))));
  };

  return (
    <div className="fig" ref={box}>
      <svg id="chart" tabIndex={0} role="img" aria-label="Projected corpus versus goal; use arrow keys to move through the years"
        onPointerMove={scrubAt} onPointerDown={scrubAt} onPointerLeave={() => setScrub(null)} onKeyDown={keys}>
        {W > 0 && (
          <>
            <defs>
              <linearGradient id="gv" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" style={{ stopColor: "var(--blue)", stopOpacity: 0.95 }} />
                <stop offset="1" style={{ stopColor: "var(--blue)", stopOpacity: 0.5 }} />
              </linearGradient>
            </defs>
            {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={m.l} x2={m.l + iw} y1={y(maxV * f)} y2={y(maxV * f)} stroke="var(--line)" strokeDasharray="2 4" />)}
            <path d={`M${pts(r.high, 1).join(" L")} L${pts(r.low, 1).reverse().join(" L")}Z`} fill="var(--blue3)" opacity={0.45} />
            <path d={area(r.path, 1)} fill="url(#gv)" />
            <path d={area(r.path, 2)} fill="var(--blue3)" />
            <line x1={m.l} x2={m.l + iw} y1={y(0)} y2={y(0)} stroke="var(--line)" />
            {!r.noGoal && <line x1={m.l} x2={m.l + iw} y1={ty} y2={ty} stroke="var(--orange)" strokeWidth={2.5} strokeDasharray="7 5" />}
            {Array.from({ length: Math.floor(n / step) + 1 }, (_, j) => j * step).map((i) => (
              <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : "middle"}>{i === 0 ? "Now" : `Yr ${i}`}</text>
            ))}
            {!r.noGoal && <text x={m.l + iw} y={ty - 7} textAnchor="end" style={{ fill: "var(--orange)", fontWeight: 700 }}>Goal {inr(r.goalFuture)}</text>}
            <text x={m.l + iw + 6} y={sep ? Math.max(ey, ty) + 16 : ey + 4} style={{ fill: "var(--blue)", fontWeight: 700 }}>{inr(r.corpus)}</text>
            {r.goalHitYear != null && r.goalHitYear > 0 && (() => {
              const hx = x(r.goalHitYear), hy = y(r.path[r.goalHitYear][1]);
              return <><circle cx={hx} cy={hy} r={6} fill="var(--orange)" stroke="var(--panel)" strokeWidth={2} /><text x={hx} y={hy + 20} textAnchor={hx > W * 0.6 ? "end" : "start"} style={{ fill: "var(--ink)", fontWeight: 700 }}>Goal reached, Yr {r.goalHitYear}</text></>;
            })()}
            <line x1={kx} x2={kx} y1={m.t} y2={y(0)} stroke="var(--ink)" strokeOpacity={0.45} />
            <circle cx={kx} cy={y(p[1])} r={5} fill="var(--blue)" stroke="var(--panel)" strokeWidth={2} />
            <circle cx={kx} cy={y(p[2])} r={4} fill="var(--blue2)" stroke="var(--panel)" strokeWidth={2} />
          </>
        )}
      </svg>
      <div className="tip" ref={tipRef} style={{ left: tipPos.left, top: tipPos.top }}>
        <b>{k ? `Year ${k}` : "Today"}</b> · corpus {inr(p[1])}<br />
        You put in {inr(p[2])} · growth {inr(p[1] - p[2])}<br />
        Range {inr(r.low[k][1])} to {inr(r.high[k][1])}
      </div>
    </div>
  );
}

/* ---------- faces and badge ---------- */
const FACEC = ["#f08a5d", "#f5b041", "#f7dc6f", "#a9dc76", "#5cc98a"];
export function Face({ m }: { m: number }) {
  const c = 26 + (m - 3) * 3.2, end = 26 - (m - 3) * 0.6;
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <circle cx={20} cy={20} r={18} fill={FACEC[m - 1]} />
      <circle cx={20} cy={20} r={18} fill="none" stroke="#000" strokeOpacity={0.12} />
      {m <= 2 && <path d={`M11 13 L17 ${m === 1 ? 11 : 12.5} M29 13 L23 ${m === 1 ? 11 : 12.5}`} stroke="#2a2a2a" strokeWidth={1.8} strokeLinecap="round" />}
      <circle cx={14} cy={17} r={2.2} fill="#2a2a2a" />
      <circle cx={26} cy={17} r={2.2} fill="#2a2a2a" />
      <path d={`M12.5 ${end} Q20 ${c} 27.5 ${end}`} fill="none" stroke="#2a2a2a" strokeWidth={2.2} strokeLinecap="round" />
    </svg>
  );
}

export function Badge({ level }: { level: number }) {
  const rnd = seeded(3 + level);
  const amp = 2 + level * 3, rise = 20 + level * 14;
  let v = 140, d = "M40,140";
  for (let i = 1; i <= 24; i++) { v = 140 - (rise * i) / 24 + (rnd() - 0.5) * amp * 2; d += ` L${40 + i * 5},${v.toFixed(1)}`; }
  return (
    <svg className="badge" viewBox="0 0 200 200" aria-hidden="true" key={level}>
      <defs>
        <radialGradient id="bgG" cx=".35" cy=".3"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset="1" stopColor="#fff" stopOpacity=".06" /></radialGradient>
      </defs>
      <circle cx={100} cy={100} r={92} fill="url(#bgG)" stroke="#f67c20" strokeWidth={5} />
      <circle cx={100} cy={100} r={80} fill="none" stroke="#fff" strokeOpacity={0.35} strokeDasharray="3 5" />
      <path d={`${d} L160,150 L40,150Z`} fill="#8bb443" fillOpacity={0.45} />
      <path className="draw" pathLength={100} d={d} fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={160} cy={v} r={6} fill="#f67c20" />
      {RISKC.map((c, i) => <rect key={c} x={64 + i * 15} y={160} width={11} height={8} rx={2} fill={c} opacity={i < level ? 1 : 0.25} />)}
    </svg>
  );
}
