CREATE TABLE "market_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"as_of" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"items" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "market_snapshots_fetched_idx" ON "market_snapshots" USING btree ("fetched_at");