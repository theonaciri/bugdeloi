CREATE TABLE "work_receipt" (
	"id" text PRIMARY KEY NOT NULL,
	"lease_digest" text NOT NULL,
	"fingerprint" text NOT NULL,
	"verdict" jsonb NOT NULL,
	"continuation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
