CREATE TABLE "kernel_proposal" (
	"digest" text PRIMARY KEY NOT NULL,
	"article" text NOT NULL,
	"hash" text NOT NULL,
	"abstention" text NOT NULL,
	"family" text NOT NULL,
	"model" text NOT NULL,
	"session" text NOT NULL,
	"author" text NOT NULL,
	"expires" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"form" jsonb,
	"outcome" text,
	"reason" text
);
--> statement-breakpoint
CREATE INDEX "kernel_proposal_article" ON "kernel_proposal" USING btree ("article");--> statement-breakpoint
CREATE INDEX "kernel_proposal_session" ON "kernel_proposal" USING btree ("session");