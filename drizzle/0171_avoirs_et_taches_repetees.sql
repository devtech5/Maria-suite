CREATE TABLE "taches_recurrentes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"titre" text NOT NULL,
	"description" text,
	"priorite" "priorite_tache" DEFAULT 'normale' NOT NULL,
	"frequence" text NOT NULL,
	"premiere_echeance" date NOT NULL,
	"prochaine_echeance" date NOT NULL,
	"fin_le" date,
	"avance_jours" integer DEFAULT 0 NOT NULL,
	"assignee_employe_id" uuid,
	"confiee" boolean DEFAULT false NOT NULL,
	"cree_par_user_id" uuid NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"motif_arret" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "taches_recurrentes_frequence" CHECK ("taches_recurrentes"."frequence" IN ('jour_ouvre', 'semaine', 'quinzaine', 'mois', 'trimestre', 'semestre', 'annee')),
	CONSTRAINT "taches_recurrentes_avance" CHECK ("taches_recurrentes"."avance_jours" BETWEEN 0 AND 60),
	CONSTRAINT "taches_recurrentes_fin" CHECK ("taches_recurrentes"."fin_le" IS NULL OR "taches_recurrentes"."fin_le" >= "taches_recurrentes"."premiere_echeance")
);
--> statement-breakpoint
CREATE TABLE "avoirs_fournisseur" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"facture_id" uuid NOT NULL,
	"reference_fournisseur" text NOT NULL,
	"date_avoir" date NOT NULL,
	"motif" text NOT NULL,
	"lignes" jsonb NOT NULL,
	"total_ht" bigint NOT NULL,
	"total_tva" bigint NOT NULL,
	"total_ttc" bigint NOT NULL,
	"ecriture" text NOT NULL,
	"user_id" uuid NOT NULL,
	"annule_le" timestamp with time zone,
	"motif_annulation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "avoirs_fournisseur_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "avoirs_fournisseur_totaux" CHECK ("avoirs_fournisseur"."total_ttc" = "avoirs_fournisseur"."total_ht" + "avoirs_fournisseur"."total_tva" AND "avoirs_fournisseur"."total_ttc" > 0),
	CONSTRAINT "avoirs_fournisseur_annulation" CHECK (("avoirs_fournisseur"."annule_le" IS NULL) = ("avoirs_fournisseur"."motif_annulation" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "avoirs_partiels" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "avoirs_partiels_ht" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "pieces_commerciales" DROP CONSTRAINT "pieces_commerciales_deductions";
--> statement-breakpoint
ALTER TABLE "pieces_commerciales" drop column "net_a_payer";
--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "net_a_payer" bigint GENERATED ALWAYS AS (total_ttc - retenue_garantie - avance_imputee - avoirs_partiels) STORED;
--> statement-breakpoint
ALTER TABLE "taches" ADD COLUMN "recurrence_id" uuid;
--> statement-breakpoint
ALTER TABLE "factures_fournisseur" ADD COLUMN "avoirs" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "factures_fournisseur" ADD COLUMN "avoirs_ht" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "lignes_piece" ADD COLUMN "ligne_origine_id" uuid;
--> statement-breakpoint
ALTER TABLE "taches_recurrentes" ADD CONSTRAINT "taches_recurrentes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "taches_recurrentes" ADD CONSTRAINT "taches_recurrentes_assignee_employe_id_employees_id_fk" FOREIGN KEY ("assignee_employe_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "avoirs_fournisseur" ADD CONSTRAINT "avoirs_fournisseur_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "avoirs_fournisseur" ADD CONSTRAINT "avoirs_fournisseur_facture_id_factures_fournisseur_id_fk" FOREIGN KEY ("facture_id") REFERENCES "public"."factures_fournisseur"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "taches_recurrentes_echeance_idx" ON "taches_recurrentes" USING btree ("organization_id","actif","prochaine_echeance");
--> statement-breakpoint
CREATE INDEX "avoirs_fournisseur_facture_idx" ON "avoirs_fournisseur" USING btree ("facture_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "taches_recurrence_unique" ON "taches" USING btree ("recurrence_id","echeance") WHERE "taches"."recurrence_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "lignes_piece_origine_idx" ON "lignes_piece" USING btree ("ligne_origine_id");
--> statement-breakpoint
ALTER TABLE "factures_fournisseur" ADD CONSTRAINT "factures_fournisseur_avoirs" CHECK ("factures_fournisseur"."avoirs_ht" >= 0 AND "factures_fournisseur"."avoirs_ht" <= "factures_fournisseur"."total_ht" AND "factures_fournisseur"."avoirs" >= 0 AND "factures_fournisseur"."avoirs" <= "factures_fournisseur"."total_ttc");
--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD CONSTRAINT "pieces_commerciales_deductions" CHECK ("pieces_commerciales"."retenue_garantie" >= 0 AND "pieces_commerciales"."avance_imputee" >= 0 AND "pieces_commerciales"."avoirs_partiels" >= 0 AND "pieces_commerciales"."avoirs_partiels_ht" >= 0 AND "pieces_commerciales"."avoirs_partiels_ht" <= "pieces_commerciales"."total_ht" AND "pieces_commerciales"."retenue_garantie" + "pieces_commerciales"."avance_imputee" + "pieces_commerciales"."avoirs_partiels" <= "pieces_commerciales"."total_ttc");
--> statement-breakpoint
ALTER TABLE "avoirs_fournisseur" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "taches_recurrentes" ENABLE ROW LEVEL SECURITY;
