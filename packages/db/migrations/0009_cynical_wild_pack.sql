CREATE TABLE "directive" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"body" text NOT NULL,
	"role" text NOT NULL,
	"pattern" text,
	"status" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_error" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text NOT NULL,
	"task_id" text NOT NULL,
	"role" text NOT NULL,
	"session" text,
	"model" text,
	"code" text NOT NULL,
	"message" text NOT NULL,
	"directives" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_submission" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"role" text NOT NULL,
	"node" text NOT NULL,
	"text_sha256" text NOT NULL,
	"session" text NOT NULL,
	"handle" text NOT NULL,
	"family" text NOT NULL,
	"model" text NOT NULL,
	"status" text NOT NULL,
	"form" jsonb NOT NULL,
	"path" text NOT NULL,
	"content" text NOT NULL,
	"divergences" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"directives" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"refusals" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"pr_number" integer,
	"train" text,
	"lease_digest" text,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "desk_task" ADD COLUMN "priority" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "desk_task" ADD COLUMN "lease_context" jsonb;--> statement-breakpoint
CREATE INDEX "work_error_code_idx" ON "work_error" USING btree ("code","ts");--> statement-breakpoint
CREATE INDEX "work_error_task_idx" ON "work_error" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "work_submission_task_idx" ON "work_submission" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "work_submission_session_idx" ON "work_submission" USING btree ("session");--> statement-breakpoint
CREATE INDEX "work_submission_status_idx" ON "work_submission" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "work_submission_lease_idx" ON "work_submission" USING btree ("lease_digest");--> statement-breakpoint
CREATE INDEX "work_submission_train_idx" ON "work_submission" USING btree ("train");--> statement-breakpoint
CREATE INDEX "desk_task_session_idx" ON "desk_task" USING btree (("lease_context"->>'session')) WHERE "desk_task"."lease_digest" is not null;--> statement-breakpoint
CREATE INDEX "desk_task_priority_idx" ON "desk_task" USING btree ("role","priority" DESC NULLS LAST,"touched_at","id") WHERE "desk_task"."completed_at" is null and "desk_task"."priority" > 0;