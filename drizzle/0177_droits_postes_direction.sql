-- Demande de la direction, 30 décembre 2026 : un tableau de bord à chaque
-- niveau. DRH, directeur technique, DSI et RSI n'étaient pas reconnus : leur
-- rôle est né avec le compte de base, donc un tableau vide. Il reçoit ici les
-- droits de sa famille (src/lib/droits/roles-postes.ts), sauf si quelqu'un
-- l'a déjà composé à la main : un droit hors de ceux de sa naissance suffit
-- pour n'y rien toucher.
-- DRH
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES ('personnes.consulter'), ('personnes.salarie.gerer'), ('personnes.dossier.consulter'), ('personnes.dossier.gerer'), ('personnes.intervenant.gerer'), ('personnes.pointage.saisir'), ('personnes.paie.preparer'), ('conges.valider'), ('presences.consulter'), ('planning.equipe.consulter'), ('taches.rapport.suivre'), ('perdiem.consulter'), ('boite_mail.utiliser'), ('transmissions.emettre')) AS d(cle)
WHERE NOT r.is_system AND r.deleted_at IS NULL
	AND r.key ~ '^(drh|direct(eur|rice)-(des-)?(ressources-humaines|rh))$'
	AND EXISTS (SELECT 1 FROM "postes" p WHERE p.role_id = r.id)
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
	AND NOT EXISTS (
		SELECT 1 FROM "role_permissions" x
		WHERE x.role_id = r.id AND x.permission_key NOT IN ('missions.consulter', 'missions.terrain.saisir', 'tresorerie.bon.demander', 'visiteurs.annoncer', 'archives.consulter', 'archives.deposer', 'taches.consulter', 'taches.executer', 'conges.demander', 'planning.utiliser', 'contacts.consulter', 'messagerie.utiliser', 'meeting.participer', 'personnes.consulter', 'personnes.salarie.gerer', 'personnes.dossier.consulter', 'personnes.dossier.gerer', 'personnes.intervenant.gerer', 'personnes.pointage.saisir', 'presences.consulter', 'planning.equipe.consulter', 'boite_mail.utiliser', 'transmissions.emettre', 'reglement.consulter', 'guide.consulter', 'courrier.recevoir', 'courrier.rediger', 'transmissions.recevoir', 'besoins.exprimer', 'magasin.utiliser', 'projet.terrain.collecter', 'pv.consulter', 'pv.rediger', 'documents.signature.signer', 'budgets.consulter', 'budgets.preparer')
	)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Directeur technique
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES ('projet.consulter'), ('projet.gerer'), ('projet.dqe.gerer'), ('projet.ouvrages.gerer'), ('calculs.utiliser'), ('missions.mission.gerer'), ('personnes.consulter'), ('personnes.pointage.saisir'), ('prestataires.consulter'), ('actifs.consulter'), ('actifs.intervention.saisir'), ('depense.demander'), ('taches.attribuer'), ('planning.equipe.consulter'), ('transmissions.emettre'), ('projet.terrain.collecter'), ('documents.consulter')) AS d(cle)
WHERE NOT r.is_system AND r.deleted_at IS NULL
	AND r.key ~ '^direct(eur|rice)-technique$'
	AND EXISTS (SELECT 1 FROM "postes" p WHERE p.role_id = r.id)
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
	AND NOT EXISTS (
		SELECT 1 FROM "role_permissions" x
		WHERE x.role_id = r.id AND x.permission_key NOT IN ('missions.consulter', 'missions.terrain.saisir', 'tresorerie.bon.demander', 'visiteurs.annoncer', 'archives.consulter', 'archives.deposer', 'taches.consulter', 'taches.executer', 'conges.demander', 'planning.utiliser', 'contacts.consulter', 'messagerie.utiliser', 'meeting.participer', 'reglement.consulter', 'guide.consulter', 'courrier.recevoir', 'courrier.rediger', 'transmissions.recevoir', 'besoins.exprimer', 'magasin.utiliser', 'projet.terrain.collecter', 'pv.consulter', 'pv.rediger', 'boite_mail.utiliser', 'documents.signature.signer', 'budgets.consulter', 'budgets.preparer', 'planning.equipe.consulter')
	)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- DSI
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES ('parc_informatique.consulter'), ('parc_informatique.equipement.gerer'), ('parc_informatique.licence.gerer'), ('documents.consulter'), ('taches.attribuer'), ('transmissions.emettre')) AS d(cle)
WHERE NOT r.is_system AND r.deleted_at IS NULL
	AND r.key ~ '^(dsi|rsi|rssi|(direct(eur|rice)|responsable)-(des-|du-)?systemes?-d-information)$'
	AND EXISTS (SELECT 1 FROM "postes" p WHERE p.role_id = r.id)
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
	AND NOT EXISTS (
		SELECT 1 FROM "role_permissions" x
		WHERE x.role_id = r.id AND x.permission_key NOT IN ('missions.consulter', 'missions.terrain.saisir', 'tresorerie.bon.demander', 'visiteurs.annoncer', 'archives.consulter', 'archives.deposer', 'taches.consulter', 'taches.executer', 'conges.demander', 'planning.utiliser', 'contacts.consulter', 'messagerie.utiliser', 'meeting.participer', 'parc_informatique.consulter', 'parc_informatique.equipement.gerer', 'parc_informatique.licence.gerer', 'reglement.consulter', 'guide.consulter', 'courrier.recevoir', 'courrier.rediger', 'transmissions.recevoir', 'besoins.exprimer', 'magasin.utiliser', 'projet.terrain.collecter', 'pv.consulter', 'pv.rediger', 'boite_mail.utiliser', 'documents.signature.signer', 'budgets.consulter', 'budgets.preparer', 'planning.equipe.consulter')
	)
ON CONFLICT DO NOTHING;
