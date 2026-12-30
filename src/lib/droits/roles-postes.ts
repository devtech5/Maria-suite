/**
 * Le rôle d'accès que reçoit chaque poste de travail.
 *
 * Chaque poste du référentiel (`postes`) est proposé comme rôle dans
 * « Utilisateurs ». Deux cas :
 *
 *   · le poste est un rôle fourni sous un autre accord — « Commercial(e) »
 *     et « Commercial », « Responsable des ressources humaines » et
 *     « Responsable RH » : il s'y rattache, sans doublon dans la liste ;
 *   · sinon, un rôle COMPOSÉ porte son nom, avec les droits du compte de
 *     base (Collaborateur) et ceux de sa famille de métier. Composé et non
 *     fourni : l'entreprise en recompose les droits dans l'onglet Rôles.
 *
 * Fichier sans base ni React, comme le catalogue : ce qui se décide ici se
 * teste sans PostgreSQL.
 */

import { DROITS_CAMERAS, presetRole, PRESETS_ROLES, type Droit, type PresetRole } from "./catalogue";
import { deLaDirection } from "@/lib/reglages";

/**
 * Le libellé réduit à ses mots : minuscules, sans accents, sans marque du
 * féminin entre parenthèses. « Directeur(trice) général(e) » donne
 * « directeur general », « Magasinier(ère) » donne « magasinier ».
 */
