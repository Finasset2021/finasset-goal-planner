"use server";
import bcrypt from "bcryptjs";
import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, schema } from "@/db";
import { LEAD_STATUSES } from "@/db/schema";
import { clearSession, createSession, requireAdmin, requireAdvisor } from "@/lib/auth";
import { contactSchema, inputsSchema, saveLead } from "@/lib/leads";
import { MEETING_CONSENT_TEXT } from "@/lib/consent";
import { getLiveConfig } from "@/lib/live-config";
import { refreshMarket } from "@/lib/market-store";
import type { EngineConfig, AssetClass } from "@/lib/engine/config";
import type { PlannerInputs } from "@/lib/engine/config";

/* ---------- sign in / out ---------- */
const attempts = new Map<string, { n: number; until: number }>();

export async function login(_: unknown, form: FormData): Promise<{ error?: string; email?: string }> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const a = attempts.get(email);
  if (a && a.until > Date.now()) return { error: "Too many attempts. Try again in 15 minutes.", email };
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32) {
    console.error(`SESSION_SECRET is ${secret ? `only ${secret.length} characters` : "missing"}; it needs at least 32.`);
    return { error: `Setup problem: the SESSION_SECRET setting is ${secret ? "shorter than 32 characters" : "missing"}. Fix it in Vercel and redeploy.`, email };
  }
  let adv: typeof schema.advisors.$inferSelect | undefined;
  try {
    [adv] = await db.select().from(schema.advisors).where(eq(schema.advisors.email, email));
  } catch (e) {
    console.error("Sign-in could not reach the database", e);
    return { error: "Setup problem: the app can't reach the database. Check the DATABASE_URL setting in Vercel.", email };
  }
  const ok = adv && adv.active && (await bcrypt.compare(password, adv.passwordHash));
  if (!adv || !ok) {
    const n = (a?.n ?? 0) + 1;
    attempts.set(email, { n, until: n >= 5 ? Date.now() + 15 * 60 * 1000 : 0 });
    await new Promise((r) => setTimeout(r, 400));
    return { error: "Email or password is wrong.", email };
  }
  attempts.delete(email);
  await createSession({ sub: adv.id, role: adv.role, name: adv.name });
  redirect("/advisor");
}

export async function logout() {
  await clearSession();
  redirect("/advisor/login");
}

/* ---------- leads ---------- */
export async function saveMeetingProfile(args: { contact: unknown; inputs: PlannerInputs }): Promise<{ ok: true; id: string } | { ok: false; error: string; fields?: Record<string, string> }> {
  const s = await requireAdvisor();
  const c = contactSchema.safeParse(args.contact);
  const i = inputsSchema.safeParse(args.inputs);
  if (!c.success) {
    const fields: Record<string, string> = {};
    for (const x of c.error.issues) fields[String(x.path.at(-1))] ??= x.message;
    return { ok: false, error: "Check the highlighted fields", fields };
  }
  if (!i.success) return { ok: false, error: "Choose a goal before saving" };
  const saved = await saveLead({ contact: c.data, inputs: i.data as PlannerInputs, consentText: MEETING_CONSENT_TEXT, source: "meeting", assignedToId: s.sub });
  revalidatePath("/advisor");
  return { ok: true, id: saved.id };
}

export async function updateLead(id: string, form: FormData) {
  await requireAdvisor();
  const status = z.enum(LEAD_STATUSES).parse(form.get("status"));
  const assigned = String(form.get("assignedToId") ?? "");
  await db.update(schema.leads).set({ status, assignedToId: assigned || null, updatedAt: new Date() }).where(eq(schema.leads.id, id));
  revalidatePath(`/advisor/leads/${id}`);
  revalidatePath("/advisor");
}

export async function addNote(id: string, form: FormData) {
  const s = await requireAdvisor();
  const text = String(form.get("text") ?? "").trim().slice(0, 2000);
  if (!text) return;
  await db.insert(schema.notes).values({ leadId: id, advisorId: s.sub, text });
  await db.update(schema.leads).set({ updatedAt: new Date() }).where(eq(schema.leads.id, id));
  revalidatePath(`/advisor/leads/${id}`);
}

/** For data-deletion requests. Admin only, and the box must be ticked. */
export async function deleteLead(id: string, form: FormData) {
  await requireAdmin();
  if (form.get("confirm") !== "yes") return;
  await db.delete(schema.leads).where(eq(schema.leads.id, id));
  revalidatePath("/advisor");
  redirect("/advisor");
}

