DROP INDEX "journaux_chantier_jour_unique";--> statement-breakpoint
ALTER TABLE "journaux_chantier" ADD COLUMN "modele" text DEFAULT 'journal' NOT NULL;--> statement-breakpoint
ALTER TABLE "journaux_chantier" ADD COLUMN "fiche" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "journaux_chantier_jour_unique" ON "journaux_chantier" USING btree ("projet_id","jour","modele") WHERE "journaux_chantier"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "journaux_chantier" ADD CONSTRAINT "journaux_chantier_modele" CHECK ("journaux_chantier"."modele" in ('journal', 'suivi'));