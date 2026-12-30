CREATE TABLE "dossiers_disciplinaires" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"employee_id" uuid NOT NULL,
	"poste" text NOT NULL,
	"statut" text DEFAULT 'signale' NOT NULL,
	"signale_par_user_id" uuid NOT NULL,
	"categorie" text NOT NULL,
	"faits_le" date NOT NULL,
	"lieu" text,
	"faits" text NOT NULL,
	"temoins" text,
	"connu_le" date NOT NULL,
	"sanction_proposee" text,
	"demande_par_user_id" uuid,
	"demandee_le" timestamp with time zone,
	"demande_deleguee" boolean DEFAULT false NOT NULL,
	"delai_heures" integer,
	"remise_le" timestamp with time zone,
	"explications" text,
	"explications_mode" text,
	"explique_le" timestamp with time zone,
	"assiste_par" text,
	"decide_par_user_id" uuid,
	"decide_le" timestamp with time zone,
	"decision_deleguee" boolean DEFAULT false NOT NULL,
	"sanction" text,
	"faute_lourde" boolean DEFAULT false NOT NULL,
	"motifs" text,
	"mise_a_pied_debut" date,
	"mise_a_pied_fin" date,
	"conge_id" uuid,
	"lue_le" timestamp with time zone,
	"inspection_le" date,
	"recours" text,
	"recours_le" timestamp with time zone,
	"recours_reponse" text,
	"recours_reponse_le" timestamp with time zone,
	"annule_le" timestamp with time zone,
	"annule_motif" text,
	"annule_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "dossiers_disciplinaires_numero" UNIQUE("organization_id","numero"),
	CONSTRAINT "dossiers_disciplinaires_statut" CHECK ("dossiers_disciplinaires"."statut" IN ('signale', 'demande', 'explique', 'sanctionne', 'classe', 'annule')),
	CONSTRAINT "dossiers_disciplinaires_sanction" CHECK ("dossiers_disciplinaires"."sanction" IS NULL OR "dossiers_disciplinaires"."sanction" IN ('avertissement', 'mise_a_pied_1', 'mise_a_pied_2', 'licenciement')),
	CONSTRAINT "dossiers_disciplinaires_procedure" CHECK ("dossiers_disciplinaires"."sanction" IS NULL OR ("dossiers_disciplinaires"."demandee_le" IS NOT NULL AND "dossiers_disciplinaires"."remise_le" IS NOT NULL AND "dossiers_disciplinaires"."motifs" IS NOT NULL AND "dossiers_disciplinaires"."decide_le" IS NOT NULL)),
	CONSTRAINT "dossiers_disciplinaires_mise_a_pied" CHECK ("dossiers_disciplinaires"."mise_a_pied_fin" IS NULL OR "dossiers_disciplinaires"."mise_a_pied_fin" - "dossiers_disciplinaires"."mise_a_pied_debut" BETWEEN 0 AND 7)
);
--> statement-breakpoint
CREATE TABLE "pieces_discipline" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"dossier_id" uuid NOT NULL,
	"cote" text NOT NULL,
	"nom" text NOT NULL,
	"chemin" text NOT NULL,
	"type_mime" text NOT NULL,
	"depose_par_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "pieces_discipline_cote" CHECK ("pieces_discipline"."cote" IN ('rapport', 'salarie'))
);
--> statement-breakpoint
ALTER TABLE "conges" ADD COLUMN "impose" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ADD CONSTRAINT "dossiers_disciplinaires_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ADD CONSTRAINT "dossiers_disciplinaires_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ADD CONSTRAINT "dossiers_disciplinaires_signale_par_user_id_users_id_fk" FOREIGN KEY ("signale_par_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ADD CONSTRAINT "dossiers_disciplinaires_demande_par_user_id_users_id_fk" FOREIGN KEY ("demande_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ADD CONSTRAINT "dossiers_disciplinaires_decide_par_user_id_users_id_fk" FOREIGN KEY ("decide_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ADD CONSTRAINT "dossiers_disciplinaires_conge_id_conges_id_fk" FOREIGN KEY ("conge_id") REFERENCES "public"."conges"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ADD CONSTRAINT "dossiers_disciplinaires_annule_par_user_id_users_id_fk" FOREIGN KEY ("annule_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_discipline" ADD CONSTRAINT "pieces_discipline_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_discipline" ADD CONSTRAINT "pieces_discipline_dossier_id_dossiers_disciplinaires_id_fk" FOREIGN KEY ("dossier_id") REFERENCES "public"."dossiers_disciplinaires"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_discipline" ADD CONSTRAINT "pieces_discipline_depose_par_user_id_users_id_fk" FOREIGN KEY ("depose_par_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dossiers_disciplinaires_salarie_idx" ON "dossiers_disciplinaires" USING btree ("organization_id","employee_id","created_at");--> statement-breakpoint
CREATE INDEX "pieces_discipline_dossier_idx" ON "pieces_discipline" USING btree ("organization_id","dossier_id");--> statement-breakpoint
ALTER TABLE "dossiers_disciplinaires" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pieces_discipline" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES
	('discipline.utiliser', 'discipline', 'Répondre et rapporter des faits', 'Répondre à une demande d''explications, contester, rapporter des faits pour son équipe.'),
	('discipline.consulter', 'discipline', 'Consulter tous les dossiers disciplinaires', 'Lire les dossiers de toute l''entreprise.'),
	('discipline.prononcer', 'discipline', 'Prononcer une sanction', 'Conduire la procédure et décider. Le geste de la direction.'),
	('discipline.avertir', 'discipline', 'Prononcer un avertissement par délégation', 'Un avertissement écrit pour son équipe, avec une délégation écrite de la direction.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
-- La direction prononce les sanctions. « avertir » lui va aussi : on n'attribue qu'un rôle dont on détient tous les droits.
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES ('discipline.consulter'), ('discipline.prononcer'), ('discipline.avertir')) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
			~ '^(poste )?(pdg|dg|directeur general|president)( modifie( [0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) = 'pdg')
	)
ON CONFLICT DO NOTHING;
