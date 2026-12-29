CREATE TABLE "observation_review" (
	"observation_id" bigint PRIMARY KEY NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"closed" text,
	"last_failure" text,
	"outcome" text,
	"reason" text,
	"objection" jsonb,
	"passages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"families" text[] DEFAULT '{}'::text[] NOT NULL,
	"runs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "observation" ADD COLUMN "ai_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "observation" ADD COLUMN "review_slot" text;--> statement-breakpoint
ALTER TABLE "observation" ADD COLUMN "claim_sha256" text;--> statement-breakpoint
ALTER TABLE "observation" ADD COLUMN "proof_sha256" text;--> statement-breakpoint
ALTER TABLE "observation_review" ADD CONSTRAINT "observation_review_observation_id_observation_id_fk" FOREIGN KEY ("observation_id") REFERENCES "public"."observation"("id") ON DELETE no action ON UPDATE no action;