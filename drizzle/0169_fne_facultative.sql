CREATE TYPE "public"."statut_certification_fne" AS ENUM('en_cours', 'certifiee', 'echec', 'incertaine');--> statement-breakpoint
CREATE TABLE "certifications_fne" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"piece_id" uuid NOT NULL,
	"environnement" text NOT NULL,
	"statut" "statut_certification_fne" NOT NULL,
	"reference" text,
	"jeton" text,
	"fne_id" text,
	"articles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"solde_stickers" integer,
	"erreur" text,
	"envoyee_le" timestamp with time zone DEFAULT now() NOT NULL,
	"certifiee_le" timestamp with time zone,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "certifications_fne_piece_unique" UNIQUE("piece_id","environnement"),
	CONSTRAINT "certifications_fne_environnement" CHECK ("certifications_fne"."environnement" IN ('test', 'production')),
	CONSTRAINT "certifications_fne_reference" CHECK ("certifications_fne"."statut" <> 'certifiee' OR ("certifications_fne"."reference" IS NOT NULL AND "certifications_fne"."jeton" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "reglages_fne" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actif" boolean DEFAULT false NOT NULL,
	"environnement" text DEFAULT 'test' NOT NULL,
	"adresse_production" text,
	"cle_test_chiffre" text,
	"cle_production_chiffre" text,
	"etablissement" text DEFAULT '' NOT NULL,
	"point_de_vente" text DEFAULT '' NOT NULL,
	"regime" text DEFAULT 'RNI' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "reglages_fne_unique" UNIQUE("organization_id"),
	CONSTRAINT "reglages_fne_environnement" CHECK ("reglages_fne"."environnement" IN ('test', 'production')),
	CONSTRAINT "reglages_fne_regime" CHECK ("reglages_fne"."regime" IN ('RNI', 'RSI', 'RME', 'TEE'))
);
--> statement-breakpoint
ALTER TABLE "certifications_fne" ADD CONSTRAINT "certifications_fne_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certifications_fne" ADD CONSTRAINT "certifications_fne_piece_id_pieces_commerciales_id_fk" FOREIGN KEY ("piece_id") REFERENCES "public"."pieces_commerciales"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglages_fne" ADD CONSTRAINT "reglages_fne_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "certifications_fne_org_idx" ON "certifications_fne" USING btree ("organization_id","statut");--> statement-breakpoint
ALTER TABLE "reglages_fne" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "certifications_fne" ENABLE ROW LEVEL SECURITY;