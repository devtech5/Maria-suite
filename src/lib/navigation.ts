import { definitionDroit, type Droit } from "@/lib/droits/catalogue";
import { REPRISE_OUVERTE } from "@/modules/reprise/calcul";
import { deLaDirection } from "@/lib/reglages";

/**
 * Carte des modules, partagée par la barre latérale et l'écran d'accueil.
 *
 * Une seule liste : un module ajouté ici apparaît aux deux endroits, sous le
 * même nom et dans le même groupe. Deux listes finiraient par diverger, et
 * l'accueil annoncerait un module que la barre ne connaît pas.
 */

export const CLES_ICONE = [
  "accueil", "maison", "tableau-de-bord", "validations", "enquetes", "securite",
  "commercial", "stock", "achats", "prestataires", "marches",
  "projets", "calculs", "missions", "actifs", "parc-auto", "parc-informatique",
  "comptabilite", "tresorerie",
  "personnel", "presences", "planning", "anniversaires", "contacts", "reglement", "guide", "support", "visiteurs", "courrier", "transmissions", "taches", "meeting", "messagerie", "boite-mail", "documents", "archives",
  "utilisateurs", "entreprise", "demarrage", "communication", "rapports", "journal", "bilan", "audit",
] as const;
export type CleIcone = (typeof CLES_ICONE)[number];

export interface EntreeModule {
  href: string;
  racine: string;
  libelle: string;
  /** Une phrase, pour la tuile de l'écran d'accueil. */
  description: string;
  /** Droit sans lequel l'entrée ne s'affiche pas. */
  droit: Droit;
  /** Un autre droit qui l'affiche aussi, du même module : la page y montre moins. */
  droitRestreint?: Droit;
  /** Clé d'icône, résolue par `components/coque/icone-module` : ce fichier reste sans React. */
  icone: CleIcone;
}

export interface GroupeModules {
  /** Clé stable du domaine. */
  cle: string;
  titre: string;
  /** Libellé court, pour un espace étroit. */
  court: string;
  icone: CleIcone;
  modules: EntreeModule[];
}

/**
 * Les domaines, dans l'ordre de la barre latérale.
 *
 * La barre montre chaque domaine en intertitre (FINANCE), ses entrées en
 * dessous (Comptabilité, Trésorerie), et chaque module garde ses sections en
 * pastilles (Écritures, Balance).
 *
 * Une entrée n'est pas forcément un module entier : « Clients », « Bon de caisse » ou
 * « Intervenants / manœuvres » ouvrent directement une section d'un module.
 * La barre allume l'entrée dont l'adresse correspond le plus précisément.
 *
 * L'accueil et le tableau de bord ne sont pas des modules : la barre les
 * ajoute en tête du Pilotage.
 */
