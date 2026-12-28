CREATE TABLE "dossiers_mensuels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"mois" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"contenu" jsonb,
	"transmis_le" timestamp with time zone,
	"transmis_par_user_id" uuid,
	"transmis_par_nom" text,
	"rappele_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "dossiers_mensuels_mois_valide" CHECK ("dossiers_mensuels"."mois" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "dossiers_mensuels_fige" CHECK ("dossiers_mensuels"."transmis_le" IS NULL OR "dossiers_mensuels"."contenu" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "dossiers_mensuels" ADD CONSTRAINT "dossiers_mensuels_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dossiers_mensuels_mois" ON "dossiers_mensuels" USING btree ("organization_id","mois");--> statement-breakpoint
ALTER TABLE "dossiers_mensuels" ENABLE ROW LEVEL SECURITY;
