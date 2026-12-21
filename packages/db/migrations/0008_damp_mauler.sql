DROP INDEX "desk_task_open_idx";--> statement-breakpoint
ALTER TABLE "desk_task" ADD COLUMN "touched_at" timestamp with time zone;--> statement-breakpoint
-- La dernière libération n'était pas datée : le journal la donne.
UPDATE "desk_task" SET "touched_at" = "last"."ts" FROM (SELECT "subject", max("ts") AS "ts" FROM "event" WHERE "type" IN ('desk.claimed', 'desk.released') GROUP BY "subject") AS "last" WHERE "last"."subject" = "desk_task"."id" AND "desk_task"."completed_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "desk_task_role_node_idx" ON "desk_task" USING btree ("role",("payload"->>'node'));--> statement-breakpoint
CREATE INDEX "desk_task_open_idx" ON "desk_task" USING btree ("role","touched_at" NULLS FIRST,"id") WHERE "desk_task"."completed_at" is null;