export const GROUPES_MODULES: GroupeModules[] = [
  {
    cle: "pilotage",
    titre: "Pilotage",
    court: "Pilotage",
    icone: "tableau-de-bord",
    modules: [
      { href: "/rapports", racine: "/rapports", icone: "rapports", libelle: "Rapports", description: "Ventes, stock, trésorerie, paie : chaque module en chiffres, imprimable et exportable vers Excel.", droit: "rapports.consulter" },
    ],
  },
  {
    cle: "equipe",
    titre: "Équipe",
    court: "Équipe",
    icone: "messagerie",
    modules: [
      // Ouvert à tous (`DROITS_DE_TOUS`) : chacun branche sa propre adresse.
      { href: "/boite-mail", racine: "/boite-mail", icone: "boite-mail", libelle: "Boîte mail", description: "Vos e-mails, sans quitter l'application.", droit: "boite_mail.utiliser" },
      { href: "/messagerie", racine: "/messagerie", icone: "messagerie", libelle: "Messagerie", description: "Discussions privées et groupes de l'équipe.", droit: "messagerie.utiliser" },
      { href: "/communication", racine: "/communication", icone: "communication", libelle: "Messages groupés", description: "Envois aux clients et messages groupés.", droit: "communication.consulter" },
      { href: "/archives", racine: "/archives", icone: "archives", libelle: "Archives", description: "Votre espace d'archivage personnel, intègre et tracé.", droit: "archives.consulter" },
      { href: "/meeting", racine: "/meeting", icone: "meeting", libelle: "Meeting", description: "Réunions d'équipe à distance, en vidéo.", droit: "meeting.participer" },
      // Ouvert à tous (`DROITS_DE_TOUS`) : chacun lit ce qui lui est diffusé et peut rédiger.
      { href: "/pv", racine: "/pv", icone: "documents", libelle: "Procès-verbaux", description: "PV de réunion, comptes rendus et rapports diffusés au personnel.", droit: "pv.consulter" },
      // Ouvert à tous : chacun a le planning personnel, et l'anniversaire d'un collègue concerne toute l'équipe.
      { href: "/anniversaires", racine: "/anniversaires", icone: "anniversaires", libelle: "Anniversaires", description: "Les anniversaires des collègues, du jour et à venir.", droit: "planning.utiliser" },
      // Chaque rôle de personnel lit l'annuaire ; tenir les adresses et les numéros reste à `contacts.gerer`.
      { href: "/contacts", racine: "/contacts", icone: "contacts", libelle: "Contacts", description: "L'annuaire de l'entreprise : adresses e-mail professionnelles, services, personnel et numéros.", droit: "contacts.consulter" },
      // Ouvert à tous (`DROITS_DE_TOUS`) : le règlement s'impose à chacun.
      { href: "/reglement", racine: "/reglement", icone: "reglement", libelle: "Règlement intérieur", description: "Le règlement de l'entreprise, à relire à tout moment.", droit: "reglement.consulter" },
      // Ouvert à tous : il n'explique que les modules de chacun.
      { href: "/transmissions/recues", racine: "/transmissions/recues", icone: "transmissions", libelle: "Mes transmissions", description: "Les bordereaux qui vous sont adressés : accuser réception, rendre votre retour.", droit: "transmissions.recevoir" },
      { href: "/courrier/mon-courrier", racine: "/courrier/mon-courrier", icone: "courrier", libelle: "Mon courrier", description: "Le courrier qui vous est imputé : accuser réception, répondre.", droit: "courrier.recevoir" },
      // Ouvert à tous (`DROITS_DE_TOUS`) : chacun écrit, chaque département répond à ce qui lui est imputé.
      { href: "/courriers", racine: "/courriers", icone: "courrier", libelle: "Courriers", description: "Écrire ou importer un courrier sur papier à en-tête, l'imprimer, l'envoyer ou l'imputer à un département.", droit: "courrier.rediger" },
      // Ouvert à tous (`DROITS_DE_TOUS`) : chacun demande, chaque département répond à ce qui lui revient.
      { href: "/besoins", racine: "/besoins", icone: "achats", libelle: "Expression de besoins", description: "Demander du matériel ou un service : chaque besoin part au département concerné, qui vous répond.", droit: "besoins.exprimer" },
      { href: "/ordres-mission", racine: "/ordres-mission", icone: "missions", libelle: "Ordres de mission", description: "Envoyer un collaborateur en déplacement : le département émet, l'assistant(e) révise, la direction valide, la comptabilité met en paiement.", droit: "missions.ordre.emettre" },
      // Ouvert à tous : n'apparaissent que les projets où l'on est en poste (agent, superviseur) ou chef de projet.
      { href: "/terrain", racine: "/terrain", icone: "projets", libelle: "Mon terrain", description: "Les projets qui vous sont confiés : relevez sur place, avec photo et position GPS.", droit: "projet.terrain.collecter" },
      // Ouvert à tous (`DROITS_DE_TOUS`) : chacun donne son avis, signale un problème ou propose une idée.
      { href: "/support", racine: "/support", icone: "support", libelle: "Support", description: "Donner votre avis sur l'application, proposer une idée, signaler un problème, et suivre la réponse.", droit: "support.utiliser" },
      { href: "/guide", racine: "/guide", icone: "guide", libelle: "Guide d'utilisation", description: "Apprendre l'application module par module, avec un parcours et un quiz.", droit: "guide.consulter" },
    ],
  },
  {
    cle: "commerce",
    titre: "Commerce",
    court: "Commerce",
    icone: "commercial",
    modules: [
      { href: "/commercial", racine: "/commercial", icone: "commercial", libelle: "Clients", description: "Clients, devis, factures et encaissements.", droit: "tiers.fiche.consulter" },
      { href: "/commercial/prospection", racine: "/commercial/prospection", icone: "commercial", libelle: "Prospection", description: "Plans de prospection : zone, objectifs, prospects par type, visites et appels jusqu'au client.", droit: "commercial.prospection.planifier" },
      { href: "/commercial/affaires", racine: "/commercial/affaires", icone: "commercial", libelle: "Affaires", description: "Pipeline des ventes en colonnes, prévisions, entonnoir de conversion, devis et suivis à relancer.", droit: "commercial.prospection.planifier" },
      { href: "/commercial/activite", racine: "/commercial/activite", icone: "planning", libelle: "Activité commerciale", description: "Objectifs de la semaine, visites de chantier, rendez-vous, veille des chantiers et rapport du vendredi à la Gérance.", droit: "commercial.prospection.planifier" },
      { href: "/commercial/commerciaux", racine: "/commercial/commerciaux", icone: "commercial", libelle: "Commercial", description: "L'équipe commerciale : objectifs et commissions.", droit: "commercial.commission.gerer" },
      { href: "/commercial/fournisseurs", racine: "/commercial/fournisseurs", icone: "achats", libelle: "Fournisseurs", description: "Fiches fournisseurs, leurs factures et ce qui leur est dû.", droit: "tiers.fiche.consulter" },
      { href: "/commercial/factures", racine: "/commercial/factures", icone: "commercial", libelle: "Devis et factures", description: "Devis, factures et avoirs clients.", droit: "tiers.fiche.consulter" },
      { href: "/achats", racine: "/achats", icone: "achats", libelle: "Achats", description: "Commandes et factures fournisseurs.", droit: "achats.consulter" },
      { href: "/stock", racine: "/stock", icone: "stock", libelle: "Stock", description: "Articles, mouvements, inventaires et réapprovisionnement.", droit: "stock.article.consulter" },
    ],
  },
  {
    cle: "terrain",
    titre: "Terrain / BTP",
    court: "Terrain / BTP",
    icone: "projets",
    modules: [
      { href: "/projets", racine: "/projets", icone: "projets", libelle: "Projets", description: "Projets, budgets, dépenses, photos et preuves.", droit: "projet.consulter" },
      { href: "/projets/passations", racine: "/projets/passations", icone: "transmissions", libelle: "Nouveaux chantiers", description: "Les affaires gagnées que les commerciaux confient aux travaux : accepter le dossier ouvre le chantier.", droit: "projet.consulter" },
      { href: "/projets/visites", racine: "/projets/visites", icone: "rapports", libelle: "Rapports de visite", description: "La visite d'un site ou d'un terrain, saisie sur place avec ses photos, relue puis imprimée.", droit: "projet.consulter" },
      { href: "/projets/technicien", racine: "/projets/technicien", icone: "calculs", libelle: "Espace technicien", description: "Préparation de chaque chantier, rapport de la semaine, contrôles de qualité et de sécurité, réserves à lever.", droit: "projet.consulter" },
      { href: "/projets/suivi", racine: "/projets/suivi", icone: "validations", libelle: "Suivi des travaux", description: "La fiche journalière de chaque chantier : personnel, matériaux, matériels, quantités exécutées et avancement.", droit: "projet.consulter" },
      { href: "/projets/journal", racine: "/projets/journal", icone: "documents", libelle: "Journal de chantier", description: "Le journal de chaque chantier : météo, moyens, travaux réalisés, contrôles, incidents et observations.", droit: "projet.consulter" },
      { href: "/magasin", racine: "/magasin", icone: "stock", libelle: "Magasins de chantier", description: "Entrées, sorties et prêts du matériel et des matériaux, site par site, avec leurs magasiniers.", droit: "magasin.utiliser" },
      { href: "/calculs", racine: "/calculs", icone: "calculs", libelle: "Calculs chantier", description: "Béton et fer, agglos, carrelage, pente, escalier : les quantités d'un ouvrage.", droit: "calculs.utiliser" },
      { href: "/missions", racine: "/missions", icone: "missions", libelle: "Missions", description: "Missions assignées, étapes et preuves de terrain.", droit: "missions.consulter" },
      { href: "/prestataires", racine: "/prestataires", icone: "prestataires", libelle: "Prestataires", description: "Plombiers, photographes, monteurs : annuaire et prestations.", droit: "prestataires.consulter" },
      { href: "/rh/intervenants", racine: "/rh/intervenants", icone: "personnel", libelle: "Intervenants / manœuvres", description: "Maçons, manœuvres, tâcherons : pointage et bons de paiement.", droit: "personnes.consulter" },
      { href: "/enquetes", racine: "/enquetes", icone: "enquetes", libelle: "Enquêtes", description: "Satisfaction des clients et enquêtes de terrain.", droit: "enquetes.consulter" },
    ],
  },
  {
    cle: "biens",
    titre: "Actifs / Biens",
    court: "Actifs / Biens",
    icone: "actifs",
    modules: [
      { href: "/parc-auto", racine: "/parc-auto", icone: "parc-auto", libelle: "Parc auto", description: "Véhicules, pleins, consommation et vignettes.", droit: "parc_auto.consulter" },
      { href: "/parc-informatique", racine: "/parc-informatique", icone: "parc-informatique", libelle: "Parc informatique", description: "Ordinateurs, attributions et licences.", droit: "parc_informatique.consulter" },
      { href: "/actifs", racine: "/actifs", icone: "actifs", libelle: "Matériels", description: "Engins et matériel : interventions et échéances.", droit: "actifs.consulter" },
      { href: "/moyens-generaux", racine: "/moyens-generaux", icone: "stock", libelle: "Moyens généraux", description: "Fournitures de bureau et entretien des locaux.", droit: "moyens_generaux.consulter" },
    ],
  },
  {
    cle: "rh",
    titre: "Ressources humaines",
    court: "RH",
    icone: "personnel",
    modules: [
      { href: "/rh", racine: "/rh", icone: "personnel", libelle: "Personnel", description: "Collaborateurs, intervenants, dossiers et paie.", droit: "personnes.consulter" },
      { href: "/presences", racine: "/presences", icone: "presences", libelle: "Présences et congés", description: "Pointage à la connexion, retards, congés et soldes.", droit: "conges.demander" },
      { href: "/planning", racine: "/planning", icone: "planning", libelle: "Planning", get description() { return `Qui fait quoi et qui est disponible, l'agenda ${deLaDirection()}, les plannings des départements.`; }, droit: "planning.utiliser" },
      { href: "/taches", racine: "/taches", icone: "taches", libelle: "Tâches", description: "Ce qui est à faire, par qui et pour quand.", droit: "taches.consulter" },
    ],
  },
  {
    cle: "finance",
    titre: "Finance",
    court: "Finance",
    icone: "comptabilite",
    modules: [
      { href: "/comptabilite", racine: "/comptabilite", icone: "comptabilite", libelle: "Comptabilité", description: "Écritures SYSCOHADA, balance et déclarations.", droit: "comptabilite.ecriture.consulter" },
      // Les comptes et la banque : qui ne fait que demander des bons (tout le
      // monde) n'y voit que la caisse, que « Bon de caisse » ouvre déjà.
      { href: "/tresorerie", racine: "/tresorerie", icone: "tresorerie", libelle: "Trésorerie", description: "Caisses, banques, bons et plan de trésorerie.", droit: "tresorerie.consulter" },
      { href: "/paie", racine: "/paie", icone: "personnel", libelle: "Paie", description: "Préparer, valider et payer la paie du mois : bulletins, CNPS et impôt sur salaire.", droit: "personnes.paie.preparer" },
      { href: "/perdiem", racine: "/perdiem", icone: "tresorerie", libelle: "Perdiem", description: "Barème des montants par jour, perdiem des collaborateurs en mission : attribution et paiement.", droit: "perdiem.consulter" },
      // Ouvert à tous (`DROITS_DE_TOUS`) : chacun demande ses dépenses de caisse.
      { href: "/tresorerie/caisse", racine: "/tresorerie/caisse", icone: "tresorerie", libelle: "Bon de caisse", description: "Bons de caisse : demande, validation et décaissement.", droit: "tresorerie.bon.demander" },
      // Ouvert à tous : chaque département prépare et suit le sien.
      { href: "/budgets", racine: "/budgets", icone: "comptabilite", libelle: "Budgets", description: "Le budget de votre département : le préparer, le faire valider par la direction puis la comptabilité, suivre ce qui est dépensé.", droit: "budgets.consulter" },
    ],
  },
  {
    cle: "archives",
    titre: "Archives",
    court: "Archives",
    icone: "archives",
    modules: [
      { href: "/archives/dossiers", racine: "/archives/dossiers", icone: "archives", libelle: "Dossiers", description: "Dossiers partagés de l'entreprise.", droit: "archives.consulter" },
      { href: "/documents", racine: "/documents", icone: "documents", libelle: "Fichiers", description: "Pièces rattachées aux fiches et leurs échéances.", droit: "documents.consulter" },
      { href: "/documents/signatures", racine: "/documents/signatures", icone: "documents", libelle: "Signatures", description: "Faire signer un document au doigt, en interne ou par un prestataire, avec certificat de preuve.", droit: "documents.signature.demander" },
      { href: "/signatures", racine: "/signatures", icone: "documents", libelle: "Documents signés", description: "Le registre de tout ce qui a été signé : fiches, documents déposés, procès-verbaux.", droit: "documents.signature.signer" },
      { href: "/transmissions", racine: "/transmissions", icone: "transmissions", libelle: "Transmissions", description: "Bordereaux de transmission : entre services, vers une entreprise, ou attendus d'elle.", droit: "transmissions.emettre" },
      { href: "/courrier", racine: "/courrier", icone: "courrier", libelle: "Courrier et colis", description: "Registre des plis arrivés et partis, imputation, décharges.", droit: "courrier.consulter" },
    ],
  },
  {
    cle: "securite",
    titre: "Sécurité",
    court: "Sécurité",
    icone: "securite",
    modules: [
      { href: "/securite", racine: "/securite", icone: "securite", libelle: "Caméras", description: "Caméras des magasins, entrepôts et bureaux en direct.", droit: "securite.consulter" },
      // Une seule entrée pour l'accueil et pour qui annonce un rendez-vous : le
      // module ouvre à chacun ses onglets (`visiteurs/layout.tsx`), et qui
      // n'accueille pas arrive directement sur ses rendez-vous.
      { href: "/visiteurs", racine: "/visiteurs", icone: "visiteurs", libelle: "Visiteurs", description: "Rendez-vous annoncés, entrées et sorties, pièce d'identité, badge, présents à l'instant.", droit: "visiteurs.annoncer" },
    ],
  },
  {
    cle: "administration",
    titre: "Administration",
    court: "Administration",
    icone: "entreprise",
    modules: [
      // La vue d'ensemble de la PDG et de ses associés ; le bilan comptable (actif, passif) reste dans Comptabilité › États financiers.
      { href: "/bilan", racine: "/bilan", icone: "bilan", libelle: "Bilan", description: "L'entreprise d'un seul regard : chantiers, finances, clients, équipe et pôles, comparés au point précédent.", droit: "bilan.consulter" },
      { href: "/audit", racine: "/audit", icone: "audit", libelle: "Audit interne", description: "Ce qu'un contrôle des impôts, de la CNPS ou du travail relèverait, et qui le corrige.", droit: "audit.consulter" },
      { href: "/entreprise", racine: "/entreprise", icone: "entreprise", libelle: "Entreprise", description: "Identité, numérotation et sécurité.", droit: "organisation.parametres.gerer" },
      { href: "/consultants", racine: "/consultants", icone: "prestataires", libelle: "Consultants", description: "Cabinet comptable, QHSE, juridique : contrats, missions, rapports et recommandations à appliquer.", droit: "consultants.consulter" },
      { href: "/marches", racine: "/marches", icone: "marches", libelle: "Marchés et conventions", description: "Appels d'offres, consultations et conventions.", droit: "marches.consulter" },
      { href: "/contrats", racine: "/contrats", icone: "documents", libelle: "Contrats", description: "Contrats des collaborateurs et des fournisseurs, échéances en tête.", droit: "personnes.consulter" },
      { href: "/membres", racine: "/membres", icone: "utilisateurs", libelle: "Utilisateurs", description: "Comptes, rôles et accès.", droit: "organisation.membre.gerer" },
      // Le journal suit les utilisateurs : qui a fait quoi se lit à côté de qui a accès à quoi.
      { href: "/journal", racine: "/journal", icone: "journal", libelle: "Journal d'activité", description: "Qui a fait quoi, et quand.", droit: "organisation.journal.consulter", droitRestreint: "organisation.journal.equipe" },
      // Réservée au propriétaire : la page et ses actions le revérifient, au-delà de ce droit.
      { href: "/donnees", racine: "/donnees", icone: "documents", libelle: "Données", description: "Toutes les lignes de tous les modules : voir, modifier, désactiver, supprimer.", droit: "organisation.parametres.gerer" },
      ...(REPRISE_OUVERTE
        ? [{ href: "/demarrage", racine: "/demarrage", icone: "demarrage", libelle: "Démarrage", description: "Reprise de l'existant : articles, tiers, soldes.", droit: "organisation.reprise.importer" } satisfies EntreeModule]
        : []),
    ],
  },
];

