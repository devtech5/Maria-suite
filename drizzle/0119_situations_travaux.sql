CREATE TABLE "conditions_situations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"montant_marche_ht" bigint NOT NULL,
	"taux_retenue_bp" integer DEFAULT 500 NOT NULL,
	"avance_demarrage" bigint DEFAULT 0 NOT NULL,
	"remboursement_debut_bp" integer DEFAULT 0 NOT NULL,
	"remboursement_fin_bp" integer DEFAULT 10000 NOT NULL,
	"taux_tva_bp" integer DEFAULT 1800 NOT NULL,
	"modifie_par_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "conditions_situations_projet" UNIQUE("organization_id","projet_id"),
	CONSTRAINT "conditions_situations_marche" CHECK ("conditions_situations"."montant_marche_ht" > 0),
	CONSTRAINT "conditions_situations_retenue" CHECK ("conditions_situations"."taux_retenue_bp" BETWEEN 0 AND 2000),
	CONSTRAINT "conditions_situations_tva" CHECK ("conditions_situations"."taux_tva_bp" BETWEEN 0 AND 5000),
	CONSTRAINT "conditions_situations_avance" CHECK ("conditions_situations"."avance_demarrage" BETWEEN 0 AND "conditions_situations"."montant_marche_ht"),
	CONSTRAINT "conditions_situations_remboursement" CHECK ("conditions_situations"."remboursement_debut_bp" >= 0 AND "conditions_situations"."remboursement_fin_bp" <= 10000 AND "conditions_situations"."remboursement_debut_bp" < "conditions_situations"."remboursement_fin_bp")
);
--> statement-breakpoint
CREATE TABLE "situations_travaux" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"rang" integer NOT NULL,
	"arretee_au" date NOT NULL,
	"cumul_travaux_ht" bigint NOT NULL,
	"net_a_payer" bigint NOT NULL,
	"decompte" jsonb NOT NULL,
	"conditions" jsonb NOT NULL,
	"observations" text,
	"cree_par_user_id" uuid NOT NULL,
	"annulee_le" timestamp with time zone,
	"motif_annulation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "situations_travaux_numero" UNIQUE("organization_id","numero"),
	CONSTRAINT "situations_travaux_rang" CHECK ("situations_travaux"."rang" >= 1),
	CONSTRAINT "situations_travaux_cumul" CHECK ("situations_travaux"."cumul_travaux_ht" > 0),
	CONSTRAINT "situations_travaux_annulation" CHECK (("situations_travaux"."annulee_le" IS NULL) = ("situations_travaux"."motif_annulation" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "conditions_situations" ADD CONSTRAINT "conditions_situations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conditions_situations" ADD CONSTRAINT "conditions_situations_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "situations_travaux" ADD CONSTRAINT "situations_travaux_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "situations_travaux" ADD CONSTRAINT "situations_travaux_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "situations_travaux_rang_actif" ON "situations_travaux" USING btree ("projet_id","rang") WHERE "situations_travaux"."annulee_le" IS NULL AND "situations_travaux"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "situations_travaux_projet_idx" ON "situations_travaux" USING btree ("organization_id","projet_id");--> statement-breakpoint
ALTER TABLE "conditions_situations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "situations_travaux" ENABLE ROW LEVEL SECURITY;
