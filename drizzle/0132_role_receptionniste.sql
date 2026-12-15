-- Le rôle « Réceptionniste », demandé par le propriétaire le 15 décembre
-- 2026, comme rôle COMPOSÉ (recomposable dans l'onglet Rôles), tiré du poste
-- du même nom. Le poste existe depuis 0064 ; on le remet en service s'il
-- avait été retiré, et s'il n'a plus de rôle vivant, on efface la marque
-- « rôle déjà proposé » : au démarrage, src/db/roles-postes.ts pose le rôle
-- (Collaborateur + famille Secrétariat) ou le rattache à celui qui existe.
INSERT INTO "postes" ("organization_id", "libelle", "ordre", "service_id")
SELECT o.id, 'Réceptionniste',
	(SELECT coalesce(max(x.ordre), 0) + 1 FROM "postes" x WHERE x.organization_id = o.id),
	(SELECT s.id FROM "services" s WHERE s.organization_id = o.id AND s.code = 'SAP' AND s.deleted_at IS NULL)
FROM "organizations" o
WHERE NOT EXISTS (
	SELECT 1 FROM "postes" x
	WHERE x.organization_id = o.id AND lower(x.libelle) = lower('Réceptionniste')
)
ON CONFLICT ("organization_id", "libelle") DO NOTHING;
--> statement-breakpoint
UPDATE "postes" p
SET "actif" = true, "deleted_at" = NULL, "updated_at" = now(), "version" = p.version + 1
WHERE lower(p.libelle) = lower('Réceptionniste') AND (NOT p.actif OR p.deleted_at IS NOT NULL);
--> statement-breakpoint
UPDATE "postes" p
SET "role_id" = NULL, "role_propose_le" = NULL, "updated_at" = now(), "version" = p.version + 1
WHERE lower(p.libelle) = lower('Réceptionniste')
	AND NOT EXISTS (
		SELECT 1 FROM "roles" r
		WHERE r.id = p.role_id AND r.deleted_at IS NULL
	);
--> statement-breakpoint
-- La réceptionniste a la main sur les présences, les congés, les permissions
-- et le planning de l'équipe (DROITS_RECEPTION, src/lib/droits/roles-postes.ts).
-- Un rôle Réceptionniste déjà en place les reçoit ici ; un rôle posé au
-- démarrage les tient de sa famille de métier.
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES
	('presences.consulter'), ('presences.gerer'), ('presences.pointage.administrer'),
	('conges.valider'), ('conges.administrer'), ('conges.permission.administrer'),
	('planning.equipe.consulter'), ('planning.gerer')
) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (r.key = 'receptionniste' OR r.id IN (SELECT p.role_id FROM "postes" p WHERE lower(p.libelle) = lower('Réceptionniste')))
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
ON CONFLICT DO NOTHING;
