ALTER TABLE "pieces_commerciales" ADD COLUMN "remplace_id" uuid;--> statement-breakpoint
ALTER TABLE "reglements_piece" ADD COLUMN "annule_le" timestamp with time zone;