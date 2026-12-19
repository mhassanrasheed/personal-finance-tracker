CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trips_dates_ordered" CHECK ("trips"."end_date" >= "trips"."start_date")
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "merchant_country" char(2);--> statement-breakpoint
CREATE INDEX "trips_start_idx" ON "trips" USING btree ("start_date");--> statement-breakpoint
-- Starling keeps the whole feed item, which has the country: fill it in for rows already stored.
UPDATE "transactions" t SET "merchant_country" = upper(r."payload"->>'country')
FROM "raw_transactions" r
WHERE r."id" = t."raw_transaction_id" AND t."merchant_country" IS NULL AND (r."payload"->>'country') ~ '^[A-Za-z]{2}$';
