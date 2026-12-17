CREATE TABLE "rapports_journaliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text,
	"user_id" uuid NOT NULL,
	"employee_id" uuid,
	"jour" date NOT NULL,
	"lignes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"minutes" integer DEFAULT 0 NOT NULL,
	"difficultes" text,
	"prevu_demain" text,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"soumis_le" timestamp with time zone,
	"examine_par_user_id" uuid,
	"examine_le" timestamp with time zone,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rapports_journaliers_statut" CHECK ("rapports_journaliers"."statut" in ('brouillon', 'soumis', 'valide', 'a_reprendre')),
	CONSTRAINT "rapports_journaliers_minutes" CHECK ("rapports_journaliers"."minutes" BETWEEN 0 AND 1440),
	CONSTRAINT "rapports_journaliers_soumis_numerote" CHECK ("rapports_journaliers"."statut" = 'brouillon' OR ("rapports_journaliers"."numero" IS NOT NULL AND "rapports_journaliers"."soumis_le" IS NOT NULL)),
	CONSTRAINT "rapports_journaliers_renvoi_motive" CHECK ("rapports_journaliers"."statut" <> 'a_reprendre' OR "rapports_journaliers"."commentaire" IS NOT NULL),
	CONSTRAINT "rapports_journaliers_validation" CHECK ("rapports_journaliers"."statut" <> 'valide' OR ("rapports_journaliers"."examine_par_user_id" IS NOT NULL AND "rapports_journaliers"."examine_le" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "rapports_journaliers_rappels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"jour" date NOT NULL,
	"genre" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rapports_journaliers_rappels_unique" UNIQUE("organization_id","user_id","jour","genre"),
	CONSTRAINT "rapports_journaliers_rappels_genre" CHECK ("rapports_journaliers_rappels"."genre" in ('rappel', 'semaine'))
);
--> statement-breakpoint
ALTER TABLE "rapports_journaliers" ADD CONSTRAINT "rapports_journaliers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_journaliers" ADD CONSTRAINT "rapports_journaliers_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_journaliers_rappels" ADD CONSTRAINT "rapports_journaliers_rappels_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rapports_journaliers_jour_unique" ON "rapports_journaliers" USING btree ("organization_id","user_id","jour") WHERE "rapports_journaliers"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "rapports_journaliers_numero_unique" ON "rapports_journaliers" USING btree ("organization_id","numero") WHERE "rapports_journaliers"."numero" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "rapports_journaliers_jour_idx" ON "rapports_journaliers" USING btree ("organization_id","jour");--> statement-breakpoint
ALTER TABLE "rapports_journaliers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rapports_journaliers_rappels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Nouveau droit « Suivre les rapports journaliers ». Les rôles FOURNIS le
-- tiennent du code ; une copie modifiée du gérant, du gérant adjoint ou du
-- responsable RH le reçoit ici. Le catalogue est recopié au démarrage : la
-- ligne est posée d'avance pour que la clé étrangère tienne.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('taches.rapport.suivre', 'taches', 'Suivre les rapports journaliers', 'Voir les rapports journaliers de tous les collaborateurs, les valider, imprimer les récaps.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'taches.rapport.suivre'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND r.key ~ '^(gerant|gerant_adjoint|responsable_rh)-modifie(-[0-9]+)?$'
ON CONFLICT DO NOTHING;
