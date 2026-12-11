ALTER TABLE "postes" ADD COLUMN "role_id" uuid;--> statement-breakpoint
ALTER TABLE "postes" ADD COLUMN "role_propose_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "postes" ADD CONSTRAINT "postes_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE set null ON UPDATE no action;