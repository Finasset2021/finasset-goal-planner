import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getLiveConfig } from "@/lib/live-config";
import { SettingsForm } from "./form";

export const dynamic = "force-dynamic";

export default async function Settings() {
  await requireAdmin();
  const live = await getLiveConfig();
  const history = await db.select({ v: schema.engineConfigs, by: schema.advisors.name }).from(schema.engineConfigs)
    .leftJoin(schema.advisors, eq(schema.engineConfigs.createdById, schema.advisors.id))
    .orderBy(desc(schema.engineConfigs.version)).limit(20);
  return (
    <main className="apage"><div className="wrap">
      <h1>Engine settings</h1>
      <p className="split">Live version: v{live.version}. Saving creates a new version; earlier client profiles keep the version they were made with.</p>
      <SettingsForm config={live.config} />
      <section className="box" style={{ marginTop: 20 }}>
        <h2>Version history</h2>
        <div className="scroll"><table><thead><tr><th>Version</th><th>Saved</th><th>By</th><th>Note</th></tr></thead>
          <tbody>{history.map(({ v, by }) => (
            <tr key={v.id}><td>v{v.version}</td><td style={{ whiteSpace: "nowrap" }}>{v.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</td><td>{by ?? "—"}</td><td>{v.note ?? ""}</td></tr>
          ))}</tbody></table></div>
      </section>
    </div></main>
  );
}