/**
 * Raccourcis personnels du menu de compte.
 *
 * Ils pointent vers des modules, et disparaissent donc avec eux : « Mes
 * documents » sur un module fermé mène à un écran d'attente, ce qui est pire
 * qu'une entrée absente.
 */
/**
 * L'ordre des secteurs sur l'écran d'accueil : la finance d'abord, puis les
 * départements. Un domaine absent de la liste se range à la fin, dans l'ordre
 * de la barre, pour qu'un nouveau domaine ne disparaisse jamais de l'accueil.
 */
export const ORDRE_SECTEURS_ACCUEIL = ["finance", "pilotage", "commerce", "rh", "terrain", "biens", "archives", "securite", "administration", "equipe"] as const;

export function ordonnerSecteurs<T extends { cle: string }>(groupes: T[]): T[] {
  const rang = (cle: string) => {
    const i = (ORDRE_SECTEURS_ACCUEIL as readonly string[]).indexOf(cle);
    return i === -1 ? ORDRE_SECTEURS_ACCUEIL.length : i;
  };
  return groupes.map((g, i) => ({ g, i })).sort((a, b) => rang(a.g.cle) - rang(b.g.cle) || a.i - b.i).map(({ g }) => g);
}

export const RACCOURCIS_COMPTE: { href: string; libelle: string; module: string }[] = [
  { href: "/taches", libelle: "Mes tâches", module: "taches" },
  { href: "/planning/moi", libelle: "Mon planning", module: "planning" },
  { href: "/meeting", libelle: "Mes réunions", module: "meeting" },
  { href: "/a-signer", libelle: "À signer", module: "documents" },
  { href: "/documents", libelle: "Mes documents", module: "documents" },
  { href: "/archives", libelle: "Mes archives", module: "archives" },
  { href: "/rh", libelle: "Ressources humaines", module: "personnes" },
  { href: "/mot-de-passe", libelle: "Changer de mot de passe", module: "organisation" },
  { href: "/double-verification", libelle: "Double vérification", module: "organisation" },
];

