CREATE TABLE "encrypted_secrets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key_version" smallint DEFAULT 1 NOT NULL,
	"iv" "bytea" NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"auth_tag" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connections" ALTER COLUMN "secret_ref" SET DATA TYPE uuid USING "secret_ref"::uuid;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_secret_ref_encrypted_secrets_id_fk" FOREIGN KEY ("secret_ref") REFERENCES "public"."encrypted_secrets"("id") ON DELETE set null ON UPDATE no action;