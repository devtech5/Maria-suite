CREATE TABLE "evenements_agenda" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"titre" text NOT NULL,
	"genre" text DEFAULT 'rendez_vous' NOT NULL,
	"mode" text DEFAULT 'sur_place' NOT NULL,
	"debut" timestamp with time zone NOT NULL,
	"fin" timestamp with time zone NOT NULL,
	"lieu" text,
	"lien" text,
	"participants" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"invites" text,
	"projet_id" uuid,
	"note" text,
	"confidentiel" boolean DEFAULT false NOT NULL,
	"urgent" boolean DEFAULT false NOT NULL,
	"statut" text DEFAULT 'prevu' NOT NULL,
	"deplace_par_id" uuid,
	"programme_id" uuid,
	"cle_programme" text,
	"cree_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "evenements_agenda_periode" CHECK ("evenements_agenda"."fin" > "evenements_agenda"."debut" AND "evenements_agenda"."fin" - "evenements_agenda"."debut" <= interval '31 days'),
	CONSTRAINT "evenements_agenda_genre" CHECK ("evenements_agenda"."genre" in ('rendez_vous', 'reunion', 'visite', 'deplacement', 'appel', 'dossiers', 'autre')),
	CONSTRAINT "evenements_agenda_mode" CHECK ("evenements_agenda"."mode" in ('sur_place', 'a_distance', 'hybride')),
	CONSTRAINT "evenements_agenda_statut" CHECK ("evenements_agenda"."statut" in ('prevu', 'a_replacer', 'annule'))
);
--> statement-breakpoint
CREATE TABLE "plannings_departement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text,
	"service_id" uuid NOT NULL,
	"departement" text NOT NULL,
	"titre" text NOT NULL,
	"debut" date NOT NULL,
	"fin" date NOT NULL,
	"projet_ids" uuid[] NOT NULL,
	"lignes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"prepare_par_user_id" uuid NOT NULL,
	"propose_par_user_id" uuid,
	"decide_par_user_id" uuid,
	"decide_le" timestamp with time zone,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plannings_departement_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "plannings_departement_statut" CHECK ("plannings_departement"."statut" in ('brouillon', 'propose', 'valide', 'a_corriger')),
	CONSTRAINT "plannings_departement_periode" CHECK ("plannings_departement"."fin" >= "plannings_departement"."debut"),
	CONSTRAINT "plannings_departement_projets" CHECK (cardinality("plannings_departement"."projet_ids") > 0),
	CONSTRAINT "plannings_departement_numerote" CHECK ("plannings_departement"."statut" = 'brouillon' OR "plannings_departement"."numero" IS NOT NULL),
	CONSTRAINT "plannings_departement_decision" CHECK ("plannings_departement"."statut" <> 'valide' OR ("plannings_departement"."decide_par_user_id" IS NOT NULL AND "plannings_departement"."decide_le" IS NOT NULL)),
	CONSTRAINT "plannings_departement_renvoi_motive" CHECK ("plannings_departement"."statut" <> 'a_corriger' OR "plannings_departement"."commentaire" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "programmes_agenda" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"nom" text NOT NULL,
	"portee" text DEFAULT 'direction' NOT NULL,
	"lignes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cree_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "programmes_agenda_portee" CHECK ("programmes_agenda"."portee" in ('direction', 'equipe'))
);
--> statement-breakpoint
CREATE TABLE "reglages_agenda" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"titulaire_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "reglages_agenda_org" UNIQUE("organization_id")
);
--> statement-breakpoint
CREATE TABLE "semaines_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"programme_id" uuid NOT NULL,
	"debut" date NOT NULL,
	"fin" date,
	"saisi_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "semaines_types_periode" CHECK ("semaines_types"."fin" IS NULL OR "semaines_types"."fin" >= "semaines_types"."debut")
);
--> statement-breakpoint
ALTER TABLE "taches" ADD COLUMN "heure_debut" text;--> statement-breakpoint
ALTER TABLE "taches" ADD COLUMN "heure_fin" text;--> statement-breakpoint
ALTER TABLE "evenements_agenda" ADD CONSTRAINT "evenements_agenda_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evenements_agenda" ADD CONSTRAINT "evenements_agenda_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evenements_agenda" ADD CONSTRAINT "evenements_agenda_programme_id_programmes_agenda_id_fk" FOREIGN KEY ("programme_id") REFERENCES "public"."programmes_agenda"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evenements_agenda" ADD CONSTRAINT "evenements_agenda_cree_par_user_id_users_id_fk" FOREIGN KEY ("cree_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plannings_departement" ADD CONSTRAINT "plannings_departement_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plannings_departement" ADD CONSTRAINT "plannings_departement_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programmes_agenda" ADD CONSTRAINT "programmes_agenda_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programmes_agenda" ADD CONSTRAINT "programmes_agenda_cree_par_user_id_users_id_fk" FOREIGN KEY ("cree_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglages_agenda" ADD CONSTRAINT "reglages_agenda_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglages_agenda" ADD CONSTRAINT "reglages_agenda_titulaire_user_id_users_id_fk" FOREIGN KEY ("titulaire_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semaines_types" ADD CONSTRAINT "semaines_types_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semaines_types" ADD CONSTRAINT "semaines_types_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semaines_types" ADD CONSTRAINT "semaines_types_programme_id_programmes_agenda_id_fk" FOREIGN KEY ("programme_id") REFERENCES "public"."programmes_agenda"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "semaines_types" ADD CONSTRAINT "semaines_types_saisi_par_user_id_users_id_fk" FOREIGN KEY ("saisi_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "evenements_agenda_programme_unique" ON "evenements_agenda" USING btree ("programme_id","cle_programme") WHERE "evenements_agenda"."cle_programme" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "evenements_agenda_periode_idx" ON "evenements_agenda" USING btree ("organization_id","debut","fin");--> statement-breakpoint
CREATE INDEX "plannings_departement_periode_idx" ON "plannings_departement" USING btree ("organization_id","statut","debut","fin");--> statement-breakpoint
CREATE INDEX "programmes_agenda_org_idx" ON "programmes_agenda" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "semaines_types_user_idx" ON "semaines_types" USING btree ("organization_id","user_id","debut");--> statement-breakpoint
ALTER TABLE "taches" ADD CONSTRAINT "taches_heures" CHECK (("taches"."heure_debut" IS NULL AND "taches"."heure_fin" IS NULL) OR ("taches"."heure_debut" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "taches"."heure_fin" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "taches"."heure_fin" > "taches"."heure_debut"));
--> statement-breakpoint
ALTER TABLE "evenements_agenda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plannings_departement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "programmes_agenda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reglages_agenda" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "semaines_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Deux droits nouveaux (demande de la direction, 29 décembre 2026). Les rôles
-- FOURNIS les tiennent du code. Les rôles COMPOSÉS et les copies modifiées des
-- rôles fournis les reçoivent ici. Lire le planning commun s'ajoute à tous les
-- comptes par le code. L'agenda va à la PDG et à l'assistance de direction.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES
	('planning.direction.gerer', 'planning', 'Tenir l''agenda de la Présidente', 'Poser et déplacer ses rendez-vous, appliquer les programmes de semaine, placer un imprévu en priorité.'),
	('planning.departement.valider', 'planning', 'Valider le planning des départements', 'Accepter ou renvoyer le planning qu''un département propose pour ses projets.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'planning.direction.gerer'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|(assistant|secretaire)e? (de |a )?(la )?(direction|presidente?|pdg)( generale)?)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'planning.departement.valider'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president|responsable informatique( et communication)?)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^(gerant|gerant_adjoint|responsable_informatique)-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
