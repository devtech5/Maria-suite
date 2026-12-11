-- Rôle fourni « Responsable informatique » (PRESETS_ROLES,
-- src/lib/droits/catalogue.ts) : tous les droits, pour le support des
-- collaborateurs. Posé ici plutôt qu'au démarrage, parce qu'un rôle composé
-- du même nom doit s'y fondre dans la même migration.
INSERT INTO "roles" ("organization_id", "key", "name", "description", "is_system")
SELECT o.id, 'responsable_informatique', 'Responsable informatique',
	'Support et dépannage des collaborateurs : tous les droits, comme le propriétaire, pour voir et reprendre ce que chacun voit. Seul qui détient tous ces droits peut l''attribuer.',
	true
FROM "organizations" o
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
-- Un rôle composé « Responsable informatique » (clé tirée du nom, posé par
-- le référentiel des postes ou composé à la main) se fond dans le rôle
-- fourni : ses comptes et son poste le rejoignent, puis il disparaît.
UPDATE "memberships" m SET "role_id" = f.id, "updated_at" = now()
FROM "roles" c
JOIN "roles" f ON f.organization_id = c.organization_id AND f.key = 'responsable_informatique'
WHERE m.role_id = c.id AND c.key = 'responsable-informatique';
--> statement-breakpoint
UPDATE "postes" p SET "role_id" = f.id, "updated_at" = now(), "version" = p.version + 1
FROM "roles" c
JOIN "roles" f ON f.organization_id = c.organization_id AND f.key = 'responsable_informatique'
WHERE p.role_id = c.id AND c.key = 'responsable-informatique';
--> statement-breakpoint
DELETE FROM "role_permissions" WHERE "role_id" IN (SELECT id FROM "roles" WHERE "key" = 'responsable-informatique');
--> statement-breakpoint
DELETE FROM "roles" WHERE "key" = 'responsable-informatique';
--> statement-breakpoint
-- Le poste, en fin de liste, au service Informatique, déjà relié au rôle.
INSERT INTO "postes" ("organization_id", "libelle", "ordre", "service_id", "role_id", "role_propose_le")
SELECT o.id, 'Responsable informatique',
	(SELECT coalesce(max(x.ordre), 0) + 1 FROM "postes" x WHERE x.organization_id = o.id),
	(SELECT s.id FROM "services" s WHERE s.organization_id = o.id AND s.code = 'DSI' AND s.deleted_at IS NULL),
	(SELECT r.id FROM "roles" r WHERE r.organization_id = o.id AND r.key = 'responsable_informatique'),
	now()
FROM "organizations" o
WHERE NOT EXISTS (
	SELECT 1 FROM "postes" x
	WHERE x.organization_id = o.id AND lower(x.libelle) = lower('Responsable informatique')
)
ON CONFLICT ("organization_id", "libelle") DO NOTHING;
--> statement-breakpoint
-- Un poste du même nom déjà présent, pas encore relié : il rejoint le rôle.
UPDATE "postes" p SET "role_id" = r.id, "role_propose_le" = coalesce(p.role_propose_le, now()), "updated_at" = now(), "version" = p.version + 1
FROM "roles" r
WHERE r.organization_id = p.organization_id AND r.key = 'responsable_informatique'
	AND lower(p.libelle) = lower('Responsable informatique') AND p.role_id IS NULL;
