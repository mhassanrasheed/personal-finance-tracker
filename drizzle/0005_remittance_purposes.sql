ALTER TABLE "remittances" ALTER COLUMN "purpose" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "remittances" ALTER COLUMN "purpose" SET DATA TYPE text;--> statement-breakpoint
-- New purposes: family support becomes home expenses, savings becomes investment.
-- Transfers from a LemFi statement were never given a purpose: they start as "other" (not sorted yet).
UPDATE "remittances" SET "purpose" = CASE WHEN "source" = 'lemfi_statement' THEN 'other' WHEN "purpose" = 'family' THEN 'home' WHEN "purpose" = 'savings' THEN 'investment' ELSE "purpose" END;--> statement-breakpoint
DROP TYPE "public"."remittance_purpose";--> statement-breakpoint
CREATE TYPE "public"."remittance_purpose" AS ENUM('home', 'investment', 'friends', 'loan', 'gift', 'other');--> statement-breakpoint
ALTER TABLE "remittances" ALTER COLUMN "purpose" SET DATA TYPE "public"."remittance_purpose" USING "purpose"::"public"."remittance_purpose";--> statement-breakpoint
ALTER TABLE "remittances" ALTER COLUMN "purpose" SET DEFAULT 'home'::"public"."remittance_purpose";--> statement-breakpoint
-- The matching categories. The seed adds Friends and Loans; names and slugs of existing ones change here.
UPDATE "categories" SET "slug" = 'international-transfers.home', "name" = 'Home expenses', "updated_at" = now() WHERE "slug" = 'international-transfers.family';--> statement-breakpoint
UPDATE "categories" SET "slug" = 'international-transfers.investment', "name" = 'Investment', "updated_at" = now() WHERE "slug" = 'international-transfers.savings';
