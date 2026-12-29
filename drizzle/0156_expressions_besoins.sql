CREATE TABLE "expressions_besoins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"objet" text NOT NULL,
	"demandeur_user_id" uuid NOT NULL,
	"demandeur_service" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "expressions_besoins_numero_unique" UNIQUE("organization_id","numero")
);
--> statement-breakpoint
CREATE TABLE "lignes_besoin" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"besoin_id" uuid NOT NULL,
	"rang" integer NOT NULL,
	"service_id" uuid NOT NULL,
	"designation" text NOT NULL,
	"quantite" integer NOT NULL,
	"motif" text,
	"urgence" text DEFAULT 'normale' NOT NULL,
	"statut" text DEFAULT 'a_traiter' NOT NULL,
	"reponse" text,
	"traite_par_user_id" uuid,
	"traite_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "lignes_besoin_rang_unique" UNIQUE("besoin_id","rang"),
	CONSTRAINT "lignes_besoin_statut" CHECK ("lignes_besoin"."statut" IN ('a_traiter', 'accepte', 'refuse', 'fourni', 'annule')),
	CONSTRAINT "lignes_besoin_urgence" CHECK ("lignes_besoin"."urgence" IN ('normale', 'haute', 'urgente')),
	CONSTRAINT "lignes_besoin_quantite" CHECK ("lignes_besoin"."quantite" > 0),
	CONSTRAINT "lignes_besoin_refus_motive" CHECK ("lignes_besoin"."statut" <> 'refuse' OR "lignes_besoin"."reponse" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "expressions_besoins" ADD CONSTRAINT "expressions_besoins_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expressions_besoins" ADD CONSTRAINT "expressions_besoins_demandeur_user_id_users_id_fk" FOREIGN KEY ("demandeur_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_besoin" ADD CONSTRAINT "lignes_besoin_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_besoin" ADD CONSTRAINT "lignes_besoin_besoin_id_expressions_besoins_id_fk" FOREIGN KEY ("besoin_id") REFERENCES "public"."expressions_besoins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_besoin" ADD CONSTRAINT "lignes_besoin_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_besoin" ADD CONSTRAINT "lignes_besoin_traite_par_user_id_users_id_fk" FOREIGN KEY ("traite_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expressions_besoins_demandeur_idx" ON "expressions_besoins" USING btree ("organization_id","demandeur_user_id","created_at");--> statement-breakpoint
CREATE INDEX "lignes_besoin_file_idx" ON "lignes_besoin" USING btree ("organization_id","service_id","statut");--> statement-breakpoint
ALTER TABLE "expressions_besoins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "lignes_besoin" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Nouveau droit « Superviser les besoins » (demande de la direction,
-- 29 décembre 2026). Les rôles FOURNIS le tiennent du code (propriétaire,
-- responsable informatique, gérant). Les rôles COMPOSÉS de la direction et les
-- copies modifiées des rôles fournis le reçoivent ici. Exprimer ses besoins
-- s'ajoute à tous les comptes par le code.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('besoins.superviser', 'besoins', 'Superviser les besoins', 'Voir les besoins de tous les départements et y répondre à leur place.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'besoins.superviser'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president|responsable informatique( et communication)?)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^(gerant|responsable_informatique)-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
