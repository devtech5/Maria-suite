-- Accès d'après l'organigramme du bureau (propriétaire, 30 décembre 2026).
--
-- La réceptionniste saisit et imprime les demandes de congé et de permission ;
-- le supérieur hiérarchique, ou la direction, les accorde. Revient sur 0132 et
-- 0141 pour ce seul droit.
DELETE FROM "role_permissions" rp
USING "roles" r
WHERE rp.role_id = r.id
	AND rp.permission_key = 'conges.valider'
	AND NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		r.key ~ '^(poste-)?receptionniste(-modifie(-[0-9]+)?)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) = lower('Réceptionniste'))
	);
--> statement-breakpoint
-- L'assistant(e) de la PDG (DROITS_ASSISTANCE, src/lib/droits/roles-postes.ts).
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES
	('planning.direction.gerer'), ('planning.departement.valider'), ('taches.attribuer'),
	('courrier.imputer'), ('projet.consulter'), ('commercial.piece.consulter')
) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		r.key ~ '^(poste-)?assistant(-de-direction)?(-modifie(-[0-9]+)?)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) IN (lower('Assistant(e)'), lower('Assistant(e) de direction')))
	)
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
ON CONFLICT DO NOTHING;
