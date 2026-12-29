CREATE TABLE "budgets_departement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text,
	"service_id" uuid NOT NULL,
	"departement" text NOT NULL,
	"exercice" integer NOT NULL,
	"lignes" jsonb NOT NULL,
	"total" bigint NOT NULL,
	"note" text,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"prepare_par_user_id" uuid NOT NULL,
	"soumis_par_user_id" uuid,
	"soumis_le" timestamp with time zone,
	"direction_par_user_id" uuid,
	"direction_le" timestamp with time zone,
	"comptabilite_par_user_id" uuid,
	"comptabilite_le" timestamp with time zone,
	"motif" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "budgets_departement_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "budgets_departement_statut" CHECK ("budgets_departement"."statut" IN ('brouillon', 'soumis', 'valide_direction', 'valide', 'a_corriger', 'rejete')),
	CONSTRAINT "budgets_departement_total" CHECK ("budgets_departement"."total" >= 0),
	CONSTRAINT "budgets_departement_exercice" CHECK ("budgets_departement"."exercice" BETWEEN 2020 AND 2100),
	CONSTRAINT "budgets_departement_motive" CHECK ("budgets_departement"."statut" NOT IN ('a_corriger', 'rejete') OR "budgets_departement"."motif" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "etapes_budget" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"action" text NOT NULL,
	"user_id" uuid NOT NULL,
	"total" bigint NOT NULL,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "imputations_budget" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_id" uuid NOT NULL,
	"service_id" uuid,
	"poste" text NOT NULL,
	"impute_par_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "imputations_budget_source" CHECK ("imputations_budget"."source" IN ('bon_caisse', 'depense', 'avance_justifiee', 'facture_fournisseur'))
);
--> statement-breakpoint
ALTER TABLE "budgets_departement" ADD CONSTRAINT "budgets_departement_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets_departement" ADD CONSTRAINT "budgets_departement_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapes_budget" ADD CONSTRAINT "etapes_budget_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapes_budget" ADD CONSTRAINT "etapes_budget_budget_id_budgets_departement_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budgets_departement"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_budget" ADD CONSTRAINT "imputations_budget_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_budget" ADD CONSTRAINT "imputations_budget_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_departement_vivant" ON "budgets_departement" USING btree ("organization_id","service_id","exercice") WHERE "budgets_departement"."deleted_at" IS NULL AND "budgets_departement"."statut" <> 'rejete';--> statement-breakpoint
CREATE INDEX "budgets_departement_statut_idx" ON "budgets_departement" USING btree ("organization_id","statut");--> statement-breakpoint
CREATE INDEX "etapes_budget_idx" ON "etapes_budget" USING btree ("budget_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "imputations_budget_piece" ON "imputations_budget" USING btree ("organization_id","source","source_id");--> statement-breakpoint
ALTER TABLE "budgets_departement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "etapes_budget" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "imputations_budget" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Deux nouveaux droits : valider les budgets pour la direction, puis pour la
-- comptabilité (demande de la direction, 29 décembre 2026). Les rôles FOURNIS
-- les tiennent du code (propriétaire, responsable informatique, comptable).
-- Les rôles COMPOSÉS de la direction et de la finance, et les copies
-- modifiées des rôles fournis, les reçoivent ici. Préparer et consulter
-- s'ajoutent à tous les comptes par le code.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES
	('budgets.direction.valider', 'budgets', 'Valider les budgets pour la direction', 'Première validation des budgets des départements.'),
	('budgets.comptabilite.valider', 'budgets', 'Valider les budgets pour la comptabilité', 'Seconde validation, après la direction.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'budgets.direction.valider'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'budgets.comptabilite.valider'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(comptable|daf|raf|(responsable|directeur) administratif et financier|directeur financier|tresorier)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^(gerant|responsable_informatique)-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
