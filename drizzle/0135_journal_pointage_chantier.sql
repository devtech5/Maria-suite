-- Journal de chantier quotidien (validé par le conducteur de travaux), photos du
-- jour, et pointage arrivée/départ des intervenants sur un chantier. Pointages
-- et bons de paiement gagnent le projet (chantier) pour le bilan versé / reste dû.
CREATE TABLE "journaux_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"jour" date NOT NULL,
	"meteo" text,
	"arret_intemperies" boolean DEFAULT false NOT NULL,
	"effectif_ouvriers" integer DEFAULT 0 NOT NULL,
	"effectif_encadrement" integer DEFAULT 0 NOT NULL,
	"effectif_sous_traitants" integer DEFAULT 0 NOT NULL,
	"travaux_realises" text,
	"avancement" integer,
	"epi_conformes" boolean,
	"securite" text,
	"materiels" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"incidents" text,
	"decisions" text,
	"observations" text,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"redige_par_user_id" uuid,
	"soumis_le" timestamp with time zone,
	"valide_par_user_id" uuid,
	"valide_le" timestamp with time zone,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "journaux_chantier_statut" CHECK ("journaux_chantier"."statut" in ('brouillon', 'soumis', 'valide', 'a_reprendre')),
	CONSTRAINT "journaux_chantier_meteo" CHECK ("journaux_chantier"."meteo" IS NULL OR "journaux_chantier"."meteo" in ('ensoleille', 'nuageux', 'pluie', 'orage', 'vent')),
	CONSTRAINT "journaux_chantier_avancement" CHECK ("journaux_chantier"."avancement" IS NULL OR "journaux_chantier"."avancement" BETWEEN 0 AND 100),
	CONSTRAINT "journaux_chantier_effectifs" CHECK ("journaux_chantier"."effectif_ouvriers" BETWEEN 0 AND 10000 AND "journaux_chantier"."effectif_encadrement" BETWEEN 0 AND 10000 AND "journaux_chantier"."effectif_sous_traitants" BETWEEN 0 AND 10000),
	CONSTRAINT "journaux_chantier_renvoi_motive" CHECK ("journaux_chantier"."statut" <> 'a_reprendre' OR "journaux_chantier"."commentaire" IS NOT NULL),
	CONSTRAINT "journaux_chantier_validation" CHECK ("journaux_chantier"."statut" <> 'valide' OR ("journaux_chantier"."valide_par_user_id" IS NOT NULL AND "journaux_chantier"."valide_le" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "photos_journal_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"journal_id" uuid NOT NULL,
	"chemin" text NOT NULL,
	"nom_fichier" text NOT NULL,
	"type_mime" text NOT NULL,
	"taille_octets" bigint NOT NULL,
	"legende" text,
	"depose_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "presences_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"worker_id" uuid NOT NULL,
	"jour" date NOT NULL,
	"arrivee" timestamp with time zone NOT NULL,
	"depart" timestamp with time zone,
	"fraction" integer,
	"pointage_id" uuid,
	"saisi_par_user_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "presences_chantier_ordre" CHECK ("presences_chantier"."depart" IS NULL OR "presences_chantier"."depart" >= "presences_chantier"."arrivee"),
	CONSTRAINT "presences_chantier_fraction" CHECK ("presences_chantier"."fraction" IS NULL OR "presences_chantier"."fraction" BETWEEN 0 AND 1000)
);
--> statement-breakpoint
ALTER TABLE "bons_paiement" ADD COLUMN "projet_id" uuid;--> statement-breakpoint
ALTER TABLE "bons_paiement" ADD COLUMN "avance" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pointages" ADD COLUMN "projet_id" uuid;--> statement-breakpoint
ALTER TABLE "journaux_chantier" ADD CONSTRAINT "journaux_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journaux_chantier" ADD CONSTRAINT "journaux_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journaux_chantier" ADD CONSTRAINT "journaux_chantier_redige_par_user_id_users_id_fk" FOREIGN KEY ("redige_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journaux_chantier" ADD CONSTRAINT "journaux_chantier_valide_par_user_id_users_id_fk" FOREIGN KEY ("valide_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos_journal_chantier" ADD CONSTRAINT "photos_journal_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos_journal_chantier" ADD CONSTRAINT "photos_journal_chantier_journal_id_journaux_chantier_id_fk" FOREIGN KEY ("journal_id") REFERENCES "public"."journaux_chantier"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos_journal_chantier" ADD CONSTRAINT "photos_journal_chantier_depose_par_user_id_users_id_fk" FOREIGN KEY ("depose_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences_chantier" ADD CONSTRAINT "presences_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences_chantier" ADD CONSTRAINT "presences_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences_chantier" ADD CONSTRAINT "presences_chantier_worker_id_workers_id_fk" FOREIGN KEY ("worker_id") REFERENCES "public"."workers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences_chantier" ADD CONSTRAINT "presences_chantier_pointage_id_pointages_id_fk" FOREIGN KEY ("pointage_id") REFERENCES "public"."pointages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "presences_chantier" ADD CONSTRAINT "presences_chantier_saisi_par_user_id_users_id_fk" FOREIGN KEY ("saisi_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "journaux_chantier_jour_unique" ON "journaux_chantier" USING btree ("projet_id","jour") WHERE "journaux_chantier"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "journaux_chantier_projet_idx" ON "journaux_chantier" USING btree ("organization_id","projet_id","jour");--> statement-breakpoint
CREATE UNIQUE INDEX "photos_journal_chantier_chemin_unique" ON "photos_journal_chantier" USING btree ("organization_id","chemin");--> statement-breakpoint
CREATE INDEX "photos_journal_chantier_journal_idx" ON "photos_journal_chantier" USING btree ("journal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "presences_chantier_jour_unique" ON "presences_chantier" USING btree ("projet_id","worker_id","jour") WHERE "presences_chantier"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "presences_chantier_projet_idx" ON "presences_chantier" USING btree ("organization_id","projet_id","jour");--> statement-breakpoint
ALTER TABLE "bons_paiement" ADD CONSTRAINT "bons_paiement_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pointages" ADD CONSTRAINT "pointages_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bons_paiement_projet_idx" ON "bons_paiement" USING btree ("organization_id","projet_id");--> statement-breakpoint
CREATE INDEX "pointages_projet_idx" ON "pointages" USING btree ("organization_id","projet_id");--> statement-breakpoint
ALTER TABLE "journaux_chantier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "photos_journal_chantier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "presences_chantier" ENABLE ROW LEVEL SECURITY;
