CREATE TABLE "observation_review" (
	"observation_id" bigint PRIMARY KEY NOT NULL,
	"attempts" integer NOT NULL,
	"last_attempt_at" timestamp with time zone NOT NULL,
	"last_failure" text,
	"outcome" text,
	"reasons" text[] DEFAULT '{}'::text[] NOT NULL,
	"passages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"families" text[] DEFAULT '{}'::text[] NOT NULL,
	"reviewed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "observation" ADD COLUMN "ai_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "observation_review" ADD CONSTRAINT "observation_review_observation_id_observation_id_fk" FOREIGN KEY ("observation_id") REFERENCES "public"."observation"("id") ON DELETE no action ON UPDATE no action;