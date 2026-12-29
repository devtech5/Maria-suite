CREATE TABLE "bilans_reference" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"exercice" integer NOT NULL,
	"valeurs" jsonb NOT NULL,
	"source" text,
	"saisi_par_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "bilans_reference_exercice" UNIQUE("organization_id","exercice"),
	CONSTRAINT "bilans_reference_annee" CHECK ("bilans_reference"."exercice" BETWEEN 2020 AND 2100)
);
--> statement-breakpoint
ALTER TABLE "bilans_reference" ADD CONSTRAINT "bilans_reference_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bilans_reference" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Un nouveau droit : consulter le bilan général, pour la PDG et ses associés
-- (29 décembre 2026). Les rôles FOURNIS le tiennent du code (propriétaire,
-- responsable informatique, associé). Les rôles COMPOSÉS de la direction et la
-- copie modifiée du responsable informatique le reçoivent ici. Pas le gérant.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('bilan.consulter', 'bilan', 'Consulter le bilan général', 'Vue d''ensemble de l''entreprise, comparée au point précédent.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'bilan.consulter'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
