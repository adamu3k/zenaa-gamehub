CREATE TABLE "leaderboard_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"rating" integer DEFAULT 0 NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"excluded" boolean DEFAULT false NOT NULL,
	"note" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "score_keeper" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "entered_by" uuid;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "leaderboard_adjustments" ADD CONSTRAINT "leaderboard_adjustments_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leaderboard_adjustments" ADD CONSTRAINT "leaderboard_adjustments_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leaderboard_adjustments" ADD CONSTRAINT "leaderboard_adjustments_updated_by_staff_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "leaderboard_adjustments_once" ON "leaderboard_adjustments" USING btree ("game_id","customer_id");--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_entered_by_customers_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_verified_by_staff_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."staff"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
UPDATE "matches" SET "verified_at" = "updated_at" WHERE "status" = 'completed';