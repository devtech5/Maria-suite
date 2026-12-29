CREATE TABLE "envois_courrier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"courrier_id" uuid NOT NULL,
	"canal" text NOT NULL,
	"destinataire" text NOT NULL,
	"statut" text NOT NULL,
	"raison" text,
	"envoye_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "envois_courrier_canal" CHECK ("envois_courrier"."canal" IN ('email', 'whatsapp')),
	CONSTRAINT "envois_courrier_statut" CHECK ("envois_courrier"."statut" IN ('envoye', 'echec'))
);
--> statement-breakpoint
CREATE TABLE "imputations_courrier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"courrier_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"destinataire_user_id" uuid,
	"instructions" text,
	"delai_reponse" date,
	"priorite" text DEFAULT 'normale' NOT NULL,
	"statut" text DEFAULT 'impute' NOT NULL,
	"impute_par_user_id" uuid,
	"impute_le" timestamp with time zone DEFAULT now() NOT NULL,
	"recu_par_user_id" uuid,
	"recu_le" timestamp with time zone,
	"traite_par_user_id" uuid,
	"traite_le" timestamp with time zone,
	"reponse" text,
	"reponse_courrier_id" uuid,
	"derniere_relance_le" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "imputations_courrier_statut" CHECK ("imputations_courrier"."statut" IN ('impute', 'recu', 'traite')),
	CONSTRAINT "imputations_courrier_priorite" CHECK ("imputations_courrier"."priorite" IN ('normale', 'haute', 'urgente'))
);
--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "confidentiel" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "original_chemin" text;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "original_nom" text;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "original_type" text;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "en_reponse_a" uuid;--> statement-breakpoint
ALTER TABLE "envois_courrier" ADD CONSTRAINT "envois_courrier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envois_courrier" ADD CONSTRAINT "envois_courrier_courrier_id_courriers_id_fk" FOREIGN KEY ("courrier_id") REFERENCES "public"."courriers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "envois_courrier" ADD CONSTRAINT "envois_courrier_envoye_par_user_id_users_id_fk" FOREIGN KEY ("envoye_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_courrier_id_courriers_id_fk" FOREIGN KEY ("courrier_id") REFERENCES "public"."courriers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_destinataire_user_id_users_id_fk" FOREIGN KEY ("destinataire_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_impute_par_user_id_users_id_fk" FOREIGN KEY ("impute_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_recu_par_user_id_users_id_fk" FOREIGN KEY ("recu_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_traite_par_user_id_users_id_fk" FOREIGN KEY ("traite_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imputations_courrier" ADD CONSTRAINT "imputations_courrier_reponse_courrier_id_courriers_id_fk" FOREIGN KEY ("reponse_courrier_id") REFERENCES "public"."courriers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "envois_courrier_courrier_idx" ON "envois_courrier" USING btree ("organization_id","courrier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "imputations_courrier_departement_unique" ON "imputations_courrier" USING btree ("courrier_id","service_id") WHERE "imputations_courrier"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "imputations_courrier_file_idx" ON "imputations_courrier" USING btree ("organization_id","service_id","statut");--> statement-breakpoint
ALTER TABLE "courriers" ADD CONSTRAINT "courriers_en_reponse_a_courriers_id_fk" FOREIGN KEY ("en_reponse_a") REFERENCES "public"."courriers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courriers_auteur_idx" ON "courriers" USING btree ("organization_id","redige_par_user_id");--> statement-breakpoint
ALTER TABLE "imputations_courrier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "envois_courrier" ENABLE ROW LEVEL SECURITY;
