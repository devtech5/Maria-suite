CREATE TABLE "evaluations_collaborateurs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"employee_id" uuid NOT NULL,
	"user_id" uuid,
	"periode_debut" date NOT NULL,
	"periode_fin" date NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"calcule_au" date NOT NULL,
	"taches_detail" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"taches_comptees" integer DEFAULT 0 NOT NULL,
	"taches_terminees" integer DEFAULT 0 NOT NULL,
	"taches_a_temps" integer DEFAULT 0 NOT NULL,
	"taux_realisation" integer DEFAULT 0 NOT NULL,
	"taux_ponctualite" integer,
	"note_taches" integer,
	"note_appreciation" integer,
	"note_finale" integer,
	"commentaire" text,
	"evalue_par_user_id" uuid NOT NULL,
	"publiee_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "evaluations_collaborateurs_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "evaluations_collaborateurs_statut" CHECK ("evaluations_collaborateurs"."statut" in ('brouillon', 'publiee')),
	CONSTRAINT "evaluations_collaborateurs_periode" CHECK ("evaluations_collaborateurs"."periode_debut" <= "evaluations_collaborateurs"."periode_fin"),
	CONSTRAINT "evaluations_collaborateurs_taux" CHECK ("evaluations_collaborateurs"."taux_realisation" BETWEEN 0 AND 100 AND ("evaluations_collaborateurs"."taux_ponctualite" IS NULL OR "evaluations_collaborateurs"."taux_ponctualite" BETWEEN 0 AND 100)),
	CONSTRAINT "evaluations_collaborateurs_notes" CHECK (("evaluations_collaborateurs"."note_taches" IS NULL OR "evaluations_collaborateurs"."note_taches" BETWEEN 0 AND 200) AND ("evaluations_collaborateurs"."note_appreciation" IS NULL OR "evaluations_collaborateurs"."note_appreciation" BETWEEN 0 AND 200) AND ("evaluations_collaborateurs"."note_finale" IS NULL OR "evaluations_collaborateurs"."note_finale" BETWEEN 0 AND 200)),
	CONSTRAINT "evaluations_collaborateurs_publiee_datee" CHECK ("evaluations_collaborateurs"."statut" <> 'publiee' OR "evaluations_collaborateurs"."publiee_le" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "evaluations_collaborateurs" ADD CONSTRAINT "evaluations_collaborateurs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations_collaborateurs" ADD CONSTRAINT "evaluations_collaborateurs_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evaluations_collaborateurs_employe_idx" ON "evaluations_collaborateurs" USING btree ("organization_id","employee_id","periode_debut");--> statement-breakpoint
CREATE INDEX "evaluations_collaborateurs_compte_idx" ON "evaluations_collaborateurs" USING btree ("organization_id","user_id");--> statement-breakpoint
ALTER TABLE "evaluations_collaborateurs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Nouveau droit « Évaluer les collaborateurs » (demande de la direction,
-- 18 décembre 2026). Les rôles FOURNIS le tiennent du code (propriétaire,
-- responsable informatique, gérant). Les rôles COMPOSÉS de la PDG, de la
-- direction et du responsable informatique (et communication), et les copies
-- modifiées du gérant, le reçoivent ici. Le catalogue est recopié au
-- démarrage : la ligne est posée d'avance pour que la clé étrangère tienne.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('taches.evaluer', 'taches', 'Évaluer les collaborateurs', 'Classement des collaborateurs sur leurs tâches fixées, évaluation en pourcentage et sur 20, publication.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'taches.evaluer'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president|responsable informatique( et communication)?)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^(gerant|responsable_informatique)-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
