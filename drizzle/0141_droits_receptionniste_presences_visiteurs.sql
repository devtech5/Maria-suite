-- Demande du propriétaire, 18 décembre 2026 : la réceptionniste a la main
-- entière sur deux modules, Présences et congés et Visiteurs (ajouter,
-- modifier, afficher, imprimer), y compris pour reprendre les cahiers papier
-- (visites passées, présences depuis l'ouverture de l'entreprise).
--
-- Le rôle composé « Réceptionniste » porte ses droits dans role_permissions :
-- on s'assure qu'il les a tous, même si une copie modifiée en avait perdu.
-- Idempotent.
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES
	('presences.consulter'), ('presences.gerer'), ('presences.pointage.administrer'),
	('conges.demander'), ('conges.valider'), ('conges.administrer'), ('conges.permission.administrer'),
	('visiteurs.accueillir'), ('visiteurs.annoncer'), ('visiteurs.superviser')
) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		r.key ~ '^(poste-)?receptionniste(-modifie(-[0-9]+)?)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) = lower('Réceptionniste'))
	)
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
ON CONFLICT DO NOTHING;
