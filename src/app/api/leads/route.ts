import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contactSchema, inputsSchema, saveLead } from "@/lib/leads";
import { CONSENT_TEXT } from "@/lib/consent";

// Simple per-IP limit. On serverless hosts each instance keeps its own count, which is enough to stop casual abuse.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now(), win = 10 * 60 * 1000;
  const list = (hits.get(ip) ?? []).filter((t) => now - t < win);
  list.push(now);
  hits.set(ip, list);
  return list.length > 5;
}

const bodySchema = z.object({
  contact: contactSchema,
  consent: z.literal(true, { error: "Please tick the consent box" }),
  inputs: inputsSchema,
  website: z.string().optional(), // honeypot: real people never fill this
});

export async function POST(req: NextRequest) {
  let json: unknown;
  try { json = await req.json(); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.at(-1)?.toString() ?? "form"] ??= i.message;
    return NextResponse.json({ error: "Please check the highlighted fields", fields }, { status: 422 });
  }
  if (parsed.data.website) return NextResponse.json({ ok: true }); // silently drop bots

  // Count only valid submissions, so a client fixing a typo is never locked out.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many submissions. Please try again in a few minutes." }, { status: 429 });

  try {
    const saved = await saveLead({ contact: parsed.data.contact, inputs: parsed.data.inputs, consentText: CONSENT_TEXT, source: "web" });
    return NextResponse.json({ ok: true, investorType: saved.investorType });
  } catch (e) {
    console.error("lead save failed", e);
    return NextResponse.json({ error: "We could not save your details. Please call 0674-2542670." }, { status: 500 });
  }
}
