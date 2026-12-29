CREATE TABLE "photos_visite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"rapport_id" uuid NOT NULL,
	"chemin" text NOT NULL,
	"taille_octets" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rapports_visite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text,
	"modele" text NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"site" text NOT NULL,
	"lieu" text,
	"objet" text NOT NULL,
	"jour" date NOT NULL,
	"maitre_ouvrage" text,
	"contact" text,
	"projet_id" uuid,
	"repere_id" uuid,
	"latitude_micro" integer,
	"longitude_micro" integer,
	"precision_m" integer,
	"contenu" jsonb NOT NULL,
	"pieces" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"avis" text,
	"conclusion" text,
	"recommandations" boolean DEFAULT false NOT NULL,
	"redige_par_user_id" uuid,
	"appareil" uuid,
	"transmis_le" timestamp with time zone,
	"relu_par_user_id" uuid,
	"relu_le" timestamp with time zone,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rapports_visite_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "rapports_visite_modele" CHECK ("rapports_visite"."modele" in ('court', 'complet')),
	CONSTRAINT "rapports_visite_statut" CHECK ("rapports_visite"."statut" in ('brouillon', 'transmis', 'a_corriger', 'valide')),
	CONSTRAINT "rapports_visite_objet" CHECK ("rapports_visite"."objet" in ('expertise', 'terrain', 'suivi', 'autre')),
	CONSTRAINT "rapports_visite_avis" CHECK ("rapports_visite"."avis" is null or "rapports_visite"."avis" in ('favorable', 'sous_reserve', 'defavorable')),
	CONSTRAINT "rapports_visite_numerote" CHECK ("rapports_visite"."statut" = 'brouillon' or ("rapports_visite"."numero" is not null and "rapports_visite"."transmis_le" is not null)),
	CONSTRAINT "rapports_visite_renvoi_motive" CHECK ("rapports_visite"."statut" <> 'a_corriger' or "rapports_visite"."commentaire" is not null)
);
--> statement-breakpoint
ALTER TABLE "photos_visite" ADD CONSTRAINT "photos_visite_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photos_visite" ADD CONSTRAINT "photos_visite_rapport_id_rapports_visite_id_fk" FOREIGN KEY ("rapport_id") REFERENCES "public"."rapports_visite"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_visite" ADD CONSTRAINT "rapports_visite_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_visite" ADD CONSTRAINT "rapports_visite_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_visite" ADD CONSTRAINT "rapports_visite_repere_id_chantiers_reperes_id_fk" FOREIGN KEY ("repere_id") REFERENCES "public"."chantiers_reperes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_visite" ADD CONSTRAINT "rapports_visite_redige_par_user_id_users_id_fk" FOREIGN KEY ("redige_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_visite" ADD CONSTRAINT "rapports_visite_relu_par_user_id_users_id_fk" FOREIGN KEY ("relu_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "photos_visite_chemin_unique" ON "photos_visite" USING btree ("organization_id","chemin");--> statement-breakpoint
CREATE INDEX "photos_visite_rapport_idx" ON "photos_visite" USING btree ("rapport_id");--> statement-breakpoint
CREATE INDEX "rapports_visite_org_idx" ON "rapports_visite" USING btree ("organization_id","statut","jour");--> statement-breakpoint
CREATE INDEX "rapports_visite_projet_idx" ON "rapports_visite" USING btree ("projet_id");--> statement-breakpoint
ALTER TABLE "rapports_visite" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "photos_visite" ENABLE ROW LEVEL SECURITY;
