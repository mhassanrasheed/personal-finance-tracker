CREATE TABLE "card_statements" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"statement_date" date NOT NULL,
	"owed_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "card_statements_owed" CHECK ("card_statements"."owed_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "card_statements" ADD CONSTRAINT "card_statements_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;