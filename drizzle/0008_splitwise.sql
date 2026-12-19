CREATE TABLE "splitwise_shares" (
	"expense_id" bigint NOT NULL,
	"friend_id" bigint NOT NULL,
	"friend_name" text NOT NULL,
	"entry_date" date NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"description" text NOT NULL,
	"is_payment" boolean NOT NULL,
	"whole_cost" boolean NOT NULL,
	"splitwise_updated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "splitwise_shares_expense_id_friend_id_pk" PRIMARY KEY("expense_id","friend_id"),
	CONSTRAINT "splitwise_shares_amount_nonzero" CHECK ("splitwise_shares"."amount_minor" <> 0)
);
