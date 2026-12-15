CREATE TABLE "ouvrages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"code" text NOT NULL,
	"lot" text NOT NULL,
	"designation" text NOT NULL,
	"unite" text NOT NULL,
	"materiaux" bigint DEFAULT 0 NOT NULL,
	"main_oeuvre" bigint DEFAULT 0 NOT NULL,
	"materiel" bigint DEFAULT 0 NOT NULL,
	"coefficient_bp" integer DEFAULT 13000 NOT NULL,
	"prix_unitaire" bigint NOT NULL,
	"description" text,
	"actif" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "ouvrages_lot" CHECK ("ouvrages"."lot" IN ('installation', 'terrassement', 'fondations', 'gros_oeuvre', 'charpente_couverture', 'etancheite', 'enduits', 'menuiserie', 'plomberie', 'electricite', 'revetements', 'faux_plafonds', 'peinture', 'vrd', 'divers')),
	CONSTRAINT "ouvrages_unite" CHECK ("ouvrages"."unite" IN ('m3', 'm2', 'ml', 'kg', 't', 'u', 'ens', 'ff')),
	CONSTRAINT "ouvrages_designation" CHECK (length("ouvrages"."designation") BETWEEN 3 AND 300),
	CONSTRAINT "ouvrages_montants" CHECK ("ouvrages"."materiaux" >= 0 AND "ouvrages"."main_oeuvre" >= 0 AND "ouvrages"."materiel" >= 0 AND "ouvrages"."prix_unitaire" > 0),
	CONSTRAINT "ouvrages_coefficient" CHECK ("ouvrages"."coefficient_bp" BETWEEN 10000 AND 30000)
);
--> statement-breakpoint
CREATE TABLE "postes_dqe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"lot" text NOT NULL,
	"rang" integer NOT NULL,
	"ouvrage_id" uuid,
	"code" text,
	"designation" text NOT NULL,
	"unite" text NOT NULL,
	"quantite_milliemes" bigint NOT NULL,
	"prix_unitaire" bigint NOT NULL,
	"debourse_unitaire" bigint DEFAULT 0 NOT NULL,
	"cree_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "postes_dqe_lot" CHECK ("postes_dqe"."lot" IN ('installation', 'terrassement', 'fondations', 'gros_oeuvre', 'charpente_couverture', 'etancheite', 'enduits', 'menuiserie', 'plomberie', 'electricite', 'revetements', 'faux_plafonds', 'peinture', 'vrd', 'divers')),
	CONSTRAINT "postes_dqe_unite" CHECK ("postes_dqe"."unite" IN ('m3', 'm2', 'ml', 'kg', 't', 'u', 'ens', 'ff')),
	CONSTRAINT "postes_dqe_designation" CHECK (length("postes_dqe"."designation") BETWEEN 2 AND 300),
	CONSTRAINT "postes_dqe_montants" CHECK ("postes_dqe"."quantite_milliemes" >= 0 AND "postes_dqe"."prix_unitaire" >= 0 AND "postes_dqe"."debourse_unitaire" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ouvrages" ADD CONSTRAINT "ouvrages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "postes_dqe" ADD CONSTRAINT "postes_dqe_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "postes_dqe" ADD CONSTRAINT "postes_dqe_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "postes_dqe" ADD CONSTRAINT "postes_dqe_ouvrage_id_ouvrages_id_fk" FOREIGN KEY ("ouvrage_id") REFERENCES "public"."ouvrages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ouvrages_code_unique" ON "ouvrages" USING btree ("organization_id","code") WHERE "ouvrages"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "ouvrages_lot_idx" ON "ouvrages" USING btree ("organization_id","lot","actif");--> statement-breakpoint
CREATE INDEX "postes_dqe_projet_idx" ON "postes_dqe" USING btree ("organization_id","projet_id","lot","rang");--> statement-breakpoint
ALTER TABLE "ouvrages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "postes_dqe" ENABLE ROW LEVEL SECURITY;
