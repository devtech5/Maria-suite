CREATE TABLE "obligations_fiscales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"libelle" text NOT NULL,
	"organisme" text,
	"periodicite" text NOT NULL,
	"echeance" date NOT NULL,
	"jour_du_mois" integer NOT NULL,
	"notes" text,
	"derniere_faite" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "obligations_fiscales_periodicite" CHECK ("obligations_fiscales"."periodicite" IN ('unique', 'mensuelle', 'trimestrielle', 'annuelle')),
	CONSTRAINT "obligations_fiscales_jour" CHECK ("obligations_fiscales"."jour_du_mois" BETWEEN 1 AND 31)
);
--> statement-breakpoint
CREATE TABLE "programme_comptable" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"tache" text NOT NULL,
	"periode" text NOT NULL,
	"fait_par_user_id" uuid,
	"fait_par_nom" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rappels_fiscaux" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"echeance" text NOT NULL,
	"genre" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "rappels_fiscaux_genre" CHECK ("rappels_fiscaux"."genre" IN ('avant', 'retard'))
);
--> statement-breakpoint
ALTER TABLE "obligations_fiscales" ADD CONSTRAINT "obligations_fiscales_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programme_comptable" ADD CONSTRAINT "programme_comptable_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rappels_fiscaux" ADD CONSTRAINT "rappels_fiscaux_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "obligations_fiscales_echeance" ON "obligations_fiscales" USING btree ("organization_id","echeance");--> statement-breakpoint
CREATE UNIQUE INDEX "programme_comptable_periode" ON "programme_comptable" USING btree ("organization_id","tache","periode");--> statement-breakpoint
CREATE UNIQUE INDEX "rappels_fiscaux_unique" ON "rappels_fiscaux" USING btree ("organization_id","echeance","genre");--> statement-breakpoint
ALTER TABLE "obligations_fiscales" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "programme_comptable" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rappels_fiscaux" ENABLE ROW LEVEL SECURITY;
