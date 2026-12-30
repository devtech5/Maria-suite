ALTER TYPE "public"."origine_piece" ADD VALUE 'cession';--> statement-breakpoint
CREATE TABLE "cessions_immobilisation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"motif" text NOT NULL,
	"sortie_le" date NOT NULL,
	"acquereur" text,
	"etat" text NOT NULL,
	"precision" text,
	"valeur" bigint NOT NULL,
	"cumul" bigint NOT NULL,
	"prix_conseille" bigint NOT NULL,
	"prix_ht" bigint DEFAULT 0 NOT NULL,
	"taxe" bigint DEFAULT 0 NOT NULL,
	"statut_avant" "statut_actif" NOT NULL,
	"ecriture_sortie" text NOT NULL,
	"ecriture_vente" text,
	"encaissee_le" date,
	"compte_tresorerie_id" uuid,
	"ecriture_encaissement" text,
	"user_id" uuid,
	"annulee_le" timestamp with time zone,
	"motif_annulation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "cessions_immobilisation_numero" UNIQUE("organization_id","numero"),
	CONSTRAINT "cessions_immobilisation_motif" CHECK ("cessions_immobilisation"."motif" IN ('vente', 'rebut', 'perte')),
	CONSTRAINT "cessions_immobilisation_etat" CHECK ("cessions_immobilisation"."etat" IN ('bon', 'moyen', 'mauvais')),
	CONSTRAINT "cessions_immobilisation_montants" CHECK ("cessions_immobilisation"."valeur" > 0 AND "cessions_immobilisation"."cumul" BETWEEN 0 AND "cessions_immobilisation"."valeur" AND "cessions_immobilisation"."taxe" >= 0 AND ("cessions_immobilisation"."motif" = 'vente') = ("cessions_immobilisation"."prix_ht" > 0) AND ("cessions_immobilisation"."motif" = 'vente' OR "cessions_immobilisation"."taxe" = 0))
);
--> statement-breakpoint
ALTER TABLE "cessions_immobilisation" ADD CONSTRAINT "cessions_immobilisation_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cessions_immobilisation" ADD CONSTRAINT "cessions_immobilisation_plan_id_plans_amortissement_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans_amortissement"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cessions_immobilisation" ADD CONSTRAINT "cessions_immobilisation_compte_tresorerie_id_comptes_tresorerie_id_fk" FOREIGN KEY ("compte_tresorerie_id") REFERENCES "public"."comptes_tresorerie"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cessions_immobilisation" ADD CONSTRAINT "cessions_immobilisation_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cessions_immobilisation_plan" ON "cessions_immobilisation" USING btree ("plan_id") WHERE "cessions_immobilisation"."annulee_le" is null;--> statement-breakpoint
ALTER TABLE "cessions_immobilisation" ENABLE ROW LEVEL SECURITY;
