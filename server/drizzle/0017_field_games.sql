ALTER TYPE "public"."tournament_format" ADD VALUE 'heats';--> statement-breakpoint
ALTER TYPE "public"."tournament_format" ADD VALUE 'points';--> statement-breakpoint
CREATE TABLE "match_players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"match_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"slot" integer DEFAULT 0 NOT NULL,
	"place" integer,
	"score" integer
);
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "mode" text DEFAULT 'duel' NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "players_per_match" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "category" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "place_points" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "field" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "players_per_match" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "advance_per_match" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "point_rounds" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "place_points" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tournaments" ADD COLUMN "banner_url" text;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "match_players_unique" ON "match_players" USING btree ("match_id","customer_id");--> statement-breakpoint
CREATE INDEX "match_players_customer_idx" ON "match_players" USING btree ("customer_id");--> statement-breakpoint
UPDATE "games" SET "category" = CASE "scoring" WHEN 'goals' THEN 'football' WHEN 'points' THEN 'basketball' WHEN 'rounds' THEN 'fighting' ELSE 'other' END;
