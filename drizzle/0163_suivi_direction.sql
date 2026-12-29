CREATE TABLE "suivi_direction" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"libelle" text NOT NULL,
	"jour" date NOT NULL,
	"decision" boolean DEFAULT true NOT NULL,
	"rubrique" text,
	"evenement_id" uuid,
	"responsable_user_id" uuid,
	"responsable_nom" text,
	"echeance" date,
	"priorite" text DEFAULT 'normale' NOT NULL,
	"resultat_attendu" text,
	"observation" text,
	"statut" text DEFAULT 'en_attente' NOT NULL,
	"close_le" timestamp with time zone,
	"relancee_le" timestamp with time zone,
	"tache_id" uuid,
	"cree_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "suivi_direction_statut" CHECK ("suivi_direction"."statut" in ('en_attente', 'en_cours', 'realisee', 'bloquee', 'reportee')),
	CONSTRAINT "suivi_direction_close" CHECK (("suivi_direction"."statut" = 'realisee') = ("suivi_direction"."close_le" IS NOT NULL)),
	CONSTRAINT "suivi_direction_priorite" CHECK ("suivi_direction"."priorite" in ('basse', 'normale', 'haute', 'urgente')),
	CONSTRAINT "suivi_direction_place" CHECK ("suivi_direction"."decision" OR "suivi_direction"."rubrique" IS NOT NULL OR "suivi_direction"."evenement_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "suivi_direction" ADD CONSTRAINT "suivi_direction_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suivi_direction" ADD CONSTRAINT "suivi_direction_evenement_id_evenements_agenda_id_fk" FOREIGN KEY ("evenement_id") REFERENCES "public"."evenements_agenda"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suivi_direction" ADD CONSTRAINT "suivi_direction_responsable_user_id_users_id_fk" FOREIGN KEY ("responsable_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suivi_direction" ADD CONSTRAINT "suivi_direction_tache_id_taches_id_fk" FOREIGN KEY ("tache_id") REFERENCES "public"."taches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suivi_direction" ADD CONSTRAINT "suivi_direction_cree_par_user_id_users_id_fk" FOREIGN KEY ("cree_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "suivi_direction_jour_idx" ON "suivi_direction" USING btree ("organization_id","jour");--> statement-breakpoint
CREATE INDEX "suivi_direction_evenement_idx" ON "suivi_direction" USING btree ("evenement_id");--> statement-breakpoint
ALTER TABLE "suivi_direction" ENABLE ROW LEVEL SECURITY;
