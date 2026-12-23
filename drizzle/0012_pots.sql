CREATE TABLE "pot_balances" (
	"pot_id" uuid NOT NULL,
	"day" date NOT NULL,
	"balance_minor" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text NOT NULL,
	"currency" char(3) NOT NULL,
	"balance_minor" bigint NOT NULL,
	"goal_minor" bigint,
	"closed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "pots_error" text;--> statement-breakpoint
ALTER TABLE "pot_balances" ADD CONSTRAINT "pot_balances_pot_id_pots_id_fk" FOREIGN KEY ("pot_id") REFERENCES "public"."pots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pots" ADD CONSTRAINT "pots_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pot_balances_pot_day_uq" ON "pot_balances" USING btree ("pot_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "pots_account_external_uq" ON "pots" USING btree ("account_id","external_id");