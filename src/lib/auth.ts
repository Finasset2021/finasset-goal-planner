import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

export const SESSION_COOKIE = "fgp_session";
const MAX_AGE = 60 * 60 * 12; // 12 hours

export interface Session { sub: string; role: "ADMIN" | "ADVISOR"; name: string }

export function secretKey() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set to a long random string");
  return new TextEncoder().encode(s);
}

export async function createSession(s: Session) {
  const token = await new SignJWT({ role: s.role, name: s.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(s.sub)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secretKey());
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: MAX_AGE });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    return { sub: String(payload.sub), role: payload.role as Session["role"], name: String(payload.name) };
  } catch {
    return null;
  }
}

/** Use in advisor pages and actions. Also re-checks the account is still active. */
export async function requireAdvisor(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/advisor/login");
  const [a] = await db.select({ active: schema.advisors.active }).from(schema.advisors).where(eq(schema.advisors.id, s.sub));
  if (!a?.active) redirect("/advisor/login");
  return s;
}

export async function requireAdmin(): Promise<Session> {
  const s = await requireAdvisor();
  if (s.role !== "ADMIN") redirect("/advisor");
  return s;
}
