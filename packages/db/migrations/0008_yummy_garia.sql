DROP INDEX "desk_task_open_idx";--> statement-breakpoint
ALTER TABLE "desk_task" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "desk_task_role_node_idx" ON "desk_task" USING btree ("role",("payload"->>'node'));--> statement-breakpoint
CREATE INDEX "desk_task_open_idx" ON "desk_task" USING btree ("role","released_at" NULLS FIRST,"id") WHERE "desk_task"."completed_at" is null;