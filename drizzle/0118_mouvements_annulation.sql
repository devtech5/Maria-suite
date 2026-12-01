ALTER TABLE "mouvements_stock" ADD COLUMN "annule_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mouvements_stock" ADD COLUMN "motif_annulation" text;