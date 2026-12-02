import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { randomUUID } from "node:crypto";

const id = () => text("id").primaryKey().$defaultFn(() => randomUUID());
const now = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum("role", ["ADMIN", "ADVISOR"]);
export const LEAD_STATUSES = ["NEW", "CONTACTED", "MEETING", "CONVERTED", "CLOSED"] as const;
export const leadStatusEnum = pgEnum("lead_status", LEAD_STATUSES);

/** Finasset staff who can log in to the advisor dashboard. */
export const advisors = pgTable("advisors", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("ADVISOR"),
  active: boolean("active").notNull().default(true),
  createdAt: now("created_at"),
});

/**
 * Every save of the engine settings creates a new numbered version; the highest is live.
 * Old versions are never edited, so each client profile traces to the exact settings used.
 */
export const engineConfigs = pgTable("engine_configs", {
  id: id(),
  version: integer("version").notNull().unique(),
  config: jsonb("config").notNull(),
  note: text("note"),
  createdAt: now("created_at"),
  createdById: text("created_by_id").references(() => advisors.id),
});

/** A client who completed the planner and shared contact details, or a profile an advisor saved in a meeting. */
export const leads = pgTable("leads", {
  id: id(),
  createdAt: now("created_at"),
  updatedAt: now("updated_at"),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  city: text("city"),
  source: text("source").notNull().default("web"),
  status: leadStatusEnum("status").notNull().default("NEW"),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
  consentText: text("consent_text").notNull(),
  /** Planner inputs exactly as stored after sanitising. */
  inputs: jsonb("inputs").notNull(),
  /** Engine output at submission time: profile, allocation, projection, flags, trace. */
  result: jsonb("result").notNull(),
  profile: text("profile").notNull(),
  investorType: text("investor_type").notNull(),
  goalName: text("goal_name").notNull(),
  engineId: text("engine_id").notNull().references(() => engineConfigs.id),
  assignedToId: text("assigned_to_id").references(() => advisors.id),
}, (t) => [index("leads_status_created_idx").on(t.status, t.createdAt)]);

export const notes = pgTable("notes", {
  id: id(),
  createdAt: now("created_at"),
  text: text("text").notNull(),
  leadId: text("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  advisorId: text("advisor_id").notNull().references(() => advisors.id),
});

/** Index levels fetched automatically for the public ticker. Only the newest row is used. */
export const marketSnapshots = pgTable("market_snapshots", {
  id: id(),
  fetchedAt: now("fetched_at"),
  asOf: timestamp("as_of", { withTimezone: true }).notNull(),
  source: text("source").notNull(),
  items: jsonb("items").notNull(),
}, (t) => [index("market_snapshots_fetched_idx").on(t.fetchedAt)]);

export type Lead = typeof leads.$inferSelect;
export type Advisor = typeof advisors.$inferSelect;
