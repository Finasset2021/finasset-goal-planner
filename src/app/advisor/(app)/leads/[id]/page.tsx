import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { LEAD_STATUSES } from "@/db/schema";
import { requireAdvisor } from "@/lib/auth";
import { compute, summaryText } from "@/lib/engine/engine";
import { DEFAULT_CONFIG, EngineConfig, PlannerInputs, QBY } from "@/lib/engine/config";
import { inr } from "@/lib/engine/format";
import { addNote, deleteLead, updateLead } from "../../../actions";

export const dynamic = "force-dynamic";
const LABEL: Record<string, string> = { NEW: "New", CONTACTED: "Contacted", MEETING: "Meeting set", CONVERTED: "Converted", CLOSED: "Closed" };
const dt = (d: Date) => d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireAdvisor();
  const { id } = await params;
  const [row] = await db.select({ l: schema.leads, cfg: schema.engineConfigs }).from(schema.leads)
    .innerJoin(schema.engineConfigs, eq(schema.leads.engineId, schema.engineConfigs.id)).where(eq(schema.leads.id, id));
  if (!row) notFound();
  const { l, cfg } = row;
  const [notes, team] = await Promise.all([
    db.select({ n: schema.notes, by: schema.advisors.name }).from(schema.notes).innerJoin(schema.advisors, eq(schema.notes.advisorId, schema.advisors.id)).where(eq(schema.notes.leadId, id)).orderBy(desc(schema.notes.createdAt)),
    db.select({ id: schema.advisors.id, name: schema.advisors.name }).from(schema.advisors).where(eq(schema.advisors.active, true)).orderBy(asc(schema.advisors.name)),
  ]);
  // Recompute with the exact settings version stored with the lead, so the view matches what the client saw.
  const config = { ...DEFAULT_CONFIG, ...(cfg.config as Partial<EngineConfig>) } as EngineConfig;
  const inputs = l.inputs as PlannerInputs;
  const r = compute(inputs, config);
  const summary = summaryText(inputs, r, config, l.goalName);
  const wa = `https://wa.me/91${l.phone}?text=${encodeURIComponent(summary)}`;
  const ansLabel = (id: string) => (id === "exp" ? inputs.expSel.map((i) => QBY.exp.o[i]?.[0]).join(", ") : QBY[id].o.find((o) => o[1] === inputs.ans[id])?.[0]) || "Not answered";

  return (
    <main className="apage"><div className="wrap">
      <p className="split"><Link href="/advisor">← All clients</Link></p>
      <h1>{l.name}</h1>
      <p className="split"><span className={`pill ${l.status}`}>{LABEL[l.status]}</span> · {l.source === "meeting" ? "Saved in a meeting" : "From the public planner"} · {dt(l.createdAt)} · settings v{cfg.version}</p>

      <div className="cards2" style={{ marginTop: 16 }}>
        <section className="box">
          <h2>Contact</h2>
          <dl className="kv">
            <dt>Phone</dt><dd>{l.phone}</dd>
            <dt>Email</dt><dd>{l.email ?? "—"}</dd>
            <dt>City</dt><dd>{l.city ?? "—"}</dd>
            <dt>Consent</dt><dd style={{ fontWeight: 400, fontSize: 13 }}>{dt(l.consentAt)}: {l.consentText}</dd>
          </dl>
          <div className="btns">
            <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">Send summary on WhatsApp</a>
            <a className="btn alt" href={`/api/advisor/leads/${l.id}/pdf`}>Download PDF report</a>
          </div>
          <form action={updateLead.bind(null, l.id)} className="aform" style={{ marginTop: 16, display: "grid", gap: 10 }}>
            <div className="grid2">
              <div className="fld"><label htmlFor="status">Status</label><select id="status" name="status" defaultValue={l.status}>{LEAD_STATUSES.map((x) => <option key={x} value={x}>{LABEL[x]}</option>)}</select></div>
              <div className="fld"><label htmlFor="assignedToId">Owner</label><select id="assignedToId" name="assignedToId" defaultValue={l.assignedToId ?? ""}><option value="">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
            </div>
            <button className="btn alt" type="submit">Update</button>
          </form>
        </section>

        <section className="box">
          <h2>{r.investorType}: {r.profile}</h2>
          <dl className="kv">
            <dt>Goal</dt><dd>{l.goalName}{inputs.goal != null && inputs.goal !== 2 ? `, ${inr(inputs.target)} today` : ""} in {inputs.years} yrs</dd>
            <dt>Goal in future money</dt><dd>{inr(r.goalFuture)}</dd>
            <dt>Plan</dt><dd>{inr(inputs.lump)} now + {inr(inputs.sip)}/mo, +{inputs.step}% a year</dd>
            {inputs.exist > 0 && <><dt>Existing</dt><dd>{inr(inputs.exist)} at {inputs.eret}%</dd></>}
            <dt>Projected corpus</dt><dd>{inr(r.corpus)} ({Math.round(r.pctFunded)}% funded)</dd>
            <dt>SIP needed</dt><dd>{r.sipNeeded ? `${inr(r.sipNeeded)}/mo` : "On track"}</dd>
            <dt>Mix</dt><dd>{Object.entries(r.byClass).map(([k, v]) => `${k} ${v}%`).join(", ")}</dd>
          </dl>
          {r.flags.length > 0 && <div className="note"><b>Points to discuss</b><ul>{r.flags.map((f) => <li key={f}>{f}</li>)}</ul></div>}
        </section>

        <section className="box">
          <h2>Scheme-wise SIP</h2>
          <div className="scroll"><table><thead><tr><th>Scheme</th><th className="r">Weight</th><th className="r">SIP / mo</th><th className="r">Now</th></tr></thead>
            <tbody>{r.rows.map((x) => (
              <tr key={x.category}><td>{x.scheme}{x.alternate && <><br /><small>or {x.alternate}</small></>}<br /><small style={{ color: "var(--mute)" }}>{x.category}</small></td>
                <td className="r">{x.weight}%</td><td className="r">{inr(Math.round((inputs.sip * x.weight) / 100))}</td><td className="r">{inr(Math.round((inputs.lump * x.weight) / 100))}</td></tr>
            ))}</tbody></table></div>
        </section>

        <section className="box">
          <h2>Answers and engine trace</h2>
          <dl className="qa">{Object.keys(QBY).map((id) => <div key={id}><dt>{QBY[id].type === "loss" ? "If ₹1,00,000 fell to ₹80,000 in six months" : QBY[id].t}</dt><dd>{ansLabel(id)}</dd></div>)}</dl>
          <h3>How the engine decided</h3>
          <ol className="trace">{r.trace.map((t) => <li key={t}>{t}</li>)}</ol>
        </section>

        <section className="box">
          <h2>Notes</h2>
          {notes.length ? <ul className="notes">{notes.map(({ n, by }) => <li key={n.id}>{n.text}<small>{by}, {dt(n.createdAt)}</small></li>)}</ul> : <p className="split">No notes yet.</p>}
          <form action={addNote.bind(null, l.id)} className="aform" style={{ display: "grid", gap: 8 }}>
            <label htmlFor="text" className="split" style={{ margin: 0 }}>Add a note</label>
            <textarea id="text" name="text" required maxLength={2000} placeholder="Called, meeting fixed for Friday 11am…" />
            <button className="btn" type="submit">Save note</button>
          </form>
        </section>

        {s.role === "ADMIN" && (
          <section className="box">
            <h2>Delete client data</h2>
            <p className="split">Use this when the client asks Finasset to erase their data. It removes the profile and its notes permanently.</p>
            <form action={deleteLead.bind(null, l.id)} className="aform" style={{ display: "grid", gap: 8 }}>
              <label className="consent" style={{ display: "flex", gap: 8 }}><input type="checkbox" name="confirm" value="yes" required style={{ width: 20, minHeight: 20 }} /> I confirm the client asked for deletion</label>
              <button className="btn alt" type="submit" style={{ borderColor: "var(--red)", color: "var(--red)" }}>Delete permanently</button>
            </form>
          </section>
        )}
      </div>
    </div></main>
  );
}
