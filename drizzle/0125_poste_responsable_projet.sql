-- Le poste « Responsable projet », en fin de liste, rangé au service
-- Conception de projets et financement, à côté du chef de projet. Son rôle
-- dans « Utilisateurs » (composé, droits du chef de projet) se pose au
-- démarrage (src/db/roles-postes.ts).
INSERT INTO "postes" ("organization_id", "libelle", "ordre", "service_id")
SELECT o.id, 'Responsable projet',
	(SELECT coalesce(max(x.ordre), 0) + 1 FROM "postes" x WHERE x.organization_id = o.id),
	(SELECT s.id FROM "services" s WHERE s.organization_id = o.id AND s.code = 'IPF' AND s.deleted_at IS NULL)
FROM "organizations" o
WHERE NOT EXISTS (
	SELECT 1 FROM "postes" x
	WHERE x.organization_id = o.id AND lower(x.libelle) = lower('Responsable projet')
)
ON CONFLICT ("organization_id", "libelle") DO NOTHING;
