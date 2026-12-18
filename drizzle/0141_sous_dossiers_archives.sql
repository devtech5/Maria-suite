CREATE TYPE "public"."contenu_dossier_archives" AS ENUM('libre', 'bons_caisse', 'preuves_bons_caisse');--> statement-breakpoint
ALTER TABLE "dossiers_archives" DROP CONSTRAINT "dossiers_archives_nom_unique";--> statement-breakpoint
ALTER TABLE "archives" ADD COLUMN "bon_caisse_id" uuid;--> statement-breakpoint
ALTER TABLE "dossiers_archives" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "dossiers_archives" ADD COLUMN "contenu" "contenu_dossier_archives" DEFAULT 'libre' NOT NULL;--> statement-breakpoint
ALTER TABLE "dossiers_archives" ADD COLUMN "visibilite_heritee" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bons_caisse" ADD COLUMN "preuve_rappelee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "archives" ADD CONSTRAINT "archives_bon_caisse_id_bons_caisse_id_fk" FOREIGN KEY ("bon_caisse_id") REFERENCES "public"."bons_caisse"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers_archives" ADD CONSTRAINT "dossiers_archives_parent_id_dossiers_archives_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."dossiers_archives"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "archives_bon_caisse_idx" ON "archives" USING btree ("bon_caisse_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dossiers_archives_contenu_unique" ON "dossiers_archives" USING btree ("organization_id","contenu") WHERE "dossiers_archives"."contenu" <> 'libre' and "dossiers_archives"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "dossiers_archives_parent_idx" ON "dossiers_archives" USING btree ("organization_id","parent_id");--> statement-breakpoint
ALTER TABLE "dossiers_archives" ADD CONSTRAINT "dossiers_archives_nom_unique" UNIQUE NULLS NOT DISTINCT("organization_id","parent_id","nom");--> statement-breakpoint
ALTER TABLE "dossiers_archives" ADD CONSTRAINT "dossiers_archives_pas_son_parent" CHECK ("dossiers_archives"."parent_id" IS NULL OR "dossiers_archives"."parent_id" <> "dossiers_archives"."id");