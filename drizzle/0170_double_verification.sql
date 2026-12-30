ALTER TABLE "users" ADD COLUMN "totp_secret_chiffre" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_actif_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_dernier_pas" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "codes_secours_hash" text[] DEFAULT '{}'::text[] NOT NULL;