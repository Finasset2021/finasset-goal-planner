import "server-only";
import { z } from "zod";
import { db, schema } from "@/db";
import { compute, sanitize } from "./engine/engine";
import { PRESETS, PlannerInputs } from "./engine/config";
import { getLiveConfig } from "./live-config";

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(80),
  phone: z
    .string()
    .trim()
    .transform((s) => s.replace(/[\s-]/g, "").replace(/^(\+91|0091|91(?=\d{10}$)|0)/, ""))
    .refine((s) => /^[6-9]\d{9}$/.test(s), "Enter a 10-digit Indian mobile number"),
  email: z.string().trim().email("Check the email address").max(120).optional().or(z.literal("").transform(() => undefined)),
  city: z.string().trim().max(60).optional().or(z.literal("").transform(() => undefined)),
});

export const inputsSchema = z.object({
  goal: z.number().int().min(0).max(PRESETS.length - 1),
  target: z.number(), years: z.number(), lump: z.number(), sip: z.number(), step: z.number(),
  exist: z.number(), eret: z.number(), rexp: z.number(), ryrs: z.number(), rret: z.number(),
  expSel: z.array(z.number().int()).max(10),
  ans: z.record(z.string(), z.number()),
});

/** Recomputes the plan on the server with the live settings, then stores it. Never trusts client-side results. */
export async function saveLead(args: {
  contact: z.infer<typeof contactSchema>;
  inputs: PlannerInputs;
  consentText: string;
  source: "web" | "meeting";
  assignedToId?: string;
}) {
  const live = await getLiveConfig();
  const inputs = sanitize(args.inputs);
  const r = compute(inputs, live.config);
  const goalName = inputs.goal == null ? "Goal not chosen" : PRESETS[inputs.goal].name;
  const stored = {
    profile: r.profile, investorType: r.investorType, level: r.level, rows: r.rows, byClass: r.byClass,
    mixReturn: r.mixReturn, goalFuture: r.goalFuture, corpus: r.corpus, invested: r.invested, growth: r.growth,
    pctFunded: r.pctFunded, sipNeeded: r.sipNeeded, sipNeededIfDelayed: r.sipNeededIfDelayed, delayYears: r.delayYears,
    goalHitYear: r.goalHitYear, flags: r.flags, trace: r.trace, capacity: r.capacity, tolerance: r.tolerance,
  };
  const [lead] = await db
    .insert(schema.leads)
    .values({
      name: args.contact.name, phone: args.contact.phone, email: args.contact.email ?? null, city: args.contact.city ?? null,
      source: args.source, consentAt: new Date(), consentText: args.consentText,
      inputs, result: stored, profile: r.profile, investorType: r.investorType, goalName,
      engineId: live.id, assignedToId: args.assignedToId ?? null,
    })
    .returning({ id: schema.leads.id });
  return { id: lead.id, investorType: r.investorType };
}