/* ---------- engine settings ---------- */
export async function saveSettings(_: unknown, form: FormData): Promise<{ error?: string; ok?: string }> {
  const s = await requireAdmin();
  const live = await getLiveConfig();
  const c: EngineConfig = structuredClone(live.config);
  const num = (k: string, lo: number, hi: number) => {
    const v = Number(form.get(k));
    if (!isFinite(v) || v < lo || v > hi) throw new Error(`${k} must be between ${lo} and ${hi}`);
    return v;
  };
  try {
    for (const k of Object.keys(c.ret) as AssetClass[]) c.ret[k] = num(`ret_${k}`, 0, 25);
    c.infl = num("infl", 0, 15);
    c.estimateRate = num("estimateRate", 0, 20);
    for (const cat of Object.keys(c.cats)) {
      const name = String(form.get(`scheme_${cat}`) ?? "").trim();
      const alt = String(form.get(`alt_${cat}`) ?? "").trim();
      if (!name) throw new Error(`Enter a scheme for ${cat}`);
      c.cats[cat] = [c.cats[cat][0], name.slice(0, 120), alt.slice(0, 120) || undefined];
    }
    const models = JSON.parse(String(form.get("models") ?? "[]"));
    if (!Array.isArray(models) || models.length !== 6) throw new Error("Models must list exactly 6 portfolios (Parking to Aggressive)");
    models.forEach((m: Record<string, number>, i: number) => {
      const sum = Object.values(m).reduce((a, b) => a + Number(b), 0);
      if (Math.round(sum) !== 100) throw new Error(`Model ${i} adds up to ${sum}%, not 100%`);
      for (const cat of Object.keys(m)) if (!c.cats[cat]) throw new Error(`Model ${i} uses unknown category "${cat}"`);
    });
    c.models = models;
    const tickerLines = String(form.get("ticker") ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    c.ticker = {
      asOf: String(form.get("tickerAsOf") ?? "").trim().slice(0, 40),
      items: tickerLines.map((l) => {
        const [name, level, change] = l.split(",").map((x) => x.trim());
        if (!name || !isFinite(Number(level)) || !isFinite(Number(change))) throw new Error(`Ticker line "${l}" should look like: NIFTY 50, 25893.25, -0.98`);
        return { name: name.slice(0, 30), level: Number(level), change: Number(change) };
      }),
    };
    if (c.ticker.items.length && !c.ticker.asOf) throw new Error("Give the date the index levels are from");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Check the values" };
  }
  const note = String(form.get("note") ?? "").trim().slice(0, 200) || null;
  const [last] = await db.select({ v: schema.engineConfigs.version }).from(schema.engineConfigs).orderBy(desc(schema.engineConfigs.version)).limit(1);
  const version = (last?.v ?? 0) + 1;
  await db.insert(schema.engineConfigs).values({ version, config: c, note, createdById: s.sub });
  revalidatePath("/", "layout");
  return { ok: `Saved as version ${version}. New plans use it straight away.` };
}

export async function refreshMarketNow(): Promise<{ ok?: string; error?: string }> {
  await requireAdmin();
  const r = await refreshMarket();
  revalidatePath("/");
  revalidatePath("/advisor/settings");
  return r.ok ? { ok: r.message } : { error: r.message };
}

/* ---------- team ---------- */
export async function addAdvisor(_: unknown, form: FormData): Promise<{ error?: string; ok?: string }> {
  await requireAdmin();
  const p = z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(10, "Password needs at least 10 characters"),
    role: z.enum(["ADMIN", "ADVISOR"]),
  }).safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const [exists] = await db.select({ id: schema.advisors.id }).from(schema.advisors).where(eq(schema.advisors.email, p.data.email));
  if (exists) return { error: "That email already has an account" };
  await db.insert(schema.advisors).values({ name: p.data.name, email: p.data.email, role: p.data.role, passwordHash: await bcrypt.hash(p.data.password, 12) });
  revalidatePath("/advisor/team");
  return { ok: `Account created for ${p.data.email}` };
}

export async function setAdvisorActive(id: string, active: boolean) {
  const s = await requireAdmin();
  if (id === s.sub) return;
  await db.update(schema.advisors).set({ active }).where(eq(schema.advisors.id, id));
  revalidatePath("/advisor/team");
}

export async function changePassword(_: unknown, form: FormData): Promise<{ error?: string; ok?: string }> {
  const s = await requireAdvisor();
  const current = String(form.get("current") ?? ""), next = String(form.get("next") ?? "");
  if (next.length < 10) return { error: "New password needs at least 10 characters" };
  const [a] = await db.select().from(schema.advisors).where(and(eq(schema.advisors.id, s.sub)));
  if (!a || !(await bcrypt.compare(current, a.passwordHash))) return { error: "Current password is wrong" };
  await db.update(schema.advisors).set({ passwordHash: await bcrypt.hash(next, 12) }).where(eq(schema.advisors.id, s.sub));
  return { ok: "Password changed" };
}
