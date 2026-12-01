ALTER TABLE "bons_paiement" ADD COLUMN "annule_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bons_paiement" ADD COLUMN "annule_par_user_id" uuid;--> statement-breakpoint
ALTER TABLE "bons_paiement" ADD COLUMN "motif_annulation" text;--> statement-breakpoint
ALTER TABLE "bons_paiement" ADD COLUMN "annulation_ecriture" text;--> statement-breakpoint
ALTER TABLE "bons_paiement" ADD CONSTRAINT "bons_paiement_annulation" CHECK ("bons_paiement"."annule_le" IS NULL OR ("bons_paiement"."motif_annulation" IS NOT NULL AND "bons_paiement"."annulation_ecriture" IS NOT NULL));