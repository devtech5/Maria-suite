CREATE TABLE "circuits_signature" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"type" text NOT NULL,
	"etapes" jsonb NOT NULL,
	"dans_l_ordre" boolean DEFAULT true NOT NULL,
	"regle_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "circuits_signature_unique" UNIQUE("organization_id","type")
);
--> statement-breakpoint
CREATE TABLE "signatures_fiches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"type" text NOT NULL,
	"fiche" text NOT NULL,
	"numero" text NOT NULL,
	"titre" text NOT NULL,
	"lien" text NOT NULL,
	"empreinte" text NOT NULL,
	"place" text NOT NULL,
	"qualite" text NOT NULL,
	"nom" text NOT NULL,
	"pour_ordre" text,
	"user_id" uuid,
	"recueillie_par_user_id" uuid,
	"mode" text NOT NULL,
	"trace" text NOT NULL,
	"signe_le" timestamp with time zone DEFAULT now() NOT NULL,
	"adresse_ip" text,
	"appareil" text,
	"retiree_le" timestamp with time zone,
	"motif_retrait" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "signatures_fiches_mode" CHECK ("signatures_fiches"."mode" IN ('dessinee', 'tapee')),
	CONSTRAINT "signatures_fiches_qui" CHECK (num_nonnulls("signatures_fiches"."user_id", "signatures_fiches"."recueillie_par_user_id") = 1),
	CONSTRAINT "signatures_fiches_retrait_motive" CHECK ("signatures_fiches"."retiree_le" IS NULL OR "signatures_fiches"."motif_retrait" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "circuits_signature" ADD CONSTRAINT "circuits_signature_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "signatures_fiches" ADD CONSTRAINT "signatures_fiches_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signatures_fiches_place_unique" ON "signatures_fiches" USING btree ("organization_id","type","fiche","place") WHERE "signatures_fiches"."retiree_le" IS NULL;--> statement-breakpoint
CREATE INDEX "signatures_fiches_registre_idx" ON "signatures_fiches" USING btree ("organization_id","signe_le");--> statement-breakpoint
CREATE INDEX "signatures_fiches_signataire_idx" ON "signatures_fiches" USING btree ("organization_id","user_id");--> statement-breakpoint
ALTER TABLE "signatures_fiches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "circuits_signature" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Le registre des signatures : les rôles COMPOSÉS de la direction et de la
-- finance, et les copies modifiées des rôles fournis, le reçoivent ici.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('documents.signature.registre', 'documents', 'Tenir le registre des signatures', 'Voir et imprimer tout ce qui a été signé dans l''entreprise.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'documents.signature.registre'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president|comptable|daf|raf|(responsable|directeur) administratif et financier|directeur financier|tresorier)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^(gerant|comptable|responsable_informatique)-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