export function motsDuLibelle(libelle: string): string {
  return libelle
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Postes qui sont un rôle fourni sous un autre nom. */
const ALIAS_PRESETS: Readonly<Record<string, string>> = {
  "responsable des ressources humaines": "responsable_rh",
  "responsable ressources humaines": "responsable_rh",
};

/** Le rôle fourni auquel le poste revient, ou `undefined`. Jamais celui du propriétaire. */
export function presetDuPoste(libelle: string): PresetRole | undefined {
  const mots = motsDuLibelle(libelle);
  if (!mots) return undefined;
  const alias = ALIAS_PRESETS[mots];
  if (alias) return presetRole(alias);
  return (PRESETS_ROLES as readonly PresetRole[]).find((p) => p.cle !== "proprietaire" && motsDuLibelle(p.nom) === mots);
}

function droitsDe(cle: string): readonly Droit[] {
  const preset = presetRole(cle);
  if (!preset) throw new Error(`Rôle fourni inconnu : ${cle}`);
  return preset.droits;
}

/**
 * Ce que la réception tient en plus du secrétariat : présences, congés et
 * planning de l'équipe (15 décembre 2026) ; puis, le 17 décembre, les
 * visiteurs de tous les points d'accueil (enregistrer un visiteur, son
 * arrivée, créer l'accueil s'il manque) et le dépôt d'un fichier soumis à
 * l'approbation d'un signataire. Le 18 décembre, la main entière sur
 * Présences et congés et sur Visiteurs (ajouter, modifier, afficher,
 * imprimer), cahiers papier repris compris (migration 0141). Le 30 décembre,
 * d'après l'organigramme : elle saisit les demandes, leur responsable les
 * accorde. « conges.valider » lui est retiré (migration 0176).
 */
export const DROITS_RECEPTION: readonly Droit[] = [
  "presences.consulter",
  "presences.gerer",
  "presences.pointage.administrer",
  "conges.administrer",
  "conges.permission.administrer",
  "planning.equipe.consulter",
  "planning.gerer",
  "visiteurs.accueillir",
  "visiteurs.annoncer",
  "visiteurs.superviser",
  "documents.consulter",
  "documents.gerer",
  "documents.signature.demander",
];

/**
 * L'assistant(e) de la PDG, au-dessus de quatre postes dans l'organigramme du
 * 30 décembre 2026 : organise l'équipe, tient l'agenda, voit projets et
 * ventes sans les modifier. Ni finance, ni salaires, ni dossiers. Les congés
 * et les rapports de son équipe ne demandent aucun droit : ils suivent le
 * supérieur de chaque fiche (`equipeDe`), donc jamais la comptable.
 */
export const DROITS_ASSISTANCE: readonly Droit[] = [
  "planning.direction.gerer",
  "planning.departement.valider",
  "taches.attribuer",
  "courrier.imputer",
  "courrier.verifier",
  "projet.consulter",
  "commercial.piece.consulter",
  "missions.ordre.reviser",
  "consultants.consulter",
  "organisation.journal.equipe",
];

/**
 * La direction : les droits du gérant, et la première validation des budgets
 * des départements. La seconde reste à la comptabilité : deux regards. Et la
 * validation définitive des courriers ; « vérifier » s'y ajoute parce qu'on
 * n'attribue qu'un rôle dont on détient tous les droits, celui de
 * l'assistant(e) compris.
 */
const DROITS_DIRECTION: readonly Droit[] = [...droitsDe("gerant").filter((d) => d !== "budgets.comptabilite.valider"), "budgets.direction.valider", "missions.ordre.reviser", "missions.ordre.valider", "courrier.verifier", "courrier.valider"];

export interface FamillePoste {
  cle: string;
  /** Ce que la famille ouvre, en une phrase : la description du rôle. */
  resume: string;
  /** Les mots du libellé qui y mènent, essayés dans l'ordre des familles. */
  motif: RegExp | null;
  /** Un poste de direction : son assistant ou son adjoint administratif n'y entre pas. */
  encadre?: boolean;
  /** Ajoutés au compte de base. */
  droits: readonly Droit[];
}

/** Études et technique, architecture d'intérieur comprise. */
const DROITS_ETUDES = ["projet.consulter", "projet.terrain.collecter", "calculs.utiliser", "documents.consulter", "transmissions.emettre"] as const satisfies readonly Droit[];

/**
 * Les familles de métier, de la plus précise à la plus large : le premier
 * motif qui répond l'emporte (« Technicien biomédical » est de la
 * maintenance avant d'être un technicien du bâtiment).
 */
export const FAMILLES_POSTES: readonly FamillePoste[] = [
  {
    // Demande du propriétaire, 29 décembre 2026 : l'agenda de la Présidente
    // se tient au niveau de son assistant(e). Depuis l'organigramme du 30
    // décembre, le poste « Assistant(e) » tout court est celui-là ; un
    // assistant d'autre chose (« Assistant comptable ») reste au secrétariat.
    // En tête : « Assistante de la PDG » n'est pas la PDG.
    cle: "assistance_direction",
    get resume() {
      return `Assistance de direction : le secrétariat, l'agenda ${deLaDirection()}, les tâches, plannings et courriers de l'équipe ; projets et ventes en lecture.`;
    },
    motif: /^assistante?$|^(assistant|secretaire)e? (de |du |a )?(la )?(direction|president|presidente|pdg|dg|directeur general|directrice generale)\b(?! (d|financ|techn|commerc|admin|info|juri|logis|rh))/,
    droits: [...droitsDe("secretaire"), ...DROITS_ASSISTANCE],
  },
  {
    // La PDG garde les caméras (17 décembre 2026), que le gérant n'a plus.
    cle: "pdg",
    resume: "Direction générale : les droits du gérant et les caméras, tout sauf les paramètres de l'entreprise.",
    motif: /\bpdg\b/,
    encadre: true,
    droits: [...DROITS_DIRECTION, "bilan.consulter", "planning.direction.gerer", "organisation.journal.equipe", ...DROITS_CAMERAS],
  },
  {
    // Le responsable informatique et communication garde les caméras.
    cle: "informatique_communication",
    resume: "Informatique et communication : parc informatique, licences, campagnes et caméras.",
    motif: /responsable informatique/,
    encadre: true,
    droits: [
      "parc_informatique.consulter",
      "parc_informatique.equipement.gerer",
      "parc_informatique.licence.gerer",
      "communication.consulter",
      "communication.campagne.gerer",
      "documents.consulter",
      ...DROITS_CAMERAS,
    ],
  },
  {
    cle: "direction",
    resume: "Direction : les droits du gérant, tout sauf les paramètres de l'entreprise.",
    motif: /\bpdg\b|\bdga?\b|(directeur general|directrice generale)|president/,
    encadre: true,
    droits: DROITS_DIRECTION,
  },
  {
    cle: "finance",
    resume: "Finance : comptabilité, trésorerie, achats et paie à préparer ; approuve dépenses et bons de caisse.",
    motif: /administrati(f|ve) et financi(er|ere)|\bdaf\b|\braf\b|(directeur|directrice|responsable) financi(er|ere)|chef comptable|tresorier/,
    encadre: true,
    droits: [...droitsDe("comptable"), "depense.approuver", "tresorerie.bon.approuver"],
  },
  {
    // Les directions de la feuille du 30 décembre 2026. Chacune a les droits
    // d'un rôle qui existe déjà ; elle n'est à part que pour son tableau de
    // bord. Approuver une dépense ou voir les caméras se coche à la main.
    cle: "direction_rh",
    resume: "Direction des ressources humaines : dossiers, contrats, congés et permissions à décider, rapports du jour, paie à préparer.",
    motif: /\bdrh\b|(directeur|directrice) (des |de )?(la )?(ressources humaines|rh\b)/,
    encadre: true,
    droits: droitsDe("responsable_rh"),
  },
  {
    cle: "projet",
    resume: "Projets : conduit les projets comme le chef de projet (missions, calculs, intervenants, demandes de dépense, tâches de l'équipe).",
    motif: /responsable (de |du |des )?projets?\b/,
    droits: droitsDe("chef_projet"),
  },
  {
    cle: "direction_technique",
    resume: "Direction technique : tous les projets et chantiers, études, missions, visites à relire, tâches et demandes de dépense de l'équipe.",
    motif: /(directeur|directrice|responsable) (technique|(des |de )?(projets?|travaux|operations|exploitation|d exploitation|etudes))\b/,
    encadre: true,
    droits: [...droitsDe("chef_projet"), ...DROITS_ETUDES],
  },
  {
    cle: "direction_informatique",
    resume: "Systèmes d'information : parc informatique, licences et abonnements, tâches de l'équipe informatique.",
    motif: /\b(dsi|rsi|rssi)\b|(directeur|directrice|responsable) (des |du |securite des )?(systemes? d information|informatique)/,
    encadre: true,
    droits: ["parc_informatique.consulter", "parc_informatique.equipement.gerer", "parc_informatique.licence.gerer", "documents.consulter", "taches.attribuer", "transmissions.emettre"],
  },
  {
    cle: "logistique",
    resume: "Logistique et moyens généraux : véhicules, matériel, parc informatique, fournitures et bons de caisse du service.",
    motif: /(responsable|directeur|directrice|chef|chargee?|gestionnaire) .*(logistique|moyens generaux)|logisticien/,
    droits: droitsDe("logistique"),
  },
  {
    cle: "caisse",
    resume: "Caisse : tient la caisse et décaisse les bons approuvés.",
    motif: /caissier/,
    droits: ["tresorerie.consulter", "tresorerie.caisse.tenir"],
  },
  {
    cle: "financement",
    resume: "Recherche de financement : projets, rapports, marchés et courriers.",
    motif: /financement|bailleur/,
    droits: [
      "projet.consulter",
      "rapports.consulter",
      "marches.consulter",
      "tiers.fiche.consulter",
      "documents.consulter",
      "documents.courrier.rediger",
      "boite_mail.utiliser",
    ],
  },
  {
    cle: "analyse",
    resume: "Analyse financière : consulte écritures, rapports, trésorerie et pièces, sans rien saisir.",
    motif: /analyste|financi(er|ere)|controleu(r|se) de gestion|auditeur|auditrice|^(?!assistant).*comptable/,
    droits: [
      "comptabilite.ecriture.consulter",
      "rapports.consulter",
      "tresorerie.consulter",
      "commercial.piece.consulter",
      "achats.consulter",
      "projet.consulter",
    ],
  },
  {
    cle: "rh",
    resume: "Ressources humaines : dossiers, contrats, intervenants et pointages ; ne décide pas des congés.",
    motif: /ressources humaines|\bd?rh\b|paie/,
    droits: [
      "personnes.consulter",
      "personnes.salarie.gerer",
      "personnes.dossier.consulter",
      "personnes.dossier.gerer",
      "personnes.intervenant.gerer",
      "personnes.pointage.saisir",
      "presences.consulter",
      "planning.equipe.consulter",
      "boite_mail.utiliser",
      "transmissions.emettre",
    ],
  },
  {
    // Demande du propriétaire, 15 décembre 2026 : la réceptionniste a la
    // main sur les présences, les congés et le planning de l'équipe.
    cle: "reception",
    resume:
      "Réception : le secrétariat, plus la main sur les présences, les congés, les permissions et le planning de l'équipe " +
      "(saisir, modifier, afficher, imprimer), les visiteurs de tous les accueils et le dépôt de fichiers à faire approuver.",
    motif: /receptionniste/,
    droits: [...droitsDe("secretaire"), ...DROITS_RECEPTION],
  },
  {
    cle: "secretariat",
    resume: "Secrétariat : accueil, courrier, planning de l'équipe en lecture, courriers officiels.",
    motif: /assistant|receptionniste|secretaire|standardiste/,
    droits: droitsDe("secretaire"),
  },
  {
    cle: "protocole",
    resume: "Protocole : reçoit les visiteurs, voit qui est disponible dans l'équipe.",
    motif: /protocole|hotesse|accueil/,
    droits: ["visiteurs.accueillir", "planning.equipe.consulter"],
  },
  {
    cle: "securite",
    resume: "Sécurité : visiteurs, courrier et colis à l'entrée.",
    motif: /gardien|vigile|securite(?! (et|(du |au )?(travail|chantiers?)))/,
    droits: droitsDe("accueil_securite"),
  },
  {
    cle: "informatique",
    resume: "Informatique : parc informatique et licences.",
    motif: /informati|developpeur|reseau/,
    droits: ["parc_informatique.consulter", "parc_informatique.equipement.gerer", "parc_informatique.licence.gerer"],
  },
  {
    cle: "conduite",
    resume: "Conduite : véhicules et carburant.",
    motif: /chauffeur|livreur|coursier/,
    droits: ["parc_auto.consulter", "parc_auto.carburant.saisir"],
  },
  {
    cle: "maintenance",
    resume: "Maintenance : matériels et leurs interventions.",
    motif: /biomedical|maintenance|electricien|mecanicien|plombier/,
    droits: ["actifs.consulter", "actifs.intervention.saisir", "moyens_generaux.consulter"],
  },
  {
    cle: "direction_commerciale",
    resume: "Direction commerciale : clients, devis et factures, prospection de l'équipe.",
    motif: /responsable commercial|(directeur commercial|directrice commerciale)|chef des ventes/,
    encadre: true,
    droits: [...droitsDe("commercial"), "commercial.prospection.superviser"],
  },
  {
    cle: "commercial",
    resume: "Commercial : prospecte, suit ses clients, prépare devis et factures ; n'encaisse pas.",
    motif: /commercial|delegue|vente|immobilier/,
    droits: droitsDe("commercial"),
  },
  {
    cle: "achats",
    resume: "Achats : fournisseurs, commandes et réceptions.",
    motif: /achat|acheteur|approvisionnement/,
    droits: [
      "achats.consulter",
      "achats.commande.gerer",
      "achats.reception.saisir",
      "tiers.fiche.consulter",
      "tiers.fiche.gerer",
      "stock.article.consulter",
      "prestataires.consulter",
    ],
  },
  {
    cle: "communication",
    resume: "Communication : campagnes et messages aux clients.",
    motif: /communication|graphiste|community|marketing/,
    droits: ["communication.consulter", "communication.campagne.gerer", "documents.consulter"],
  },
  {
    cle: "juridique",
    resume: "Juridique : documents, signatures, courriers et marchés.",
    motif: /juriste|juridique|avocat/,
    droits: [
      "documents.consulter",
      "documents.gerer",
      "documents.signature.demander",
      "documents.courrier.rediger",
      "marches.consulter",
      "tiers.fiche.consulter",
    ],
  },
  {
    cle: "chantier",
    resume: "Chantier : projets, calculs, pointage des intervenants, tâches de l'équipe, demandes de dépense.",
    motif: /conduct(eur|rice) (de |des )?travaux|chef de chantier|chef d equipe/,
    droits: [
      "projet.consulter",
      "projet.terrain.collecter",
      "calculs.utiliser",
      "personnes.consulter",
      "personnes.pointage.saisir",
      "prestataires.consulter",
      "actifs.consulter",
      "actifs.intervention.saisir",
      "depense.demander",
      "taches.attribuer",
      "planning.equipe.consulter",
      "transmissions.emettre",
    ],
  },
  {
    // Mêmes droits que la famille « etudes » : elle n'est à part que pour son
    // tableau de bord, la vue des projets avec les plans et les finitions.
    cle: "architecture_interieure",
    resume: "Architecture d'intérieur : projets, relevés de terrain, calculs chantier, transmissions des plans.",
    motif: /architectes? (d )?interieur/,
    droits: DROITS_ETUDES,
  },
  {
    // Comme l'architecture d'intérieur : les droits des études, un tableau à soi.
    cle: "architecture",
    resume: "Architecture et bureau d'études : projets, plans transmis pour avis, notes de calcul, relevés de terrain.",
    motif: /architecte|dessinat(eur|rice)|metreu(r|se)|genie civil|ingenieure? (structure|beton|btp)|bureau d etudes|economiste de la construction/,
    droits: DROITS_ETUDES,
  },
  {
    cle: "qhse",
    resume: "Qualité, hygiène, sécurité et environnement : journaux de chantier, visites, réserves, transmissions.",
    motif: /\bq?hse\b|\bqse\b|securite (du |au )?(travail|chantiers?)|environnement/,
    droits: DROITS_ETUDES,
  },
  {
    cle: "mines",
    resume: "Mines et géologie : projets, visites de sites, relevés de terrain, transmissions.",
    motif: /geologue|\bmin(es?|ier|iere)\b/,
    droits: DROITS_ETUDES,
  },
  {
    cle: "etudes",
    resume: "Études et technique : projets, relevés de terrain, calculs chantier, transmissions.",
    motif: /ingenieur|technicien|geometre|topographe|controleu(r|se)|btp|travaux/,
    droits: DROITS_ETUDES,
  },
];

/** Le compte de base, que tout rôle de poste reçoit. */
const FAMILLE_DE_BASE: FamillePoste = {
  cle: "base",
  resume: "Le compte de base : messagerie, réunions, annuaire, tâches, planning, congés, missions.",
  motif: null,
  droits: [],
};

export function familleDuPoste(libelle: string): FamillePoste {
  const mots = motsDuLibelle(libelle);
  const seconde = /^(assistant|secretaire|aide|stagiaire|apprenti)/.test(mots);
  return FAMILLES_POSTES.find((f) => !(seconde && f.encadre) && f.motif?.test(mots)) ?? FAMILLE_DE_BASE;
}

/** Le compte de base suivi de la famille, sans doublon. */
export function droitsDuPoste(libelle: string): Droit[] {
  return [...new Set<Droit>([...droitsDe("collaborateur"), ...familleDuPoste(libelle).droits])];
}

/** Clé d'un rôle tiré d'un poste : celle du libellé, jamais celle d'un rôle fourni. */
export function cleRoleDuPoste(libelle: string, secours: string): string {
  const base = motsDuLibelle(libelle).replace(/ /g, "-").slice(0, 40).replace(/-$/, "");
  const cle = base || `poste-${secours.slice(0, 8)}`;
  return presetRole(cle) ? `poste-${cle}`.slice(0, 40) : cle;
}

export type RoleDuPoste =
  | { genre: "fourni"; cle: string }
  | { genre: "compose"; cle: string; nom: string; description: string; droits: Droit[] };

/**
 * Le rôle à proposer pour un poste : un rôle fourni à rejoindre, ou le rôle
 * composé à créer. `secours` (l'identifiant du poste) fait la clé d'un
 * libellé sans lettre ni chiffre.
 */
export function roleDuPoste(libelle: string, secours = ""): RoleDuPoste {
  const preset = presetDuPoste(libelle);
  if (preset) return { genre: "fourni", cle: preset.cle };
  const nom = libelle.replace(/\s+/g, " ").trim();
  return {
    genre: "compose",
    cle: cleRoleDuPoste(nom, secours),
    nom,
    description: `Rôle du référentiel des postes. ${familleDuPoste(nom).resume} Ses droits se modifient dans l'onglet Rôles.`,
    droits: droitsDuPoste(nom),
  };
}
