"use client";
import { useActionState } from "react";
import type { EngineConfig } from "@/lib/engine/config";
import { PROFILES } from "@/lib/engine/config";
import { refreshMarketNow, saveSettings } from "../../actions";

function toDateInput(s: string) {
  const d = new Date(s);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export function SettingsForm({ config }: { config: EngineConfig }) {
  const [state, action, pending] = useActionState(saveSettings, {});
  return (
    <form action={action} className="aform" style={{ display: "grid", gap: 18 }}>
      <section className="box">
        <h2>Return assumptions (% a year)</h2>
        <div className="grid2">
          {Object.entries(config.ret).map(([k, v]) => (
            <div className="fld" key={k}><label htmlFor={`ret_${k}`}>{k}</label><input id={`ret_${k}`} name={`ret_${k}`} type="number" step="0.1" min="0" max="25" defaultValue={v} /></div>
          ))}
          <div className="fld"><label htmlFor="infl">Inflation</label><input id="infl" name="infl" type="number" step="0.1" min="0" max="15" defaultValue={config.infl} /></div>
          <div className="fld"><label htmlFor="estimateRate">Chapter 1 estimate rate</label><input id="estimateRate" name="estimateRate" type="number" step="0.1" min="0" max="20" defaultValue={config.estimateRate} /></div>
        </div>
      </section>

      <section className="box">
        <h2>Scheme shortlist (regular plans)</h2>
        <p className="split">Shown only to advisors and in PDF reports, never on the public planner.</p>
        <div className="scroll"><table><thead><tr><th>Category</th><th>Asset class</th><th>Scheme</th><th>Alternate (optional)</th></tr></thead>
          <tbody>{Object.entries(config.cats).map(([c, v]) => (
            <tr key={c}><td>{c}</td><td>{v[0]}</td>
              <td><input name={`scheme_${c}`} defaultValue={v[1]} aria-label={`Scheme for ${c}`} required /></td>
              <td><input name={`alt_${c}`} defaultValue={v[2] ?? ""} aria-label={`Alternate for ${c}`} /></td></tr>
          ))}</tbody></table></div>
      </section>

      <section className="box">
        <h2>Model portfolios</h2>
        <p className="split">Six models in order: {PROFILES.join(", ")}. Each must add up to 100% and use the category names above exactly.</p>
        <textarea name="models" rows={16} defaultValue={JSON.stringify(config.models, null, 1)} style={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }} aria-label="Model portfolios as JSON" />
      </section>

      <section className="box">
        <h2>Manual ticker fallback</h2>
        <p className="split">Used only when automatic updates have failed for four days. One index per line: name, level, % change. Leave empty to hide the strip in that case.</p>
        <div className="fld"><label htmlFor="tickerAsOf">Levels as of</label><input id="tickerAsOf" name="tickerAsOf" type="date" defaultValue={toDateInput(config.ticker.asOf)} /></div>
        <textarea name="ticker" rows={8} defaultValue={config.ticker.items.map((t) => `${t.name}, ${t.level}, ${t.change}`).join("\n")} aria-label="Ticker lines" />
      </section>

      <section className="box">
        <div className="fld"><label htmlFor="note">What changed (for the history)</label><input id="note" name="note" maxLength={200} placeholder="Swapped mid cap scheme after research review" /></div>
        {state?.error && <p className="msg-err" role="alert">{state.error}</p>}
        {state?.ok && <p className="msg-ok" role="status">{state.ok}</p>}
        <button className="btn" type="submit" disabled={pending}>{pending ? "Saving…" : "Save as new version"}</button>
      </section>
    </form>
  );
}

export function MarketRefresh() {
  const [state, action, pending] = useActionState(refreshMarketNow, {});
  return (
    <form action={action}>
      <button className="btn alt" type="submit" disabled={pending}>{pending ? "Fetching…" : "Refresh now"}</button>
      {state?.ok && <p className="msg-ok" role="status">{state.ok}</p>}
      {state?.error && <p className="msg-err" role="alert">{state.error}</p>}
    </form>
  );
}
