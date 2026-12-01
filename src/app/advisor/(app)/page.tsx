import Link from "next/link";
import { and, count, desc, eq, ilike, or, SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { LEAD_STATUSES } from "@/db/schema";
import { requireAdvisor } from "@/lib/auth";

export const dynamic = "force-dynamic";
const LABEL: Record<string, string> = { NEW: "New", CONTACTED: "Contacted", MEETING: "Meeting set", CONVERTED: "Converted", CLOSED: "Closed" };

export default async function Leads({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireAdvisor();
  const { status, q } = await searchParams;
  const st = LEAD_STATUSES.find((x) => x === status);
  const where: SQL[] = [];
  if (st) where.push(eq(schema.leads.status, st));
  if (q?.trim()) { const t = `%${q.trim()}%`; where.push(or(ilike(schema.leads.name, t), ilike(schema.leads.phone, t), ilike(schema.leads.city, t))!); }

  const [rows, counts] = await Promise.all([
    db.select({ l: schema.leads, adv: schema.advisors.name }).from(schema.leads)
      .leftJoin(schema.advisors, eq(schema.leads.assignedToId, schema.advisors.id))
      .where(where.length ? and(...where) : undefined).orderBy(desc(schema.leads.createdAt)).limit(200),
    db.select({ status: schema.leads.status, n: count() }).from(schema.leads).groupBy(schema.leads.status),
  ]);
  const cnt = Object.fromEntries(counts.map((c) => [c.status, c.n]));
  const total = counts.reduce((a, c) => a + c.n, 0);
  const href = (s?: string) => `/advisor${s || q ? "?" : ""}${s ? `status=${s}` : ""}${s && q ? "&" : ""}${q ? `q=${encodeURIComponent(q)}` : ""}`;

  return (
    <main className="apage"><div className="wrap">
      <h1>Clients</h1>
      <p className="split">Everyone who sent a plan from the public planner, plus profiles saved in meetings.</p>
      <nav className="tabs" aria-label="Filter by status">
        <Link href={href()} aria-current={!st ? "page" : undefined}>All <span>{total}</span></Link>
        {LEAD_STATUSES.map((s) => <Link key={s} href={href(s)} aria-current={st === s ? "page" : undefined}>{LABEL[s]} <span>{cnt[s] ?? 0}</span></Link>)}
      </nav>
      <form className="search aform" action="/advisor">
        {st && <input type="hidden" name="status" value={st} />}
        <input name="q" defaultValue={q} placeholder="Search name, phone or city" aria-label="Search clients" />
        <button className="btn" type="submit">Search</button>
      </form>
      {rows.length === 0 ? (
        <div className="empty">{total ? "No clients match this filter." : "No clients yet. Plans sent from the public planner will appear here."}</div>
      ) : (
        <div className="scroll"><table className="stack">
          <thead><tr><th>Received</th><th>Name</th><th>Phone</th><th>Goal</th><th>Investor type</th><th>Status</th><th>Owner</th></tr></thead>
          <tbody>{rows.map(({ l, adv }) => (
            <tr key={l.id}>
              <td style={{ whiteSpace: "nowrap" }}>{l.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}</td>
              <td><Link href={`/advisor/leads/${l.id}`}><b>{l.name}</b></Link>{l.city ? <><br /><small>{l.city}</small></> : null}</td>
              <td style={{ whiteSpace: "nowrap" }}>{l.phone}</td>
              <td>{l.goalName}</td>
              <td>{l.investorType}<br /><small style={{ color: "var(--mute)" }}>{l.profile}</small></td>
              <td><span className={`pill ${l.status}`}>{LABEL[l.status]}</span>{l.source === "meeting" && <><br /><small>Meeting</small></>}</td>
              <td>{adv ?? <small style={{ color: "var(--mute)" }}>Unassigned</small>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div></main>
  );
}
