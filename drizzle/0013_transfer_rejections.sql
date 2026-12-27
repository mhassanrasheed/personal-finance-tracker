CREATE TABLE "transfer_rejections" (
	"from_transaction_id" uuid NOT NULL,
	"to_transaction_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transfer_rejections_from_transaction_id_to_transaction_id_pk" PRIMARY KEY("from_transaction_id","to_transaction_id")
);
--> statement-breakpoint
ALTER TABLE "transfer_rejections" ADD CONSTRAINT "transfer_rejections_from_transaction_id_transactions_id_fk" FOREIGN KEY ("from_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfer_rejections" ADD CONSTRAINT "transfer_rejections_to_transaction_id_transactions_id_fk" FOREIGN KEY ("to_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;