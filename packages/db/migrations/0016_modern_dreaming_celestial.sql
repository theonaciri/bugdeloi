ALTER TABLE "kernel_proposal" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kernel_proposal" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kernel_proposal" ADD COLUMN "telemetry" jsonb;