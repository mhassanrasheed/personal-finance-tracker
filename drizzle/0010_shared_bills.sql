CREATE TABLE "shared_bill_links" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"expense_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "splitwise_bills" (
	"expense_id" bigint PRIMARY KEY NOT NULL,
	"entry_date" date NOT NULL,
	"cost_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"paid_minor" bigint NOT NULL,
	"owed_minor" bigint NOT NULL,
	"category" text,
	"description" text NOT NULL,
	"splitwise_updated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "splitwise_bills_amounts" CHECK ("splitwise_bills"."paid_minor" >= 0 and "splitwise_bills"."owed_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "shared_bill_links" ADD CONSTRAINT "shared_bill_links_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shared_bill_links_expense_uq" ON "shared_bill_links" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "splitwise_bills_date_idx" ON "splitwise_bills" USING btree ("entry_date");