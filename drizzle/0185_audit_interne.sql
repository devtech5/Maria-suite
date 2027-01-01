CREATE TABLE "acces_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"ouvert" boolean NOT NULL,
	"decide_par_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "acces_audit_compte" UNIQUE("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "alertes_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"controle" text NOT NULL,
	"cible" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "audits_internes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"jour" date NOT NULL,
	"contenu" jsonb NOT NULL,
	"conclusion" text,
	"arrete_par_user_id" uuid,
	"arrete_par_nom" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "audits_internes_numero" UNIQUE("organization_id","numero")
);
--> statement-breakpoint
CREATE TABLE "corrections_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"sujet" text,
	"texte" text NOT NULL,
	"responsable_user_id" uuid,
	"echeance" date,
	"statut" text DEFAULT 'a_faire' NOT NULL,
	"reponse" text,
	"traitee_par_user_id" uuid,
	"traitee_le" timestamp with time zone,
	"cree_par_user_id" uuid,
	"rappele_pour" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "corrections_audit_numero" UNIQUE("organization_id","numero"),
	CONSTRAINT "corrections_audit_statut" CHECK ("corrections_audit"."statut" IN ('a_faire', 'faite', 'abandonnee')),
	CONSTRAINT "corrections_audit_abandon" CHECK ("corrections_audit"."statut" <> 'abandonnee' OR "corrections_audit"."reponse" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "declarations_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"point" text NOT NULL,
	"reponse" text NOT NULL,
	"precision" text,
	"verifie_le" date NOT NULL,
	"verifie_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "declarations_audit_point" UNIQUE("organization_id","point"),
	CONSTRAINT "declarations_audit_reponse" CHECK ("declarations_audit"."reponse" IN ('conforme', 'non_conforme', 'sans_objet')),
	CONSTRAINT "declarations_audit_motivee" CHECK ("declarations_audit"."reponse" = 'conforme' OR "declarations_audit"."precision" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "justifications_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"controle" text NOT NULL,
	"cible" text NOT NULL,
	"libelle" text NOT NULL,
	"motif" text NOT NULL,
	"justifie_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "justifications_audit_cible" UNIQUE("organization_id","controle","cible")
);
--> statement-breakpoint
ALTER TABLE "acces_audit" ADD CONSTRAINT "acces_audit_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acces_audit" ADD CONSTRAINT "acces_audit_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alertes_audit" ADD CONSTRAINT "alertes_audit_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audits_internes" ADD CONSTRAINT "audits_internes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audits_internes" ADD CONSTRAINT "audits_internes_arrete_par_user_id_users_id_fk" FOREIGN KEY ("arrete_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrections_audit" ADD CONSTRAINT "corrections_audit_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrections_audit" ADD CONSTRAINT "corrections_audit_responsable_user_id_users_id_fk" FOREIGN KEY ("responsable_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrections_audit" ADD CONSTRAINT "corrections_audit_traitee_par_user_id_users_id_fk" FOREIGN KEY ("traitee_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "corrections_audit" ADD CONSTRAINT "corrections_audit_cree_par_user_id_users_id_fk" FOREIGN KEY ("cree_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "declarations_audit" ADD CONSTRAINT "declarations_audit_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "declarations_audit" ADD CONSTRAINT "declarations_audit_verifie_par_user_id_users_id_fk" FOREIGN KEY ("verifie_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justifications_audit" ADD CONSTRAINT "justifications_audit_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "justifications_audit" ADD CONSTRAINT "justifications_audit_justifie_par_user_id_users_id_fk" FOREIGN KEY ("justifie_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "alertes_audit_unique" ON "alertes_audit" USING btree ("organization_id","controle","cible");--> statement-breakpoint
CREATE INDEX "audits_internes_jour_idx" ON "audits_internes" USING btree ("organization_id","jour");--> statement-breakpoint
CREATE INDEX "corrections_audit_responsable_idx" ON "corrections_audit" USING btree ("organization_id","responsable_user_id","statut");--> statement-breakpoint
ALTER TABLE "acces_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "alertes_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audits_internes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "corrections_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "declarations_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "justifications_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Un nouveau droit : tenir l'audit interne (1er janvier 2027). Les rôles FOURNIS
-- le tiennent du code (propriétaire, responsable informatique). Le rôle composé
-- de la PDG et la copie modifiée du responsable informatique le reçoivent ici.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('audit.consulter', 'audit', 'Tenir l''audit interne', 'Ce qui manque, est en retard ou ne concorde pas, avant un contrôle.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'audit.consulter'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|president directeur general|presidente directrice generale)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