/** Les raccourcis du menu de compte dont le module est ouvert et l'écran pas masqué au compte. */
export function raccourcisCompte(
  modulesOuverts: Iterable<string>,
  masquees: readonly string[] = [],
): { href: string; libelle: string }[] {
  const ouverts = new Set([...modulesOuverts, "organisation"]);
  return RACCOURCIS_COMPTE.filter((r) => ouverts.has(r.module) && !cheminMasque(r.href, masquees)).map(
    ({ href, libelle }) => ({ href, libelle }),
  );
}

/**
 * Les groupes tels que la session les voit : une entrée s'affiche si le rôle
 * l'autorise ET si son module est ouvert sur l'instance. Un groupe vide
 * disparaît : un titre seul n'informe de rien.
 *
 * Du confort, pas une protection — chaque module revérifie son droit.
 */
export function groupesVisibles(
  droits: Iterable<Droit>,
  modulesOuverts: Iterable<string>,
  /** Entrées masquées pour le compte par l'administrateur (`href`). */
  masquees: readonly string[] = [],
): GroupeModules[] {
  const accordes = new Set(droits);
  // Le transverse (utilisateurs, mot de passe) n'est pas un module : toujours ouvert.
  const ouverts = new Set([...modulesOuverts, "organisation"]);
  return GROUPES_MODULES.map((g) => ({
    ...g,
    modules: g.modules.filter(
      (m) => (accordes.has(m.droit) || (m.droitRestreint !== undefined && accordes.has(m.droitRestreint))) && ouverts.has(definitionDroit(m.droit).moduleKey) && !masquees.includes(m.href),
    ),
  })).filter((g) => g.modules.length > 0);
}

