-- Demande de la direction, 30 décembre 2026 : l'assistant(e) de la PDG lit le
-- journal des connexions et des gestes de son équipe, d'après l'organigramme.
-- Le droit va aussi à la PDG, qui n'attribue qu'un rôle dont elle détient tous
-- les droits, et aux copies modifiées du responsable informatique, qui les a tous.
INSERT INTO "permissions" ("key", "module_key", "label", "description")
VALUES ('organisation.journal.equipe', 'organisation', 'Consulter le journal de son équipe', 'Voir les connexions et les gestes de ceux qui dépendent de soi dans l''organigramme, sans le détail de ce qui a été modifié.')
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, 'organisation.journal.equipe'
FROM "roles" r
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (
		r.key ~ '^(poste-)?(pdg|assistant(-de-direction)?)(-modifie(-[0-9]+)?)?$'
		OR r.key ~ '^responsable_informatique-modifie(-[0-9]+)?$'
		OR r.id IN (SELECT p.role_id FROM "postes" p WHERE p.role_id IS NOT NULL AND lower(p.libelle) IN (lower('PDG'), lower('Assistant(e)'), lower('Assistant(e) de direction')))
	)
ON CONFLICT DO NOTHING;
