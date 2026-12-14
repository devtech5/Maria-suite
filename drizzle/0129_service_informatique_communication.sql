-- Service « Informatique et communication » demandé par la direction, à la
-- suite de ceux déjà en place (SERVICES_DE_DEPART,
-- src/modules/personnes/services.ts). Les services « Informatique » et
-- « Communication et événementiel » restent. Un service déjà présent sous ce
-- nom (casse ignorée) ou ce sigle n'est pas doublé.
INSERT INTO "services" ("organization_id", "code", "libelle", "pole", "mission", "ordre")
SELECT o.id, 'DSIC', 'Informatique et communication', 'support',
	'Systèmes d''information, parc informatique et réseau, outils numériques, communication interne et externe.',
	(SELECT coalesce(max(x.ordre), 0) + 1 FROM "services" x WHERE x.organization_id = o.id)
FROM "organizations" o
WHERE NOT EXISTS (
	SELECT 1 FROM "services" x
	WHERE x.organization_id = o.id AND (lower(x.libelle) = lower('Informatique et communication') OR x.code = 'DSIC')
)
ON CONFLICT DO NOTHING;