/** Toutes les entrées du menu, dans l'ordre de la carte. */
export const TOUTES_LES_ENTREES: readonly EntreeModule[] = GROUPES_MODULES.flatMap((g) => g.modules);

/**
 * Une entrée se masque pour un compte, sauf celles de l'administration
 * (Utilisateurs, Entreprise, Journal…) : le transverse ne se restreint pas,
 * et ses écrans sont déjà réservés à qui administre.
 */
export function entreeMasquable(entree: Pick<EntreeModule, "droit">): boolean {
  return definitionDroit(entree.droit).moduleKey !== "organisation";
}

/** La fiche d'un objet : un segment de chemin qui est un identifiant. */
const SEGMENT_IDENTIFIANT = /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/|$)/i;

function moduleDeLEntree(href: string): string | undefined {
  const entree = TOUTES_LES_ENTREES.find((e) => e.href === href);
  return entree ? definitionDroit(entree.droit).moduleKey : undefined;
}

/**
 * Vrai si ce chemin relève d'une entrée masquée pour le compte : la page ne
 * s'ouvre pas, même par son adresse. L'entrée la plus précise décide
 * (`entreeCourante`) : masquer « Trésorerie » laisse « Bon de caisse ».
 *
 * Une exception : la fiche d'un objet (`…/<identifiant>`) reste ouverte si
 * une AUTRE entrée du même module est visible. « Mon courrier » ouvre le pli
 * imputé sous `/courrier/<id>`, « Mes transmissions » le bordereau sous
 * `/transmissions/<id>`, « Mon terrain » le projet : masquer le registre ne
 * doit pas fermer ce que chacun reçoit. Les droits, eux, s'appliquent
 * toujours ; masquer ne fait que retirer.
 */
