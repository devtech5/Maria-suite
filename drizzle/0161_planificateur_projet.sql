CREATE TABLE "affectations_planning" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"ligne_id" uuid NOT NULL,
	"membre_id" uuid,
	"nom" text,
	"charge" integer DEFAULT 100 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "affectations_planning_qui" CHECK (("affectations_planning"."membre_id" IS NULL) <> ("affectations_planning"."nom" IS NULL)),
	CONSTRAINT "affectations_planning_charge" CHECK ("affectations_planning"."charge" BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE "liens_planning" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"predecesseur_id" uuid NOT NULL,
	"successeur_id" uuid NOT NULL,
	"type" text DEFAULT 'fd' NOT NULL,
	"decalage" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "liens_planning_type" CHECK ("liens_planning"."type" IN ('fd', 'dd', 'ff', 'df')),
	CONSTRAINT "liens_planning_decalage" CHECK ("liens_planning"."decalage" BETWEEN -730 AND 730),
	CONSTRAINT "liens_planning_soi" CHECK ("liens_planning"."predecesseur_id" <> "liens_planning"."successeur_id")
);
--> statement-breakpoint
CREATE TABLE "lignes_planning" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"parent_id" uuid,
	"rang" integer NOT NULL,
	"titre" text NOT NULL,
	"jalon" boolean DEFAULT false NOT NULL,
	"duree" integer DEFAULT 1 NOT NULL,
	"pas_avant" date,
	"avancement" integer DEFAULT 0 NOT NULL,
	"debut_reel" date,
	"fin_reelle" date,
	"cout" bigint,
	"ref_debut" date,
	"ref_fin" date,
	"notes" text,
	"poste_id" uuid,
	"cree_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "lignes_planning_titre" CHECK (length("lignes_planning"."titre") BETWEEN 2 AND 200),
	CONSTRAINT "lignes_planning_duree" CHECK ("lignes_planning"."duree" BETWEEN 1 AND 3650),
	CONSTRAINT "lignes_planning_avancement" CHECK ("lignes_planning"."avancement" BETWEEN 0 AND 100),
	CONSTRAINT "lignes_planning_cout" CHECK ("lignes_planning"."cout" IS NULL OR "lignes_planning"."cout" >= 0),
	CONSTRAINT "lignes_planning_finie" CHECK (("lignes_planning"."avancement" = 100) = ("lignes_planning"."fin_reelle" IS NOT NULL)),
	CONSTRAINT "lignes_planning_reel" CHECK ("lignes_planning"."fin_reelle" IS NULL OR "lignes_planning"."debut_reel" IS NULL OR "lignes_planning"."debut_reel" <= "lignes_planning"."fin_reelle"),
	CONSTRAINT "lignes_planning_reference" CHECK (("lignes_planning"."ref_debut" IS NULL) = ("lignes_planning"."ref_fin" IS NULL) AND ("lignes_planning"."ref_debut" IS NULL OR "lignes_planning"."ref_debut" <= "lignes_planning"."ref_fin"))
);
--> statement-breakpoint
CREATE TABLE "planificateurs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"debut" date NOT NULL,
	"jours_ouvres" text DEFAULT '1,2,3,4,5,6' NOT NULL,
	"reference_le" timestamp with time zone,
	"reference_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "planificateurs_jours" CHECK ("planificateurs"."jours_ouvres" ~ '^[1-7](,[1-7]){0,6}$')
);
--> statement-breakpoint
CREATE TABLE "releves_planning" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"projet_id" uuid NOT NULL,
	"jour" date NOT NULL,
	"avancement_bp" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "releves_planning_avancement" CHECK ("releves_planning"."avancement_bp" BETWEEN 0 AND 10000)
);
--> statement-breakpoint
ALTER TABLE "affectations_planning" ADD CONSTRAINT "affectations_planning_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations_planning" ADD CONSTRAINT "affectations_planning_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations_planning" ADD CONSTRAINT "affectations_planning_ligne_id_lignes_planning_id_fk" FOREIGN KEY ("ligne_id") REFERENCES "public"."lignes_planning"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectations_planning" ADD CONSTRAINT "affectations_planning_membre_id_membres_projet_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membres_projet"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liens_planning" ADD CONSTRAINT "liens_planning_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liens_planning" ADD CONSTRAINT "liens_planning_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liens_planning" ADD CONSTRAINT "liens_planning_predecesseur_id_lignes_planning_id_fk" FOREIGN KEY ("predecesseur_id") REFERENCES "public"."lignes_planning"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "liens_planning" ADD CONSTRAINT "liens_planning_successeur_id_lignes_planning_id_fk" FOREIGN KEY ("successeur_id") REFERENCES "public"."lignes_planning"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_planning" ADD CONSTRAINT "lignes_planning_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_planning" ADD CONSTRAINT "lignes_planning_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_planning" ADD CONSTRAINT "lignes_planning_poste_id_postes_dqe_id_fk" FOREIGN KEY ("poste_id") REFERENCES "public"."postes_dqe"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lignes_planning" ADD CONSTRAINT "lignes_planning_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."lignes_planning"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planificateurs" ADD CONSTRAINT "planificateurs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planificateurs" ADD CONSTRAINT "planificateurs_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releves_planning" ADD CONSTRAINT "releves_planning_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releves_planning" ADD CONSTRAINT "releves_planning_projet_id_projets_id_fk" FOREIGN KEY ("projet_id") REFERENCES "public"."projets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "affectations_planning_ligne_idx" ON "affectations_planning" USING btree ("ligne_id");--> statement-breakpoint
CREATE INDEX "affectations_planning_projet_idx" ON "affectations_planning" USING btree ("organization_id","projet_id");--> statement-breakpoint
CREATE UNIQUE INDEX "liens_planning_unique" ON "liens_planning" USING btree ("predecesseur_id","successeur_id");--> statement-breakpoint
CREATE INDEX "liens_planning_projet_idx" ON "liens_planning" USING btree ("organization_id","projet_id");--> statement-breakpoint
CREATE INDEX "liens_planning_successeur_idx" ON "liens_planning" USING btree ("successeur_id");--> statement-breakpoint
CREATE INDEX "lignes_planning_projet_idx" ON "lignes_planning" USING btree ("organization_id","projet_id","parent_id","rang");--> statement-breakpoint
CREATE UNIQUE INDEX "planificateurs_projet_unique" ON "planificateurs" USING btree ("projet_id");--> statement-breakpoint
CREATE UNIQUE INDEX "releves_planning_jour_unique" ON "releves_planning" USING btree ("projet_id","jour");--> statement-breakpoint
ALTER TABLE "planificateurs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "lignes_planning" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "liens_planning" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "affectations_planning" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "releves_planning" ENABLE ROW LEVEL SECURITY;
