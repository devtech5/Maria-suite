ALTER TABLE "organizations" ADD COLUMN "nom_application" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "nom_court" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "domaines_email" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "prefixe_matricule" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "titre_direction" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "taux_tva_defaut" integer DEFAULT 1800 NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_taux_tva_defaut" CHECK ("organizations"."taux_tva_defaut" BETWEEN 0 AND 5000);