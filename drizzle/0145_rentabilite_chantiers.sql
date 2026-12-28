CREATE TABLE "budgets_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"poste" text NOT NULL,
	"montant_ht" bigint NOT NULL,
	"modifie_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "budgets_chantier_poste_connu" CHECK ("budgets_chantier"."poste" IN ('materiaux', 'main_oeuvre', 'sous_traitance', 'transport', 'location_engins', 'carburant', 'frais_chantier', 'autres')),
	CONSTRAINT "budgets_chantier_montant" CHECK ("budgets_chantier"."montant_ht" >= 0)
);
--> statement-breakpoint
CREATE TABLE "imputations_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_id" uuid NOT NULL,
	"poste" text,
	"impute_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "imputations_chantier_source_connue" CHECK ("imputations_chantier"."source" IN ('facture_fournisseur', 'bon_caisse', 'avance_justifiee', 'sortie_stock', 'encaissement')),
	CONSTRAINT "imputations_chantier_poste_connu" CHECK ("imputations_chantier"."poste" IS NULL OR "imputations_chantier"."poste" IN ('materiaux', 'main_oeuvre', 'sous_traitance', 'transport', 'location_engins', 'carburant', 'frais_chantier', 'autres')),
	CONSTRAINT "imputations_chantier_poste_requis" CHECK (("imputations_chantier"."source" = 'encaissement') = ("imputations_chantier"."poste" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "budgets_chantier" ADD CONSTRAINT "budgets_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets_chantier" ADD CONSTRAINT "budgets_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_chantier" ADD CONSTRAINT "imputations_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_chantier" ADD CONSTRAINT "imputations_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_chantier_poste" ON "budgets_chantier" USING btree ("projet_id","poste");--> statement-breakpoint
CREATE INDEX "budgets_chantier_org_idx" ON "budgets_chantier" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "imputations_chantier_source" ON "imputations_chantier" USING btree ("organization_id","source","source_id");--> statement-breakpoint
CREATE INDEX "imputations_chantier_projet_idx" ON "imputations_chantier" USING btree ("organization_id","projet_id");--> statement-breakpoint
ALTER TABLE "budgets_chantier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "imputations_chantier" ENABLE ROW LEVEL SECURITY;
