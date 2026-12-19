CREATE TYPE "public"."recurring_kind" AS ENUM('subscription', 'bill', 'dismissed');--> statement-breakpoint
CREATE TABLE "recurring_choices" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"kind" "recurring_kind",
	"name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "recurring_choices" ADD CONSTRAINT "recurring_choices_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;