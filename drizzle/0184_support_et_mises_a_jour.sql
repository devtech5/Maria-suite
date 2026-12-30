CREATE TABLE "installations_clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"nom" text NOT NULL,
	"cle_hash" text NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"version_client" text,
	"vue_le" timestamp with time zone,
	"mise_a_jour_demandee_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "installations_clientes_cle_unique" UNIQUE("cle_hash")
);
--> statement-breakpoint
CREATE TABLE "liaisons_support" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"version_editeur" text,
	"echange_le" timestamp with time zone,
	"erreur" text,
	"demandee_pour" text,
	"annoncee_pour" text
);
--> statement-breakpoint
CREATE TABLE "retours_support" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"installation_id" uuid,
	"auteur_user_id" uuid,
	"nature" text NOT NULL,
	"titre" text NOT NULL,
	"description" text NOT NULL,
	"ecran" text,
	"version_application" text,
	"statut" text DEFAULT 'nouveau' NOT NULL,
	"reponse" text,
	"traite_par_user_id" uuid,
	"traite_le" timestamp with time zone,
	"transmis_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "retours_support_nature" CHECK ("retours_support"."nature" IN ('probleme', 'idee', 'question')),
	CONSTRAINT "retours_support_statut" CHECK ("retours_support"."statut" IN ('nouveau', 'etudie', 'prevu', 'regle', 'refuse')),
	CONSTRAINT "retours_support_origine" CHECK (("retours_support"."installation_id" IS NULL) <> ("retours_support"."auteur_user_id" IS NULL)),
	CONSTRAINT "retours_support_refus_motive" CHECK ("retours_support"."statut" <> 'refuse' OR "retours_support"."reponse" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "version_vue" text;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "mode_mise_a_jour" text;--> statement-breakpoint
ALTER TABLE "installations_clientes" ADD CONSTRAINT "installations_clientes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liaisons_support" ADD CONSTRAINT "liaisons_support_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retours_support" ADD CONSTRAINT "retours_support_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retours_support" ADD CONSTRAINT "retours_support_installation_id_installations_clientes_id_fk" FOREIGN KEY ("installation_id") REFERENCES "public"."installations_clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retours_support" ADD CONSTRAINT "retours_support_auteur_user_id_users_id_fk" FOREIGN KEY ("auteur_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retours_support" ADD CONSTRAINT "retours_support_traite_par_user_id_users_id_fk" FOREIGN KEY ("traite_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "installations_clientes_org_idx" ON "installations_clientes" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "retours_support_liste_idx" ON "retours_support" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "retours_support_installation_idx" ON "retours_support" USING btree ("installation_id","updated_at");--> statement-breakpoint
ALTER TABLE "installations_clientes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "retours_support" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "liaisons_support" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Nouveau droit « Traiter les retours de l'entreprise ». Les rôles FOURNIS le
-- tiennent du code. Le poste de responsable informatique et la copie modifiée
-- de son rôle le reçoivent ici. Écrire au support s'ajoute à tous par le code.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('support.traiter', 'support', 'Traiter les retours de l''entreprise', 'Lire les retours de tous les comptes de l''entreprise et y répondre.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'support.traiter'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g') ~ '^(poste )?responsable informatique( et communication)?( modifie( [0-9]+)?)?$'
ON CONFLICT DO NOTHING;
