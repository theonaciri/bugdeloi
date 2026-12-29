CREATE TABLE "observation" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"finding_id" text NOT NULL,
	"kind" text NOT NULL,
	"article_id" text NOT NULL,
	"version_start" date,
	"applicable" boolean NOT NULL,
	"passage" text NOT NULL,
	"explanation" text,
	"fingerprint" text,
	"state" text DEFAULT 'recue' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "observation" ADD CONSTRAINT "observation_finding_id_finding_id_fk" FOREIGN KEY ("finding_id") REFERENCES "public"."finding"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "observation_finding_idx" ON "observation" USING btree ("finding_id","id");--> statement-breakpoint
CREATE INDEX "observation_created_idx" ON "observation" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "observation_fingerprint_uq" ON "observation" USING btree ("fingerprint");