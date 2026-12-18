ALTER TYPE "public"."nature_tiers" ADD VALUE 'banque';--> statement-breakpoint
ALTER TYPE "public"."nature_tiers" ADD VALUE 'entreprise_publique';--> statement-breakpoint
ALTER TABLE "tiers" ADD COLUMN "informations" jsonb DEFAULT '{}'::jsonb NOT NULL;