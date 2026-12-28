ALTER TYPE "public"."origine_piece" ADD VALUE 'amortissement';--> statement-breakpoint
CREATE TABLE "dotations_amortissement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"exercice" text NOT NULL,
	"montant" bigint NOT NULL,
	"ecriture" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "dotations_amortissement_montant" CHECK ("dotations_amortissement"."montant" > 0)
);
--> statement-breakpoint
CREATE TABLE "plans_amortissement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actif_id" uuid NOT NULL,
	"categorie" text NOT NULL,
	"valeur" bigint NOT NULL,
	"valeur_residuelle" bigint DEFAULT 0 NOT NULL,
	"mise_en_service" date NOT NULL,
	"duree_mois" integer NOT NULL,
	"reprise_exercice" text,
	"cumul_anterieur" bigint DEFAULT 0 NOT NULL,
	"sortie_le" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plans_amortissement_categorie" CHECK ("plans_amortissement"."categorie" IN ('transport', 'materiel', 'informatique', 'bureau', 'mobilier', 'batiment', 'logiciel')),
	CONSTRAINT "plans_amortissement_valeurs" CHECK ("plans_amortissement"."valeur" > 0 AND "plans_amortissement"."valeur_residuelle" >= 0 AND "plans_amortissement"."valeur_residuelle" < "plans_amortissement"."valeur" AND "plans_amortissement"."cumul_anterieur" >= 0),
	CONSTRAINT "plans_amortissement_duree" CHECK ("plans_amortissement"."duree_mois" BETWEEN 12 AND 600)
);
--> statement-breakpoint
ALTER TABLE "dotations_amortissement" ADD CONSTRAINT "dotations_amortissement_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dotations_amortissement" ADD CONSTRAINT "dotations_amortissement_plan_id_plans_amortissement_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans_amortissement"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans_amortissement" ADD CONSTRAINT "plans_amortissement_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans_amortissement" ADD CONSTRAINT "plans_amortissement_actif_id_actifs_id_fk" FOREIGN KEY ("actif_id") REFERENCES "public"."actifs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dotations_amortissement_exercice" ON "dotations_amortissement" USING btree ("plan_id","exercice");--> statement-breakpoint
CREATE INDEX "dotations_amortissement_org_idx" ON "dotations_amortissement" USING btree ("organization_id","exercice");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_amortissement_actif" ON "plans_amortissement" USING btree ("actif_id");--> statement-breakpoint
CREATE INDEX "plans_amortissement_org_idx" ON "plans_amortissement" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "plans_amortissement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "dotations_amortissement" ENABLE ROW LEVEL SECURITY;
