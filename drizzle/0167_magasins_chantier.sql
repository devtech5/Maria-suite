CREATE TABLE "bons_magasin" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"sens" text NOT NULL,
	"nature" text NOT NULL,
	"site_id" uuid NOT NULL,
	"jour" date NOT NULL,
	"tiers_nom" text,
	"reference" text,
	"motif" text,
	"retour_prevu" date,
	"autre_site_id" uuid,
	"bon_origine_id" uuid,
	"statut" text DEFAULT 'a_accepter' NOT NULL,
	"etabli_par_user_id" uuid,
	"decide_par_user_id" uuid,
	"decide_le" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "bons_magasin_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "bons_magasin_statut" CHECK ("bons_magasin"."statut" in ('a_accepter', 'accepte', 'refuse', 'annule')),
	CONSTRAINT "bons_magasin_nature" CHECK (("bons_magasin"."sens" = 'entree' and "bons_magasin"."nature" in ('livraison', 'retour', 'transfert_recu', 'inventaire')) or ("bons_magasin"."sens" = 'sortie' and "bons_magasin"."nature" in ('chantier', 'pret', 'transfert', 'perte'))),
	CONSTRAINT "bons_magasin_transfert" CHECK (("bons_magasin"."nature" in ('transfert', 'transfert_recu')) = ("bons_magasin"."autre_site_id" is not null) and ("bons_magasin"."autre_site_id" is null or "bons_magasin"."autre_site_id" <> "bons_magasin"."site_id")),
	CONSTRAINT "bons_magasin_origine" CHECK (("bons_magasin"."nature" in ('retour', 'transfert_recu')) = ("bons_magasin"."bon_origine_id" is not null)),
	CONSTRAINT "bons_magasin_refus_motive" CHECK ("bons_magasin"."statut" <> 'refuse' or "bons_magasin"."decision_note" is not null)
);
--> statement-breakpoint
CREATE TABLE "lignes_bon_magasin" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"bon_id" uuid NOT NULL,
	"rang" integer NOT NULL,
	"article_id" uuid NOT NULL,
	"quantite" bigint NOT NULL,
	"quantite_acceptee" bigint,
	"etat" text,
	"observation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "lignes_bon_magasin_article_unique" UNIQUE("bon_id","article_id"),
	CONSTRAINT "lignes_bon_magasin_quantite" CHECK ("lignes_bon_magasin"."quantite" > 0 and ("lignes_bon_magasin"."quantite_acceptee" is null or ("lignes_bon_magasin"."quantite_acceptee" >= 0 and "lignes_bon_magasin"."quantite_acceptee" <= "lignes_bon_magasin"."quantite"))),
	CONSTRAINT "lignes_bon_magasin_etat" CHECK ("lignes_bon_magasin"."etat" is null or "lignes_bon_magasin"."etat" in ('bon', 'abime', 'hors_service'))
);
--> statement-breakpoint
CREATE TABLE "magasiniers_site" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"site_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"affecte_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sites_projet" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"nom" text NOT NULL,
	"localite" text,
	"depot_id" uuid NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "sites_projet_depot_unique" UNIQUE("depot_id")
);
--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "materiel" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bons_magasin" ADD CONSTRAINT "bons_magasin_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bons_magasin" ADD CONSTRAINT "bons_magasin_site_id_sites_projet_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites_projet"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bons_magasin" ADD CONSTRAINT "bons_magasin_autre_site_id_sites_projet_id_fk" FOREIGN KEY ("autre_site_id") REFERENCES "public"."sites_projet"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bons_magasin" ADD CONSTRAINT "bons_magasin_bon_origine_id_bons_magasin_id_fk" FOREIGN KEY ("bon_origine_id") REFERENCES "public"."bons_magasin"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bons_magasin" ADD CONSTRAINT "bons_magasin_etabli_par_user_id_users_id_fk" FOREIGN KEY ("etabli_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bons_magasin" ADD CONSTRAINT "bons_magasin_decide_par_user_id_users_id_fk" FOREIGN KEY ("decide_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_bon_magasin" ADD CONSTRAINT "lignes_bon_magasin_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_bon_magasin" ADD CONSTRAINT "lignes_bon_magasin_bon_id_bons_magasin_id_fk" FOREIGN KEY ("bon_id") REFERENCES "public"."bons_magasin"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_bon_magasin" ADD CONSTRAINT "lignes_bon_magasin_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magasiniers_site" ADD CONSTRAINT "magasiniers_site_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magasiniers_site" ADD CONSTRAINT "magasiniers_site_site_id_sites_projet_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites_projet"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magasiniers_site" ADD CONSTRAINT "magasiniers_site_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magasiniers_site" ADD CONSTRAINT "magasiniers_site_affecte_par_user_id_users_id_fk" FOREIGN KEY ("affecte_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites_projet" ADD CONSTRAINT "sites_projet_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites_projet" ADD CONSTRAINT "sites_projet_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites_projet" ADD CONSTRAINT "sites_projet_depot_id_depots_id_fk" FOREIGN KEY ("depot_id") REFERENCES "public"."depots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bons_magasin_site_idx" ON "bons_magasin" USING btree ("organization_id","site_id","statut","jour");--> statement-breakpoint
CREATE INDEX "bons_magasin_origine_idx" ON "bons_magasin" USING btree ("bon_origine_id");--> statement-breakpoint
CREATE INDEX "lignes_bon_magasin_article_idx" ON "lignes_bon_magasin" USING btree ("organization_id","article_id");--> statement-breakpoint
CREATE UNIQUE INDEX "magasiniers_site_unique" ON "magasiniers_site" USING btree ("site_id","user_id") WHERE "magasiniers_site"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "magasiniers_site_user_idx" ON "magasiniers_site" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "sites_projet_projet_idx" ON "sites_projet" USING btree ("organization_id","projet_id");--> statement-breakpoint
ALTER TABLE "sites_projet" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "magasiniers_site" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bons_magasin" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "lignes_bon_magasin" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Droit « Superviser les magasins de chantier » (demande de la direction,
-- 29 décembre 2026). Les rôles FOURNIS le tiennent du code. Les rôles COMPOSÉS
-- de la direction et les copies modifiées des rôles fournis le reçoivent ici.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('magasin.superviser', 'magasin', 'Superviser les magasins de chantier', 'Voir tous les magasins, ouvrir les sites, affecter les magasiniers, accepter ou annuler les bons de tous les chantiers.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'magasin.superviser'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president|responsable informatique( et communication)?)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^(gerant|gerant_adjoint|logistique|responsable_informatique)-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
