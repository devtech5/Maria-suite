ALTER TABLE "factures_fournisseur" ADD COLUMN "annulation_ecriture" text;--> statement-breakpoint
ALTER TABLE "reglements_fournisseur" ADD COLUMN "annule_le" timestamp with time zone;