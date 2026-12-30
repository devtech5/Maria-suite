CREATE TABLE "cabinets_consultants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"tiers_id" uuid NOT NULL,
	"domaine" text NOT NULL,
	"objet" text,
	"suivi_par_user_id" uuid,
	"contrat_reference" text,
	"contrat_debut" date,
	"contrat_fin" date,
	"honoraires" bigint,
	"periodicite" text,
	"actif" boolean DEFAULT true NOT NULL,
	"notes" text,
	"rappele_pour" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "cabinets_consultants_honoraires" CHECK ("cabinets_consultants"."honoraires" IS NULL OR ("cabinets_consultants"."honoraires" >= 0 AND "cabinets_consultants"."periodicite" IS NOT NULL)),
	CONSTRAINT "cabinets_consultants_contrat" CHECK ("cabinets_consultants"."contrat_debut" IS NULL OR "cabinets_consultants"."contrat_fin" IS NULL OR "cabinets_consultants"."contrat_fin" >= "cabinets_consultants"."contrat_debut")
);
--> statement-breakpoint
CREATE TABLE "missions_consultants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"cabinet_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"objet" text NOT NULL,
	"description" text,
	"debut" date,
	"echeance" date,
	"statut" text DEFAULT 'prevue' NOT NULL,
	"motif_annulation" text,
	"rappele_pour" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "missions_consultants_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "missions_consultants_statut" CHECK ("missions_consultants"."statut" IN ('prevue', 'en_cours', 'terminee', 'annulee')),
	CONSTRAINT "missions_consultants_annulee" CHECK ("missions_consultants"."statut" <> 'annulee' OR "missions_consultants"."motif_annulation" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "pieces_consultants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"cabinet_id" uuid NOT NULL,
	"mission_id" uuid,
	"genre" text NOT NULL,
	"nom" text NOT NULL,
	"recue_le" date NOT NULL,
	"chemin" text NOT NULL,
	"nom_fichier" text NOT NULL,
	"type_mime" text NOT NULL,
	"taille_octets" bigint NOT NULL,
	"depose_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recommandations_consultants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"cabinet_id" uuid NOT NULL,
	"mission_id" uuid,
	"texte" text NOT NULL,
	"priorite" text DEFAULT 'normale' NOT NULL,
	"echeance" date,
	"responsable_user_id" uuid,
	"statut" text DEFAULT 'a_faire' NOT NULL,
	"reponse" text,
	"traitee_par_user_id" uuid,
	"traitee_le" timestamp with time zone,
	"rappele_pour" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "recommandations_consultants_statut" CHECK ("recommandations_consultants"."statut" IN ('a_faire', 'faite', 'ecartee')),
	CONSTRAINT "recommandations_consultants_ecartee" CHECK ("recommandations_consultants"."statut" <> 'ecartee' OR "recommandations_consultants"."reponse" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "rencontres_consultants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"cabinet_id" uuid NOT NULL,
	"mission_id" uuid,
	"genre" text NOT NULL,
	"jour" date NOT NULL,
	"participants" text,
	"compte_rendu" text,
	"saisi_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cabinets_consultants" ADD CONSTRAINT "cabinets_consultants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cabinets_consultants" ADD CONSTRAINT "cabinets_consultants_tiers_id_tiers_id_fk" FOREIGN KEY ("tiers_id") REFERENCES "public"."tiers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cabinets_consultants" ADD CONSTRAINT "cabinets_consultants_suivi_par_user_id_users_id_fk" FOREIGN KEY ("suivi_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missions_consultants" ADD CONSTRAINT "missions_consultants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missions_consultants" ADD CONSTRAINT "missions_consultants_cabinet_id_cabinets_consultants_id_fk" FOREIGN KEY ("cabinet_id") REFERENCES "public"."cabinets_consultants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_consultants" ADD CONSTRAINT "pieces_consultants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_consultants" ADD CONSTRAINT "pieces_consultants_cabinet_id_cabinets_consultants_id_fk" FOREIGN KEY ("cabinet_id") REFERENCES "public"."cabinets_consultants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_consultants" ADD CONSTRAINT "pieces_consultants_mission_id_missions_consultants_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions_consultants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_consultants" ADD CONSTRAINT "pieces_consultants_depose_par_user_id_users_id_fk" FOREIGN KEY ("depose_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommandations_consultants" ADD CONSTRAINT "recommandations_consultants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommandations_consultants" ADD CONSTRAINT "recommandations_consultants_cabinet_id_cabinets_consultants_id_fk" FOREIGN KEY ("cabinet_id") REFERENCES "public"."cabinets_consultants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommandations_consultants" ADD CONSTRAINT "recommandations_consultants_mission_id_missions_consultants_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions_consultants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommandations_consultants" ADD CONSTRAINT "recommandations_consultants_responsable_user_id_users_id_fk" FOREIGN KEY ("responsable_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommandations_consultants" ADD CONSTRAINT "recommandations_consultants_traitee_par_user_id_users_id_fk" FOREIGN KEY ("traitee_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rencontres_consultants" ADD CONSTRAINT "rencontres_consultants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rencontres_consultants" ADD CONSTRAINT "rencontres_consultants_cabinet_id_cabinets_consultants_id_fk" FOREIGN KEY ("cabinet_id") REFERENCES "public"."cabinets_consultants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rencontres_consultants" ADD CONSTRAINT "rencontres_consultants_mission_id_missions_consultants_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions_consultants"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rencontres_consultants" ADD CONSTRAINT "rencontres_consultants_saisi_par_user_id_users_id_fk" FOREIGN KEY ("saisi_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cabinets_consultants_tiers_unique" ON "cabinets_consultants" USING btree ("organization_id","tiers_id") WHERE "cabinets_consultants"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "missions_consultants_cabinet_idx" ON "missions_consultants" USING btree ("organization_id","cabinet_id");--> statement-breakpoint
CREATE INDEX "pieces_consultants_cabinet_idx" ON "pieces_consultants" USING btree ("organization_id","cabinet_id","recue_le");--> statement-breakpoint
CREATE INDEX "recommandations_consultants_cabinet_idx" ON "recommandations_consultants" USING btree ("organization_id","cabinet_id","statut");--> statement-breakpoint
CREATE INDEX "recommandations_consultants_responsable_idx" ON "recommandations_consultants" USING btree ("organization_id","responsable_user_id","statut");--> statement-breakpoint
CREATE INDEX "rencontres_consultants_cabinet_idx" ON "rencontres_consultants" USING btree ("organization_id","cabinet_id","jour");--> statement-breakpoint
ALTER TABLE "cabinets_consultants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "missions_consultants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rencontres_consultants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "recommandations_consultants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pieces_consultants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Droits des cabinets consultants (demande de la direction, 30 décembre 2026).
-- Les rôles FOURNIS les tiennent du code. Les rôles COMPOSÉS de la direction,
-- les copies modifiées et l'assistant(e) les reçoivent ici.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES
	('consultants.consulter', 'consultants', 'Consulter les cabinets consultants', 'Voir les cabinets qui suivent l''entreprise, leurs missions, leurs rapports et leurs recommandations. Ni les contrats, ni les honoraires.'),
	('consultants.gerer', 'consultants', 'Gérer les cabinets consultants', 'Inscrire un cabinet, tenir son contrat et ses honoraires, lui confier une mission, déposer ses rapports, distribuer ses recommandations.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES ('consultants.consulter'), ('consultants.gerer')) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president|responsable informatique( et communication)?)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^(gerant|comptable|responsable_informatique)-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'consultants.consulter'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		r.key ~ '^(poste-)?assistant(-de-direction)?(-modifie(-[0-9]+)?)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) IN (lower('Assistant(e)'), lower('Assistant(e) de direction')))
	)
ON CONFLICT DO NOTHING;
