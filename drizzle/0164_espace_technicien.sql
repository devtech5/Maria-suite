CREATE TABLE "controles_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"nature" text NOT NULL,
	"jour" date NOT NULL,
	"ouvrage" text NOT NULL,
	"points" jsonb NOT NULL,
	"observations" text,
	"presents" text,
	"controle_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "controles_chantier_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "controles_chantier_nature" CHECK ("controles_chantier"."nature" in ('qualite', 'securite', 'reception'))
);
--> statement-breakpoint
CREATE TABLE "plans_travail" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"debut" date NOT NULL,
	"objectifs" text,
	"contraintes" text,
	"avis" text,
	"etapes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"materiel" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"pret_le" timestamp with time zone,
	"pret_par_user_id" uuid,
	"cree_par" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plans_travail_projet_unique" UNIQUE("projet_id"),
	CONSTRAINT "plans_travail_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "plans_travail_avis" CHECK ("plans_travail"."avis" is null or "plans_travail"."avis" in ('favorable', 'sous_conditions', 'defavorable'))
);
--> statement-breakpoint
CREATE TABLE "rapports_hebdo_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"numero" text,
	"semaine" date NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"chiffres" jsonb,
	"bilan" text,
	"difficultes" text,
	"besoins" text,
	"semaine_prochaine" text,
	"redige_par_user_id" uuid,
	"transmis_le" timestamp with time zone,
	"vu_le" timestamp with time zone,
	"vu_par_user_id" uuid,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rapports_hebdo_chantier_semaine_unique" UNIQUE("projet_id","semaine"),
	CONSTRAINT "rapports_hebdo_chantier_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "rapports_hebdo_chantier_statut" CHECK ("rapports_hebdo_chantier"."statut" in ('brouillon', 'transmis', 'vu')),
	CONSTRAINT "rapports_hebdo_chantier_lundi" CHECK (extract(isodow from "rapports_hebdo_chantier"."semaine") = 1),
	CONSTRAINT "rapports_hebdo_chantier_fige" CHECK ("rapports_hebdo_chantier"."statut" = 'brouillon' or ("rapports_hebdo_chantier"."numero" is not null and "rapports_hebdo_chantier"."chiffres" is not null))
);
--> statement-breakpoint
CREATE TABLE "reserves_chantier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"controle_id" uuid NOT NULL,
	"point" text NOT NULL,
	"description" text NOT NULL,
	"charge_de" text,
	"echeance" date,
	"levee_le" date,
	"levee_par_user_id" uuid,
	"levee_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "reserves_chantier_levee" CHECK ("reserves_chantier"."levee_le" is null or "reserves_chantier"."levee_note" is not null)
);
--> statement-breakpoint
ALTER TABLE "controles_chantier" ADD CONSTRAINT "controles_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "controles_chantier" ADD CONSTRAINT "controles_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "controles_chantier" ADD CONSTRAINT "controles_chantier_controle_par_user_id_users_id_fk" FOREIGN KEY ("controle_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans_travail" ADD CONSTRAINT "plans_travail_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans_travail" ADD CONSTRAINT "plans_travail_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans_travail" ADD CONSTRAINT "plans_travail_pret_par_user_id_users_id_fk" FOREIGN KEY ("pret_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans_travail" ADD CONSTRAINT "plans_travail_cree_par_users_id_fk" FOREIGN KEY ("cree_par") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_hebdo_chantier" ADD CONSTRAINT "rapports_hebdo_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_hebdo_chantier" ADD CONSTRAINT "rapports_hebdo_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_hebdo_chantier" ADD CONSTRAINT "rapports_hebdo_chantier_redige_par_user_id_users_id_fk" FOREIGN KEY ("redige_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rapports_hebdo_chantier" ADD CONSTRAINT "rapports_hebdo_chantier_vu_par_user_id_users_id_fk" FOREIGN KEY ("vu_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserves_chantier" ADD CONSTRAINT "reserves_chantier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserves_chantier" ADD CONSTRAINT "reserves_chantier_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserves_chantier" ADD CONSTRAINT "reserves_chantier_controle_id_controles_chantier_id_fk" FOREIGN KEY ("controle_id") REFERENCES "public"."controles_chantier"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserves_chantier" ADD CONSTRAINT "reserves_chantier_levee_par_user_id_users_id_fk" FOREIGN KEY ("levee_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "controles_chantier_projet_idx" ON "controles_chantier" USING btree ("projet_id","jour");--> statement-breakpoint
CREATE INDEX "reserves_chantier_projet_idx" ON "reserves_chantier" USING btree ("organization_id","projet_id","levee_le");
--> statement-breakpoint
ALTER TABLE "controles_chantier" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plans_travail" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "rapports_hebdo_chantier" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "reserves_chantier" ENABLE ROW LEVEL SECURITY;