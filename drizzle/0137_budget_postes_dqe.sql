CREATE TABLE "depenses_postes_dqe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"depense_id" uuid NOT NULL,
	"poste_id" uuid NOT NULL,
	"rattachee_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "depenses_postes_dqe" ADD CONSTRAINT "depenses_postes_dqe_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depenses_postes_dqe" ADD CONSTRAINT "depenses_postes_dqe_depense_id_depenses_id_fk" FOREIGN KEY ("depense_id") REFERENCES "public"."depenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "depenses_postes_dqe" ADD CONSTRAINT "depenses_postes_dqe_poste_id_postes_dqe_id_fk" FOREIGN KEY ("poste_id") REFERENCES "public"."postes_dqe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "depenses_postes_dqe_depense" ON "depenses_postes_dqe" USING btree ("depense_id");--> statement-breakpoint
CREATE INDEX "depenses_postes_dqe_poste_idx" ON "depenses_postes_dqe" USING btree ("organization_id","poste_id");--> statement-breakpoint
ALTER TABLE "depenses_postes_dqe" ENABLE ROW LEVEL SECURITY;
