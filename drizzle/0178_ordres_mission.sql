CREATE TABLE "etapes_ordre_mission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"ordre_id" uuid NOT NULL,
	"action" text NOT NULL,
	"user_id" uuid NOT NULL,
	"total" bigint NOT NULL,
	"commentaire" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "missionnaires_ordre" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"ordre_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"rang" integer NOT NULL,
	"nom" text NOT NULL,
	"fonction" text,
	"perdiem_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "missionnaires_ordre_unique" UNIQUE("ordre_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "ordres_mission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text,
	"service_id" uuid NOT NULL,
	"departement" text NOT NULL,
	"objet" text NOT NULL,
	"destination" text NOT NULL,
	"depart" date NOT NULL,
	"retour" date NOT NULL,
	"transport" text NOT NULL,
	"transport_precision" text,
	"hebergement" text,
	"instructions" text,
	"bareme_id" uuid,
	"bareme_libelle" text,
	"montant_journalier" bigint,
	"frais" jsonb NOT NULL,
	"total_perdiem" bigint NOT NULL,
	"total_frais" bigint NOT NULL,
	"total" bigint NOT NULL,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"cree_par_user_id" uuid NOT NULL,
	"soumis_par_user_id" uuid,
	"soumis_le" timestamp with time zone,
	"revise_par_user_id" uuid,
	"revise_le" timestamp with time zone,
	"valide_par_user_id" uuid,
	"valide_le" timestamp with time zone,
	"regle_par_user_id" uuid,
	"regle_le" timestamp with time zone,
	"bon_caisse_id" uuid,
	"motif" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "ordres_mission_numero_unique" UNIQUE("organization_id","numero"),
	CONSTRAINT "ordres_mission_statut" CHECK ("ordres_mission"."statut" IN ('brouillon', 'soumis', 'revise', 'valide', 'regle', 'a_corriger', 'rejete', 'annule')),
	CONSTRAINT "ordres_mission_dates" CHECK ("ordres_mission"."retour" >= "ordres_mission"."depart"),
	CONSTRAINT "ordres_mission_total" CHECK ("ordres_mission"."total_perdiem" >= 0 AND "ordres_mission"."total_frais" >= 0 AND "ordres_mission"."total" = "ordres_mission"."total_perdiem" + "ordres_mission"."total_frais"),
	CONSTRAINT "ordres_mission_motive" CHECK ("ordres_mission"."statut" NOT IN ('a_corriger', 'rejete', 'annule') OR "ordres_mission"."motif" IS NOT NULL),
	CONSTRAINT "ordres_mission_valide" CHECK ("ordres_mission"."statut" NOT IN ('valide', 'regle') OR "ordres_mission"."valide_par_user_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "ordres_mission" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "etapes_ordre_mission" ADD CONSTRAINT "etapes_ordre_mission_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "etapes_ordre_mission" ADD CONSTRAINT "etapes_ordre_mission_ordre_id_ordres_mission_id_fk" FOREIGN KEY ("ordre_id") REFERENCES "public"."ordres_mission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missionnaires_ordre" ADD CONSTRAINT "missionnaires_ordre_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missionnaires_ordre" ADD CONSTRAINT "missionnaires_ordre_ordre_id_ordres_mission_id_fk" FOREIGN KEY ("ordre_id") REFERENCES "public"."ordres_mission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missionnaires_ordre" ADD CONSTRAINT "missionnaires_ordre_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missionnaires_ordre" ADD CONSTRAINT "missionnaires_ordre_perdiem_id_attributions_perdiem_id_fk" FOREIGN KEY ("perdiem_id") REFERENCES "public"."attributions_perdiem"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordres_mission" ADD CONSTRAINT "ordres_mission_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordres_mission" ADD CONSTRAINT "ordres_mission_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordres_mission" ADD CONSTRAINT "ordres_mission_bareme_id_baremes_perdiem_id_fk" FOREIGN KEY ("bareme_id") REFERENCES "public"."baremes_perdiem"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ordres_mission" ADD CONSTRAINT "ordres_mission_bon_caisse_id_bons_caisse_id_fk" FOREIGN KEY ("bon_caisse_id") REFERENCES "public"."bons_caisse"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "etapes_ordre_mission_idx" ON "etapes_ordre_mission" USING btree ("ordre_id","created_at");--> statement-breakpoint
CREATE INDEX "missionnaires_ordre_employe_idx" ON "missionnaires_ordre" USING btree ("organization_id","employee_id");--> statement-breakpoint
CREATE INDEX "ordres_mission_statut_idx" ON "ordres_mission" USING btree ("organization_id","statut");--> statement-breakpoint
CREATE INDEX "ordres_mission_depart_idx" ON "ordres_mission" USING btree ("organization_id","depart");
--> statement-breakpoint
ALTER TABLE "ordres_mission" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "missionnaires_ordre" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "etapes_ordre_mission" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Départements qui n'émettent pas d'ordre de mission au départ : ceux dont le
-- travail se fait au bureau (SERVICES_SANS_MISSION, src/modules/ordres-mission/regles.ts).
-- La direction change la liste dans « Ordres de mission › Départements ».
UPDATE "services" SET "ordres_mission" = false WHERE "code" IN ('DAF', 'RH', 'JUR', 'SAP', 'ACH');--> statement-breakpoint
-- Circuit demandé par la direction le 30 décembre 2026 : le département émet,
-- l'assistant(e) ou la PDG révise, la PDG valide, la comptabilité met en
-- paiement. Les rôles FOURNIS tiennent ces droits du code ; les rôles COMPOSÉS
-- et les copies modifiées les reçoivent ici. Émettre s'ajoute à tous par le code.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES
	('missions.ordre.emettre', 'missions', 'Émettre des ordres de mission', 'Voir ses ordres de mission et en préparer pour son département.'),
	('missions.ordre.reviser', 'missions', 'Réviser les ordres de mission', 'Corriger et réviser un ordre avant sa validation.'),
	('missions.ordre.valider', 'missions', 'Valider les ordres de mission', 'Validation définitive, avant la comptabilité.'),
	('missions.ordre.regler', 'missions', 'Mettre en paiement les ordres de mission', 'Ouvrir les perdiem et le bon de caisse d''un ordre validé.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES ('missions.ordre.reviser'), ('missions.ordre.valider')) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'missions.ordre.reviser'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		r.key ~ '^(poste-)?assistant(-de-direction)?(-modifie(-[0-9]+)?)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) IN (lower('Assistant(e)'), lower('Assistant(e) de direction')))
	)
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'missions.ordre.regler'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(comptable|daf|raf|(responsable|directeur) administratif et financier|directeur financier|tresorier)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
	)
ON CONFLICT DO NOTHING;
