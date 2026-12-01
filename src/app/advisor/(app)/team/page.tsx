import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireAdvisor } from "@/lib/auth";
import { setAdvisorActive } from "../../actions";
import { AddAdvisorForm, PasswordForm } from "./forms";

export const dynamic = "force-dynamic";

export default async function Team() {
  const s = await requireAdvisor();
  const admin = s.role === "ADMIN";
  const team = admin ? await db.select().from(schema.advisors).orderBy(asc(schema.advisors.name)) : [];
  return (
    <main className="apage"><div className="wrap">
      <h1>{admin ? "Team" : "My account"}</h1>
      <div className="cards2" style={{ marginTop: 16 }}>
        {admin && (
          <section className="box">
            <h2>Advisor accounts</h2>
            <div className="scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>
              <tbody>{team.map((a) => (
                <tr key={a.id}><td>{a.name}</td><td>{a.email}</td><td>{a.role === "ADMIN" ? "Admin" : "Advisor"}{!a.active && " · disabled"}</td>
                  <td>{a.id !== s.sub && (
                    <form action={setAdvisorActive.bind(null, a.id, !a.active)}><button className="btn alt" type="submit" style={{ minHeight: 36, padding: "4px 12px", fontSize: 14 }}>{a.active ? "Disable" : "Enable"}</button></form>
                  )}</td></tr>
              ))}</tbody></table></div>
          </section>
        )}
        {admin && <AddAdvisorForm />}
        <PasswordForm />
      </div>
    </div></main>
  );
}
