CREATE TABLE "contrats_travail" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"modele" text NOT NULL,
	"nom" text NOT NULL,
	"matricule" text NOT NULL,
	"poste" text NOT NULL,
	"debut" date NOT NULL,
	"fin" date,
	"donnees" jsonb NOT NULL,
	"articles" jsonb NOT NULL,
	"genere_le" date NOT NULL,
	"genere_par_user_id" uuid NOT NULL,
	"signe_le" date,
	"annule_le" timestamp with time zone,
	"motif_annulation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "contrats_travail_numero" UNIQUE("organization_id","numero"),
	CONSTRAINT "contrats_travail_modele" CHECK ("contrats_travail"."modele" IN ('cdi', 'cdd', 'stage')),
	CONSTRAINT "contrats_travail_annulation" CHECK ("contrats_travail"."annule_le" IS NULL OR "contrats_travail"."motif_annulation" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "contrats_travail" ADD CONSTRAINT "contrats_travail_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrats_travail" ADD CONSTRAINT "contrats_travail_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contrats_travail_employe_idx" ON "contrats_travail" USING btree ("organization_id","employee_id");--> statement-breakpoint
ALTER TABLE "contrats_travail" ENABLE ROW LEVEL SECURITY;