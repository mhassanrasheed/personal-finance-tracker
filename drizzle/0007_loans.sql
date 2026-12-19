CREATE TYPE "public"."loan_type" AS ENUM('lent', 'paid_back', 'borrowed', 'repaying');--> statement-breakpoint
CREATE TABLE "loan_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid NOT NULL,
	"type" "loan_type" NOT NULL,
	"entry_date" date NOT NULL,
	"amount_minor" bigint NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loan_entries_amount_positive" CHECK ("loan_entries"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "loan_people" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loan_person_names" (
	"name_key" text PRIMARY KEY NOT NULL,
	"person_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "remittances" ADD COLUMN "loan_repaying" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "loan_entries" ADD CONSTRAINT "loan_entries_person_id_loan_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."loan_people"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loan_person_names" ADD CONSTRAINT "loan_person_names_person_id_loan_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."loan_people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loan_entries_person_idx" ON "loan_entries" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "loan_person_names_person_idx" ON "loan_person_names" USING btree ("person_id");