export function cheminMasque(chemin: string, masquees: readonly string[]): boolean {
  if (masquees.length === 0) return false;
  // Un lien peut porter sa recherche (« /stock?alerte=1 ») : seul le chemin compte.
  chemin = chemin.split(/[?#]/)[0];
  const href = entreeCourante(chemin, [...TOUTES_LES_ENTREES]);
  if (!href || !masquees.includes(href)) return false;
  if (SEGMENT_IDENTIFIANT.test(chemin)) {
    const cleModule = moduleDeLEntree(href);
    const autreVisible = TOUTES_LES_ENTREES.some(
      (e) => e.href !== href && !masquees.includes(e.href) && definitionDroit(e.droit).moduleKey === cleModule,
    );
    if (autreVisible) return false;
  }
  return true;
}

/** Un chemin relève d'une entrée s'il est sa racine ou s'il descend d'elle — « /stockage » n'est pas « /stock ». */
export function relevDe(chemin: string, racine: string): boolean {
  if (racine === "/") return chemin === "/";
  return chemin === racine || chemin.startsWith(`${racine}/`);
}

/**
 * Le domaine de la page courante, parmi ceux que la session voit. Le tableau
 * de bord relève du Pilotage. Nul pour une page hors de toute carte : la barre
 * n'allume alors aucun domaine plutôt que d'en désigner un au hasard.
 */
export function domaineDe(chemin: string, groupes: GroupeModules[]): string | null {
  if (relevDe(chemin, "/")) return "pilotage";
  // L'entrée la plus précise l'emporte : « /commercial/fournisseurs » relève
  // du Service Achat, pas de Commercial dont il est pourtant une sous-page.
  let meilleur: { cle: string; longueur: number } | null = null;
  for (const g of groupes) {
    for (const m of g.modules) {
      if (relevDe(chemin, m.racine) && (!meilleur || m.racine.length > meilleur.longueur)) {
        meilleur = { cle: g.cle, longueur: m.racine.length };
      }
    }
  }
  return meilleur?.cle ?? null;
}

/**
 * L'entrée à allumer pour la page courante : la plus précise parmi celles
 * offertes. Sur /tresorerie/caisse, « Bon de caisse » et non « Trésorerie » ; sur
 * /commercial/fournisseurs, « Fournisseurs » et non « Clients ». Nulle pour
 * une page hors de toute carte (mot de passe, fiche isolée).
 */
export function entreeCourante(chemin: string, entrees: Pick<EntreeModule, "href" | "racine">[]): string | null {
  let meilleure: { href: string; longueur: number } | null = null;
  for (const e of entrees) {
    if (relevDe(chemin, e.racine) && (!meilleure || e.racine.length > meilleure.longueur)) {
      meilleure = { href: e.href, longueur: e.racine.length };
    }
  }
  return meilleure?.href ?? null;
}

export const TABLEAU_DE_BORD = "/";
export const ACCUEIL = "/accueil";
export const BIENVENUE = "/bienvenue";

/**
 * Où aller après connexion : la page demandée avant d'être renvoyé à la
 * connexion, sinon le tableau de bord. Seul un chemin interne est suivi — une
 * adresse absolue ou `//hote` ferait de la connexion un tremplin vers un site
 * tiers. `/accueil` ne compte pas comme une page demandée : c'est l'adresse
 * d'ouverture de l'application installée (`manifest.ts`).
 */
export function destinationApresConnexion(suite: unknown): string {
  if (typeof suite !== "string") return TABLEAU_DE_BORD;
  if (!/^\/(?![/\\])/.test(suite) || suite.length > 500) return TABLEAU_DE_BORD;
  const chemin = suite.split(/[?#]/)[0];
  if ([ACCUEIL, BIENVENUE, "/connexion"].some((racine) => relevDe(chemin, racine))) return TABLEAU_DE_BORD;
  return suite;
}

/** L'écran de bienvenue, qui mène ensuite à la page demandée ou au tableau de bord. */
export function bienvenueApresConnexion(suite: unknown): string {
  const destination = destinationApresConnexion(suite);
  return destination === TABLEAU_DE_BORD ? BIENVENUE : `${BIENVENUE}?suite=${encodeURIComponent(destination)}`;
}
