CREATE TABLE "etapes_courrier" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"courrier_id" uuid NOT NULL,
	"action" text NOT NULL,
	"user_id" uuid,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "etapes_courrier_action" CHECK ("etapes_courrier"."action" IN ('soumettre', 'verifier', 'valider', 'renvoyer', 'corriger', 'reprendre'))
);
--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "statut" text DEFAULT 'brouillon' NOT NULL;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "verifie_par_user_id" uuid;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "verifie_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "valide_par_user_id" uuid;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "valide_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "courriers" ADD COLUMN "motif_renvoi" text;--> statement-breakpoint
ALTER TABLE "etapes_courrier" ADD CONSTRAINT "etapes_courrier_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapes_courrier" ADD CONSTRAINT "etapes_courrier_courrier_id_courriers_id_fk" FOREIGN KEY ("courrier_id") REFERENCES "public"."courriers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapes_courrier" ADD CONSTRAINT "etapes_courrier_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "etapes_courrier_idx" ON "etapes_courrier" USING btree ("organization_id","courrier_id","created_at");--> statement-breakpoint
ALTER TABLE "courriers" ADD CONSTRAINT "courriers_verifie_par_user_id_users_id_fk" FOREIGN KEY ("verifie_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courriers" ADD CONSTRAINT "courriers_valide_par_user_id_users_id_fk" FOREIGN KEY ("valide_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "courriers_statut_idx" ON "courriers" USING btree ("organization_id","statut");--> statement-breakpoint
ALTER TABLE "courriers" ADD CONSTRAINT "courriers_statut" CHECK ("courriers"."statut" IN ('brouillon', 'a_verifier', 'a_valider', 'valide'));--> statement-breakpoint
ALTER TABLE "etapes_courrier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Un courrier déjà transmis avant l'examen obligatoire garde son impression et
-- son lien. Les autres sont des brouillons : ils passent par l'examen.
UPDATE "courriers" c SET "statut" = 'valide'
WHERE EXISTS (SELECT 1 FROM "imputations_courrier" i WHERE i.courrier_id = c.id AND i.deleted_at IS NULL)
	OR EXISTS (SELECT 1 FROM "envois_courrier" e WHERE e.courrier_id = c.id AND e.statut = 'envoye')
	OR EXISTS (SELECT 1 FROM "imputations_courrier" r WHERE r.reponse_courrier_id = c.id AND r.deleted_at IS NULL);--> statement-breakpoint
-- Direction, 30 décembre 2026 : l'assistant(e) vérifie, la PDG valide.
-- Mêmes rôles que DROITS_ASSISTANCE et DROITS_DIRECTION (roles-postes.ts).
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES
	('courrier.verifier', 'courrier', 'Vérifier les courriers rédigés', 'Contrôler la conformité de chaque courrier avant la validation de la direction.'),
	('courrier.valider', 'courrier', 'Valider les courriers rédigés', 'Donner la validation définitive : un courrier ne s''imprime et ne s''envoie qu''ensuite.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'courrier.verifier'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		r.key ~ '^(poste-)?assistant(-de-direction)?(-modifie(-[0-9]+)?)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) IN (lower('Assistant(e)'), lower('Assistant(e) de direction')))
	)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES ('courrier.verifier'), ('courrier.valider')) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
		~ '^(poste )?(pdg|president directeur general|presidente directrice generale|dg|directeur general|president)( modifie( [0-9]+)?)?$'
ON CONFLICT DO NOTHING;
