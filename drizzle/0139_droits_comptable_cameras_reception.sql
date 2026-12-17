-- Droits demandés par le propriétaire le 17 décembre 2026.
--
-- Les rôles FOURNIS (Comptable, Gérant, Accueil / sécurité...) tirent leurs
-- droits du code (src/lib/droits/catalogue.ts) : rien à écrire pour eux. Les
-- rôles COMPOSÉS (postes, copies modifiées d'un rôle fourni) portent les leurs
-- dans role_permissions : on les met à jour ici.
--
-- 1. Caméras : retirées de tout rôle composé sauf PDG et responsable
--    informatique (et communication). Le code les refuse de toute façon
--    (rolePeutVoirCameras) ; la base suit, pour que l'onglet Rôles dise vrai.
DELETE FROM "role_permissions" rp
USING "roles" r
WHERE rp.role_id = r.id
	AND rp.permission_key IN ('securite.consulter', 'securite.visionner', 'securite.gerer', 'securite.fiche.supprimer')
	AND NOT (
		regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
		~ '^(poste )?(proprietaire|pdg|responsable informatique( et communication)?)( modifie( [0-9]+)?)?$'
	);
--> statement-breakpoint
-- ... et données aux rôles composés de la PDG et du responsable informatique
-- et communication.
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES
	('securite.consulter'), ('securite.visionner'), ('securite.gerer'), ('securite.fiche.supprimer')
) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND regexp_replace(lower(r.key), '[^a-z0-9]+', ' ', 'g')
		~ '^(poste )?(pdg|responsable informatique( et communication)?)( modifie( [0-9]+)?)?$'
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- 2. Comptable : la main sur toute la rubrique Finance. Le rôle fourni la
--    tient du code ; une copie modifiée (« comptable-modifie ») la reçoit ici.
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES
	('comptabilite.ecriture.consulter'), ('comptabilite.ecriture.enregistrer'), ('comptabilite.fiscalite.declarer'),
	('comptabilite.exercice.cloturer'), ('rapports.consulter'),
	('tresorerie.consulter'), ('tresorerie.compte.gerer'), ('tresorerie.compte.supprimer'), ('tresorerie.virement.saisir'),
	('tresorerie.bon.demander'), ('tresorerie.bon.approuver'), ('tresorerie.bon.administrer'),
	('tresorerie.commande.administrer'), ('tresorerie.avance.administrer'), ('tresorerie.caisse.tenir'),
	('tresorerie.rapprocher'), ('tresorerie.mouvement.saisir'), ('tresorerie.charges.gerer'),
	('personnes.consulter'), ('personnes.paie.preparer'), ('personnes.paie.valider'),
	('personnes.paie.administrer'), ('personnes.paie.payer'),
	('perdiem.consulter'), ('perdiem.gerer')
) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND r.key ~ '^comptable-modifie(-[0-9]+)?$'
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- 3. Réceptionniste : enregistrer un visiteur et son arrivée dans tous les
--    points d'accueil (et en créer un), déposer un fichier soumis à
--    approbation (demande de signature).
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT r.id, d.cle
FROM "roles" r
CROSS JOIN (VALUES
	('visiteurs.accueillir'), ('visiteurs.annoncer'), ('visiteurs.superviser'),
	('documents.consulter'), ('documents.gerer'), ('documents.signature.demander')
) AS d(cle)
WHERE NOT r.is_system
	AND r.deleted_at IS NULL
	AND (r.key = 'receptionniste' OR r.id IN (SELECT p.role_id FROM "postes" p WHERE lower(p.libelle) = lower('Réceptionniste')))
	AND EXISTS (SELECT 1 FROM "permissions" p WHERE p.key = d.cle)
ON CONFLICT DO NOTHING;
