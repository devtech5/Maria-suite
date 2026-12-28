CREATE TABLE "plafonds_approbation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"montant" bigint NOT NULL,
	"modifie_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plafonds_approbation_montant" CHECK ("plafonds_approbation"."montant" >= 0)
);
--> statement-breakpoint
ALTER TABLE "plafonds_approbation" ADD CONSTRAINT "plafonds_approbation_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plafonds_approbation" ADD CONSTRAINT "plafonds_approbation_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "plafonds_approbation_role" ON "plafonds_approbation" USING btree ("organization_id","role_id");--> statement-breakpoint
ALTER TABLE "plafonds_approbation" ENABLE ROW LEVEL SECURITY;
