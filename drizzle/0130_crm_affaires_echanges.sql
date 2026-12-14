CREATE TABLE "affaires" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"titre" text NOT NULL,
	"tiers_id" uuid,
	"prospect_id" uuid,
	"commercial_id" uuid,
	"montant" bigint DEFAULT 0 NOT NULL,
	"probabilite" integer DEFAULT 20 NOT NULL,
	"etape" text DEFAULT 'decouverte' NOT NULL,
	"date_cloture_prevue" date,
	"devis_id" uuid,
	"motif_perte" text,
	"close_le" timestamp with time zone,
	"notes" text,
	"cree_par" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "affaires_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "affaires_montant" CHECK ("affaires"."montant" >= 0),
	CONSTRAINT "affaires_probabilite" CHECK ("affaires"."probabilite" >= 0 AND "affaires"."probabilite" <= 100),
	CONSTRAINT "affaires_etape" CHECK ("affaires"."etape" in ('decouverte', 'proposition', 'negociation', 'gagnee', 'perdue')),
	CONSTRAINT "affaires_qui" CHECK ("affaires"."tiers_id" IS NOT NULL OR "affaires"."prospect_id" IS NOT NULL),
	CONSTRAINT "affaires_perdue" CHECK ("affaires"."etape" <> 'perdue' OR "affaires"."motif_perte" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "echanges_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"tiers_id" uuid NOT NULL,
	"affaire_id" uuid,
	"date_echange" date NOT NULL,
	"heure" text,
	"canal" text NOT NULL,
	"objet" text NOT NULL,
	"statut" text DEFAULT 'realisee' NOT NULL,
	"compte_rendu" text,
	"responsable_user_id" uuid,
	"rappel_le" timestamp with time zone,
	"realisee_le" timestamp with time zone,
	"realisee_par" uuid,
	"cree_par" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "echanges_clients_canal" CHECK ("echanges_clients"."canal" in ('visite', 'appel', 'whatsapp', 'email', 'rendez_vous', 'demonstration')),
	CONSTRAINT "echanges_clients_statut" CHECK ("echanges_clients"."statut" in ('prevue', 'realisee', 'annulee')),
	CONSTRAINT "echanges_clients_heure" CHECK ("echanges_clients"."heure" IS NULL OR "echanges_clients"."heure" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "echanges_clients_realisee" CHECK ("echanges_clients"."statut" <> 'realisee' OR "echanges_clients"."compte_rendu" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "tiers" ADD COLUMN "etiquettes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "derniere_relance_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pieces_commerciales" ADD COLUMN "relance_rappelee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "affaires" ADD CONSTRAINT "affaires_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affaires" ADD CONSTRAINT "affaires_tiers_id_tiers_id_fk" FOREIGN KEY ("tiers_id") REFERENCES "public"."tiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affaires" ADD CONSTRAINT "affaires_prospect_id_prospects_id_fk" FOREIGN KEY ("prospect_id") REFERENCES "public"."prospects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affaires" ADD CONSTRAINT "affaires_commercial_id_commerciaux_id_fk" FOREIGN KEY ("commercial_id") REFERENCES "public"."commerciaux"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affaires" ADD CONSTRAINT "affaires_devis_id_pieces_commerciales_id_fk" FOREIGN KEY ("devis_id") REFERENCES "public"."pieces_commerciales"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affaires" ADD CONSTRAINT "affaires_cree_par_users_id_fk" FOREIGN KEY ("cree_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_tiers_id_tiers_id_fk" FOREIGN KEY ("tiers_id") REFERENCES "public"."tiers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_affaire_id_affaires_id_fk" FOREIGN KEY ("affaire_id") REFERENCES "public"."affaires"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_responsable_user_id_users_id_fk" FOREIGN KEY ("responsable_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_realisee_par_users_id_fk" FOREIGN KEY ("realisee_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_cree_par_users_id_fk" FOREIGN KEY ("cree_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "affaires_org_etape_idx" ON "affaires" USING btree ("organization_id","etape");--> statement-breakpoint
CREATE INDEX "affaires_tiers_idx" ON "affaires" USING btree ("organization_id","tiers_id");--> statement-breakpoint
CREATE INDEX "echanges_clients_tiers_idx" ON "echanges_clients" USING btree ("organization_id","tiers_id","date_echange");--> statement-breakpoint
CREATE INDEX "echanges_clients_statut_idx" ON "echanges_clients" USING btree ("organization_id","statut","date_echange");--> statement-breakpoint
ALTER TABLE "affaires" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "echanges_clients" ENABLE ROW LEVEL SECURITY;