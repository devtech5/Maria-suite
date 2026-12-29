CREATE TABLE "chantiers_reperes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"intitule" text NOT NULL,
	"source" text NOT NULL,
	"reference" text,
	"lieu" text,
	"stade" text NOT NULL,
	"maitre_ouvrage" text,
	"telephone" text,
	"prescripteur" text,
	"montant_estime" bigint DEFAULT 0 NOT NULL,
	"date_limite" date,
	"repere_le" date NOT NULL,
	"commercial_id" uuid,
	"statut" text DEFAULT 'a_qualifier' NOT NULL,
	"motif_ecart" text,
	"affaire_id" uuid,
	"notes" text,
	"cree_par" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "chantiers_reperes_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "chantiers_reperes_source" CHECK ("chantiers_reperes"."source" in ('permis_construire', 'appel_offres', 'tournee', 'recommandation', 'salon', 'autre')),
	CONSTRAINT "chantiers_reperes_stade" CHECK ("chantiers_reperes"."stade" in ('etude', 'permis_obtenu', 'gros_oeuvre', 'second_oeuvre', 'finitions', 'renovation')),
	CONSTRAINT "chantiers_reperes_statut" CHECK ("chantiers_reperes"."statut" in ('a_qualifier', 'qualifie', 'converti', 'ecarte')),
	CONSTRAINT "chantiers_reperes_montant" CHECK ("chantiers_reperes"."montant_estime" >= 0),
	CONSTRAINT "chantiers_reperes_ecart_motive" CHECK ("chantiers_reperes"."statut" <> 'ecarte' OR "chantiers_reperes"."motif_ecart" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "objectifs_commerciaux" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"commercial_id" uuid NOT NULL,
	"a_partir_du" date NOT NULL,
	"objectifs" jsonb NOT NULL,
	"fixe_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "objectifs_commerciaux_unique" UNIQUE("commercial_id","a_partir_du")
);
--> statement-breakpoint
CREATE TABLE "parcours_integration" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"commercial_id" uuid NOT NULL,
	"debut" date NOT NULL,
	"etapes" jsonb NOT NULL,
	"bilan" text,
	"clos_le" timestamp with time zone,
	"cree_par" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "parcours_integration_bilan" CHECK ("parcours_integration"."clos_le" IS NULL OR "parcours_integration"."bilan" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "passations_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"affaire_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"projet_id" uuid,
	"destinataire_user_id" uuid NOT NULL,
	"perimetre" text NOT NULL,
	"delais" text,
	"debut_prevu" date,
	"fin_prevue" date,
	"vigilance" text,
	"contact_client" text,
	"pieces" jsonb NOT NULL,
	"statut" text DEFAULT 'transmise' NOT NULL,
	"motif_renvoi" text,
	"transmise_par_user_id" uuid,
	"transmise_le" timestamp with time zone DEFAULT now() NOT NULL,
	"traitee_par_user_id" uuid,
	"traitee_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "passations_chantier_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "passations_chantier_affaire_unique" UNIQUE("affaire_id"),
	CONSTRAINT "passations_chantier_statut" CHECK ("passations_chantier"."statut" in ('transmise', 'acceptee', 'renvoyee')),
	CONSTRAINT "passations_chantier_renvoi_motive" CHECK ("passations_chantier"."statut" <> 'renvoyee' OR "passations_chantier"."motif_renvoi" IS NOT NULL),
	CONSTRAINT "passations_chantier_periode" CHECK ("passations_chantier"."fin_prevue" IS NULL OR "passations_chantier"."debut_prevu" IS NULL OR "passations_chantier"."fin_prevue" >= "passations_chantier"."debut_prevu")
);
--> statement-breakpoint
CREATE TABLE "rapports_commerciaux" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text,
	"commercial_id" uuid NOT NULL,
	"semaine" date NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"chiffres" jsonb,
	"objectifs" jsonb,
	"faits_marquants" text,
	"difficultes" text,
	"semaine_prochaine" text,
	"transmis_le" timestamp with time zone,
	"a_temps" boolean,
	"vu_le" timestamp with time zone,
	"vu_par_user_id" uuid,
	"commentaire" text,
	"rappele_le" timestamp with time zone,
	"retard_signale_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rapports_commerciaux_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "rapports_commerciaux_semaine_unique" UNIQUE("commercial_id","semaine"),
	CONSTRAINT "rapports_commerciaux_statut" CHECK ("rapports_commerciaux"."statut" in ('brouillon', 'transmis', 'vu')),
	CONSTRAINT "rapports_commerciaux_transmis" CHECK ("rapports_commerciaux"."statut" = 'brouillon' OR ("rapports_commerciaux"."numero" IS NOT NULL AND "rapports_commerciaux"."chiffres" IS NOT NULL AND "rapports_commerciaux"."transmis_le" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "actions_prospection" DROP CONSTRAINT "actions_prospection_canal";--> statement-breakpoint
ALTER TABLE "echanges_clients" DROP CONSTRAINT "echanges_clients_canal";--> statement-breakpoint
ALTER TABLE "echanges_clients" ALTER COLUMN "tiers_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD COLUMN "repere_id" uuid;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD COLUMN "projet_id" uuid;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD COLUMN "interlocuteur" text;--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD COLUMN "metier_interlocuteur" text;--> statement-breakpoint
ALTER TABLE "chantiers_reperes" ADD CONSTRAINT "chantiers_reperes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chantiers_reperes" ADD CONSTRAINT "chantiers_reperes_commercial_id_commerciaux_id_fk" FOREIGN KEY ("commercial_id") REFERENCES "public"."commerciaux"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chantiers_reperes" ADD CONSTRAINT "chantiers_reperes_affaire_id_affaires_id_fk" FOREIGN KEY ("affaire_id") REFERENCES "public"."affaires"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chantiers_reperes" ADD CONSTRAINT "chantiers_reperes_cree_par_users_id_fk" FOREIGN KEY ("cree_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objectifs_commerciaux" ADD CONSTRAINT "objectifs_commerciaux_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objectifs_commerciaux" ADD CONSTRAINT "objectifs_commerciaux_commercial_id_commerciaux_id_fk" FOREIGN KEY ("commercial_id") REFERENCES "public"."commerciaux"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "objectifs_commerciaux" ADD CONSTRAINT "objectifs_commerciaux_fixe_par_user_id_users_id_fk" FOREIGN KEY ("fixe_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcours_integration" ADD CONSTRAINT "parcours_integration_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcours_integration" ADD CONSTRAINT "parcours_integration_commercial_id_commerciaux_id_fk" FOREIGN KEY ("commercial_id") REFERENCES "public"."commerciaux"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parcours_integration" ADD CONSTRAINT "parcours_integration_cree_par_users_id_fk" FOREIGN KEY ("cree_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passations_chantier" ADD CONSTRAINT "passations_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passations_chantier" ADD CONSTRAINT "passations_chantier_affaire_id_affaires_id_fk" FOREIGN KEY ("affaire_id") REFERENCES "public"."affaires"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passations_chantier" ADD CONSTRAINT "passations_chantier_client_id_tiers_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."tiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passations_chantier" ADD CONSTRAINT "passations_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passations_chantier" ADD CONSTRAINT "passations_chantier_destinataire_user_id_users_id_fk" FOREIGN KEY ("destinataire_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passations_chantier" ADD CONSTRAINT "passations_chantier_transmise_par_user_id_users_id_fk" FOREIGN KEY ("transmise_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passations_chantier" ADD CONSTRAINT "passations_chantier_traitee_par_user_id_users_id_fk" FOREIGN KEY ("traitee_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_commerciaux" ADD CONSTRAINT "rapports_commerciaux_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_commerciaux" ADD CONSTRAINT "rapports_commerciaux_commercial_id_commerciaux_id_fk" FOREIGN KEY ("commercial_id") REFERENCES "public"."commerciaux"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_commerciaux" ADD CONSTRAINT "rapports_commerciaux_vu_par_user_id_users_id_fk" FOREIGN KEY ("vu_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chantiers_reperes_statut_idx" ON "chantiers_reperes" USING btree ("organization_id","statut","date_limite");--> statement-breakpoint
CREATE UNIQUE INDEX "parcours_integration_en_cours_unique" ON "parcours_integration" USING btree ("commercial_id") WHERE "parcours_integration"."clos_le" IS NULL AND "parcours_integration"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "passations_chantier_org_idx" ON "passations_chantier" USING btree ("organization_id","statut");--> statement-breakpoint
CREATE INDEX "rapports_commerciaux_org_idx" ON "rapports_commerciaux" USING btree ("organization_id","semaine");--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "echanges_clients_fait_par_idx" ON "echanges_clients" USING btree ("organization_id","realisee_par","date_echange");--> statement-breakpoint
ALTER TABLE "actions_prospection" ADD CONSTRAINT "actions_prospection_canal" CHECK ("actions_prospection"."canal" in ('visite', 'appel', 'whatsapp', 'email', 'rendez_vous', 'demonstration', 'visite_chantier', 'salon'));--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_avec_qui" CHECK ("echanges_clients"."tiers_id" IS NOT NULL OR "echanges_clients"."repere_id" IS NOT NULL OR "echanges_clients"."projet_id" IS NOT NULL OR "echanges_clients"."interlocuteur" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "echanges_clients" ADD CONSTRAINT "echanges_clients_canal" CHECK ("echanges_clients"."canal" in ('visite', 'appel', 'whatsapp', 'email', 'rendez_vous', 'demonstration', 'visite_chantier', 'salon'));--> statement-breakpoint
ALTER TABLE "chantiers_reperes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "objectifs_commerciaux" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "parcours_integration" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "passations_chantier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rapports_commerciaux" ENABLE ROW LEVEL SECURITY;
