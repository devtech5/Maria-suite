CREATE TABLE "attestations_travail" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"civilite" text,
	"sexe" text,
	"nom" text NOT NULL,
	"matricule" text NOT NULL,
	"poste" text NOT NULL,
	"contrat" "type_contrat" NOT NULL,
	"debut" date NOT NULL,
	"fin" date,
	"signataire_nom" text NOT NULL,
	"signataire_qualite" text NOT NULL,
	"delivree_le" date NOT NULL,
	"delivree_par_user_id" uuid NOT NULL,
	"annule_le" timestamp with time zone,
	"motif_annulation" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "attestations_travail_numero" UNIQUE("organization_id","numero"),
	CONSTRAINT "attestations_travail_annulation" CHECK ("attestations_travail"."annule_le" IS NULL OR "attestations_travail"."motif_annulation" IS NOT NULL),
	CONSTRAINT "attestations_travail_civilite" CHECK ("attestations_travail"."civilite" IS NULL OR "attestations_travail"."civilite" IN ('M', 'Mme', 'Mlle')),
	CONSTRAINT "attestations_travail_sexe" CHECK ("attestations_travail"."sexe" IS NULL OR "attestations_travail"."sexe" IN ('F', 'M'))
);
--> statement-breakpoint
ALTER TABLE "attestations_travail" ADD CONSTRAINT "attestations_travail_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestations_travail" ADD CONSTRAINT "attestations_travail_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attestations_travail_employe_idx" ON "attestations_travail" USING btree ("organization_id","employee_id");--> statement-breakpoint
ALTER TABLE "attestations_travail" ENABLE ROW LEVEL SECURITY;