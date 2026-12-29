CREATE TABLE "observation" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"finding_id" text NOT NULL,
	"kind" text NOT NULL,
	"article_id" text,
	"version_start" date,
	"checked_on" date,
	"checked_from" text NOT NULL,
	"in_force" boolean,
	"text_sha256" text,
	"passage" text,
	"explanation" text,
	"request_key" text,
	"state" text DEFAULT 'recue' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "observation" ADD CONSTRAINT "observation_finding_id_finding_id_fk" FOREIGN KEY ("finding_id") REFERENCES "public"."finding"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "observation_finding_idx" ON "observation" USING btree ("finding_id","id");--> statement-breakpoint
CREATE INDEX "observation_created_idx" ON "observation" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "observation_request_key_uq" ON "observation" USING btree ("request_key");