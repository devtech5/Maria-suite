-- Services demandés par la direction, à la suite de ceux déjà en place
-- (SERVICES_DE_DEPART, src/modules/personnes/services.ts). Un service déjà
-- présent sous ce nom (casse ignorée) ou ce sigle n'est pas doublé.
INSERT INTO "services" ("organization_id", "code", "libelle", "pole", "mission", "ordre")
SELECT o.id, s.code, s.libelle, 'metiers', s.mission,
	(SELECT coalesce(max(x.ordre), 0) FROM "services" x WHERE x.organization_id = o.id) + s.rang
FROM "organizations" o
CROSS JOIN (VALUES
	('PBTP', 'Pôle BTP', 'Activité bâtiment et travaux publics : coordination des études, des chantiers et du contrôle des ouvrages.', 1),
	('PMIN', 'Pôle minier', 'Activité minière : permis, prospection, exploitation et suivi des sites.', 2),
	('CPRF', 'Conception de projet et recherche de partenaire financier', 'Montage des projets, recherche de partenaires financiers, bailleurs et investisseurs.', 3)
) AS s(code, libelle, mission, rang)
WHERE NOT EXISTS (
	SELECT 1 FROM "services" x
	WHERE x.organization_id = o.id AND (lower(x.libelle) = lower(s.libelle) OR x.code = s.code)
)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Le poste d'architecte d'intérieur, en fin de liste, rangé au bureau
-- d'études. Son rôle dans « Utilisateurs » se pose au démarrage
-- (src/db/roles-postes.ts).
INSERT INTO "postes" ("organization_id", "libelle", "ordre", "service_id")
SELECT o.id, 'Architecte d''intérieur',
	(SELECT coalesce(max(x.ordre), 0) + 1 FROM "postes" x WHERE x.organization_id = o.id),
	(SELECT s.id FROM "services" s WHERE s.organization_id = o.id AND s.code = 'BET' AND s.deleted_at IS NULL)
FROM "organizations" o
WHERE NOT EXISTS (
	SELECT 1 FROM "postes" x
	WHERE x.organization_id = o.id AND lower(x.libelle) = lower('Architecte d''intérieur')
)
ON CONFLICT ("organization_id", "libelle") DO NOTHING;
