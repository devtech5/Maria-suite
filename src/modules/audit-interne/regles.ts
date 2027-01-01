/**
 * Audit interne : les règles, sans base ni React.
 *
 * Deux sources, jamais confondues. Les CONTRÔLES se calculent sur les vraies
 * pièces de l'application : personne ne les coche. Les DÉCLARATIONS portent sur
 * ce que l'application ne peut pas voir (un affichage, un extincteur, une
 * déclaration déposée sur un portail) : quelqu'un en répond, pour un temps.
 *
 * L'audit trouve et fait corriger. Il ne garantit pas l'absence de
 * redressement, et rien ici ne sert à cacher ou à antidater une pièce.
 */

export const ORGANISMES = { dgi: "Impôts (DGI)", cnps: "CNPS", travail: "Inspection du travail", interne: "Contrôle interne" } as const;
export type Organisme = keyof typeof ORGANISMES;

export const DOMAINES = {
  impots: "Impôts et taxes",
  social: "Cotisations et paie",
  personnel: "Dossiers du personnel",
  tresorerie: "Caisse et banque",
  achats: "Achats et ventes",
  comptabilite: "Comptabilité",
  biens: "Biens, stock et chantiers",
  acces: "Accès et sécurité",
} as const;
export type Domaine = keyof typeof DOMAINES;

export const GRAVITES = { critique: "Critique", important: "Important", a_surveiller: "À surveiller" } as const;
export type Gravite = keyof typeof GRAVITES;
const RANG_GRAVITE: Record<Gravite, number> = { critique: 0, important: 1, a_surveiller: 2 };

/** Le texte sur lequel s'appuie un contrôle. */
export interface Base {
  texte: string;
  source?: string;
  /** Lu dans un commentaire ou une copie, pas au texte officiel : le comptable ou le conseil le confirme. */
  aConfirmer?: boolean;
}

const DGI = "https://www.dgi.gouv.ci/assets/documents/LE%20SYSTEME%20FISCAL%20IVOIRIEN.pdf";
const TRAVAIL = "https://natlex.ilo.org/dyn/natlex2/natlex2/files/download/101399/CIV-101399.pdf";
const AUDCIF = "https://droitguineen.com/lois/acte-uniforme-comptabilite-syscohada-audcif/titre-i/chapitre-ii";
const ESPECES = "https://ankhura-conseil.com/insights/deductibilite-paiements-mobile-money-entreprises-cote-ivoire/";
const FNE = "https://www.lookuptax.com/docs/einvoicing/fne-einvoicing-cote-divoire";
const CNPS = "https://www.openaccountants.com/skills/ivory-coast-social-contributions";
const EMBAUCHE = "https://socium.link/ressources/articles/declaration-d-embauche-cote-divoire";
const HONORAIRES = "https://blog.ivoire-juriste.com/2026/12/erreurs-redressement-fiscal-cote-divoire.html";
const DELEGUES = "https://loidici.biz/2025/03/09/chapitre-1-des-delegues-du-personnel/decisions-de-justice/68620/naty/";

/**
 * Seuils du droit ivoirien, lus en janvier 2027. Une loi les change, pas
 * l'entreprise : ils ne se règlent donc pas dans Entreprise › Règles.
 */
export const PLAFOND_ESPECES = 250_000;
export const SMIG_MENSUEL = 75_000;

interface Commun {
  cle: string;
  organisme: Organisme;
  domaine: Domaine;
  gravite: Gravite;
  titre: string;
  /** Ce qu'on risque, en une phrase. */
  risque: string;
  /** Ce qu'il faut faire. */
  remede: string;
  base?: Base;
  /** Règle propre à un pays : invisible ailleurs. */
  pays?: string;
}

const CATALOGUE = [
  // ------------------------------------------------------------- impôts
  {
    cle: "echeances_dgi", organisme: "dgi", domaine: "impots", gravite: "critique",
    titre: "Déclarations et impôts en retard",
    risque: "Chaque retard ajoute des pénalités et attire l'attention sur le dossier.",
    remede: "Déclarer et payer, puis l'enregistrer dans la fiscalité ou la paie.",
    base: { texte: "TVA et impôt sur salaires : au plus tard le 15 du mois suivant (le 10, le 15 ou le 20 pour les entreprises suivies par la DGE ou la DME).", source: DGI },
  },
  {
    cle: "obligations_absentes", organisme: "dgi", domaine: "impots", gravite: "important", pays: "CI",
    titre: "Obligations annuelles absentes du calendrier",
    risque: "Une échéance que personne ne suit est une échéance manquée.",
    remede: "Les ajouter dans Comptabilité, Programme et échéances : la cloche préviendra avant la date.",
    base: { texte: "Patente : 15 mars et 15 juillet. Impôt foncier : déclaration le 15 janvier. Régularisation de l'impôt sur salaires : 15 février. États financiers : 30 mai, ou 30 juin avec un commissaire aux comptes. DISA : 31 mars.", source: DGI, aConfirmer: true },
  },
  {
    cle: "especes_plafond", organisme: "dgi", domaine: "impots", gravite: "critique", pays: "CI",
    titre: "Paiements en espèces au-dessus de 250 000 F",
    risque: "La charge peut être rejetée en entier et sa TVA perdue.",
    remede: "Payer désormais par banque ou mobile money. Ceux déjà faits se montrent au comptable, qui les réintègre au résultat fiscal.",
    base: { texte: "Code général des impôts, articles 18 bis et 373 : au-delà de 250 000 F par paiement en espèces, ni déduction ni TVA récupérable. Le mobile money n'est pas compté comme des espèces.", source: ESPECES, aConfirmer: true },
  },
  {
    cle: "especes_fractionnees", organisme: "dgi", domaine: "impots", gravite: "important", pays: "CI",
    titre: "Plusieurs paiements en espèces au même bénéficiaire le même jour",
    risque: "Ensemble ils dépassent 250 000 F : un contrôleur peut y voir un paiement coupé en morceaux.",
    remede: "Vérifier qu'il s'agit de dépenses distinctes, et garder une pièce pour chacune.",
    base: { texte: "Même plafond de 250 000 F par paiement en espèces.", source: ESPECES, aConfirmer: true },
  },
  {
    cle: "fne_manquante", organisme: "dgi", domaine: "impots", gravite: "critique", pays: "CI",
    titre: "Factures clients sans certification FNE",
    risque: "Une amende par facture non normalisée, et un client qui ne récupère pas sa TVA.",
    remede: "Certifier la facture depuis sa fiche, ou sur le portail de la DGI.",
    base: { texte: "Livre de procédures fiscales, articles 144 et 168.", source: FNE, aConfirmer: true },
  },
  {
    cle: "fournisseur_sans_identifiant", organisme: "dgi", domaine: "impots", gravite: "important",
    titre: "TVA récupérée chez un fournisseur sans identifiant fiscal",
    risque: "Sans numéro de compte contribuable vérifiable, la TVA déduite peut être refusée.",
    remede: "Demander son identifiant fiscal au fournisseur et le saisir sur sa fiche.",
    base: { texte: "Code général des impôts, article 385 : une facture sans les mentions requises n'ouvre pas droit à déduction.", source: FNE, aConfirmer: true },
  },
  {
    cle: "regle_impot", organisme: "dgi", domaine: "impots", gravite: "important",
    titre: "Barèmes non vérifiés par le comptable",
    risque: "Un taux faux se répète sur chaque bulletin et chaque déclaration.",
    remede: "Faire relire puis attester le barème de paie et la règle d'impôt sur les bénéfices.",
  },
  {
    cle: "identite_entreprise", organisme: "dgi", domaine: "impots", gravite: "important",
    titre: "Identité légale incomplète",
    risque: "Ces mentions doivent figurer sur les factures, les bulletins et les déclarations.",
    remede: "Compléter la fiche dans Entreprise.",
  },
  // ------------------------------------------------------------- social
  {
    cle: "echeances_cnps", organisme: "cnps", domaine: "social", gravite: "critique",
    titre: "Cotisations sociales en retard",
    risque: "Des majorations par jour de retard, et des salariés mal couverts.",
    remede: "Verser les cotisations et l'enregistrer dans Paie.",
    base: { texte: "Dans les 15 jours : chaque mois à partir de 20 salariés, chaque trimestre en dessous. L'application compte chaque mois.", source: CNPS, aConfirmer: true },
  },
  {
    cle: "salaries_sans_cnps", organisme: "cnps", domaine: "social", gravite: "critique",
    titre: "Salariés sans numéro CNPS",
    risque: "Un salarié non déclaré est le premier point qu'un contrôleur de la CNPS relève.",
    remede: "Déclarer le salarié, puis saisir son numéro sur sa fiche.",
    base: { texte: "Code de prévoyance sociale et Code du travail, article 92.2 : déclaration dès le premier jour de travail.", source: EMBAUCHE, aConfirmer: true },
  },
  {
    cle: "mois_sans_paie", organisme: "cnps", domaine: "social", gravite: "critique",
    titre: "Mois sans paie validée",
    risque: "Sans paie validée, ni bulletin, ni impôt, ni cotisation de ce mois ne se justifient.",
    remede: "Préparer et valider la paie du mois. Si elle a été faite hors de l'application, le noter comme justification.",
    base: { texte: "Code du travail, articles 32.3 et 32.5 : salaire payé au plus tard huit jours après la fin du mois, avec un bulletin.", source: TRAVAIL },
  },
  {
    cle: "salarie_hors_paie", organisme: "cnps", domaine: "social", gravite: "critique",
    titre: "Salariés absents d'une paie validée",
    risque: "Un salarié en poste sans bulletin ressemble à du travail non déclaré.",
    remede: "Établir son bulletin, ou corriger ses dates sur sa fiche.",
    base: { texte: "Code du travail, article 32.5.", source: TRAVAIL },
  },
  {
    cle: "salaires_impayes", organisme: "travail", domaine: "social", gravite: "critique",
    titre: "Salaires validés et non payés",
    risque: "Un retard de salaire peut mener droit à l'inspection du travail.",
    remede: "Payer, ou enregistrer le paiement déjà fait.",
    base: { texte: "Code du travail, article 32.3 : huit jours après la fin du mois.", source: TRAVAIL },
  },
  {
    cle: "sous_smig", organisme: "travail", domaine: "social", gravite: "critique", pays: "CI",
    titre: "Salaires sous le minimum légal ou non renseignés",
    risque: "Rappel de salaire et amende.",
    remede: "Corriger le salaire sur la fiche, ou le renseigner.",
    base: { texte: "SMIG de 75 000 F par mois depuis janvier 2023. À temps partiel, il se calcule au prorata.", source: "https://fr.allafrica.com/stories/202212210548.html", aConfirmer: true },
  },
  // ---------------------------------------------------------- personnel
  {
    cle: "contrat_absent", organisme: "travail", domaine: "personnel", gravite: "important",
    titre: "Collaborateurs sans contrat signé au dossier",
    risque: "Un contrat à durée déterminée ou un stage sans écrit est réputé à durée indéterminée.",
    remede: "Faire signer le contrat et le déposer dans le dossier du collaborateur.",
    base: { texte: "Code du travail, articles 15.2, 15.10 et 13.11 à 13.15.", source: TRAVAIL },
  },
  {
    cle: "terme_depasse", organisme: "travail", domaine: "personnel", gravite: "critique",
    titre: "Contrats arrivés à terme, collaborateur toujours en poste",
    risque: "Le contrat peut être requalifié en durée indéterminée.",
    remede: "Renouveler par écrit, passer en CDI, ou enregistrer le départ.",
    base: { texte: "Code du travail, articles 15.4 et 15.10.", source: TRAVAIL },
  },
  {
    cle: "cdd_trop_long", organisme: "travail", domaine: "personnel", gravite: "important", pays: "CI",
    titre: "CDD de plus de deux ans",
    risque: "Renouvellements compris, un CDD à terme précis ne dépasse pas deux ans.",
    remede: "Passer en CDI, ou faire confirmer l'exception par le conseil juridique.",
    base: { texte: "Code du travail, article 15.4.", source: TRAVAIL },
  },
  {
    cle: "reglement_interieur", organisme: "travail", domaine: "personnel", gravite: "important",
    titre: "Règlement intérieur non publié ou non accepté",
    risque: "Une sanction prise sans règlement connu du salarié se conteste facilement.",
    remede: "Publier le règlement, puis relancer les comptes qui ne l'ont pas lu.",
    base: { texte: "Code du travail, article 16.1.", source: TRAVAIL },
  },
  {
    cle: "piece_employe_expiree", organisme: "travail", domaine: "personnel", gravite: "a_surveiller",
    titre: "Pièces de collaborateurs expirées",
    risque: "Un permis ou un titre de séjour périmé engage l'employeur.",
    remede: "Demander la pièce à jour et la déposer au dossier.",
  },
  {
    cle: "dossier_incomplet", organisme: "travail", domaine: "personnel", gravite: "a_surveiller",
    titre: "Dossiers sans pièce d'identité ni contact d'urgence",
    risque: "Ces éléments manquent le jour d'un contrôle ou d'un accident.",
    remede: "Compléter la fiche du collaborateur.",
  },
  // --------------------------------------------------------- trésorerie
  {
    cle: "caisse_negative", organisme: "dgi", domaine: "tresorerie", gravite: "critique",
    titre: "Caisse créditrice",
    risque: "Une caisse ne peut pas contenir moins que zéro. Un solde négatif fait douter de toute la comptabilité.",
    remede: "Retrouver la recette ou l'alimentation non enregistrée, ou corriger une date.",
    base: { texte: "AUDCIF, articles 14 et 15 : une comptabilité complète, tenue au jour le jour.", source: AUDCIF },
  },
  {
    cle: "bon_sans_preuve", organisme: "dgi", domaine: "tresorerie", gravite: "important",
    titre: "Bons de caisse décaissés sans facture ni reçu",
    risque: "Une dépense sans pièce n'est pas déductible, et rien ne dit où est allé l'argent.",
    remede: "Déposer la facture ou le reçu sur le bon.",
    base: { texte: "AUDCIF, article 17 : chaque écriture s'appuie sur une pièce datée.", source: AUDCIF },
  },
  {
    cle: "depense_sans_preuve", organisme: "dgi", domaine: "tresorerie", gravite: "important",
    titre: "Dépenses payées sans justificatif",
    risque: "Une dépense sans pièce n'est pas déductible.",
    remede: "Joindre la facture ou la preuve de paiement à la dépense.",
    base: { texte: "AUDCIF, article 17.", source: AUDCIF },
  },
  {
    cle: "avance_ouverte", organisme: "interne", domaine: "tresorerie", gravite: "important",
    titre: "Avances non justifiées",
    risque: "L'argent est sorti et n'est encore dans aucune charge.",
    remede: "Obtenir les pièces, ou faire rendre la somme.",
  },
  {
    cle: "caisse_non_arretee", organisme: "interne", domaine: "tresorerie", gravite: "important",
    titre: "Caisses non comptées",
    risque: "Un écart se découvre trop tard pour être expliqué.",
    remede: "Compter la caisse et enregistrer l'arrêté.",
  },
  {
    cle: "ecart_caisse", organisme: "interne", domaine: "tresorerie", gravite: "a_surveiller",
    titre: "Écarts de caisse constatés",
    risque: "Des écarts répétés sur la même caisse sont un signal.",
    remede: "Chercher la cause, et la noter comme justification.",
  },
  {
    cle: "banque_non_rapprochee", organisme: "interne", domaine: "tresorerie", gravite: "important",
    titre: "Comptes bancaires non rapprochés",
    risque: "La DGI recoupe les relevés bancaires avec la comptabilité : mieux vaut voir l'écart avant elle.",
    remede: "Importer le relevé et pointer les lignes.",
  },
  {
    cle: "meme_personne", organisme: "interne", domaine: "tresorerie", gravite: "important",
    titre: "Dépenses demandées et approuvées par la même personne",
    risque: "Sans second regard, une erreur ou une fraude passe.",
    remede: "Faire approuver par quelqu'un d'autre. Le cas du dirigeant seul se justifie ici.",
  },
  // -------------------------------------------------------------- achats
  {
    cle: "facture_sans_piece", organisme: "dgi", domaine: "achats", gravite: "important",
    titre: "Factures fournisseurs sans document joint",
    risque: "Sans l'original, la charge et la TVA déduite se défendent mal.",
    remede: "Scanner la facture et la joindre.",
    base: { texte: "AUDCIF, articles 17 et 24 : pièces datées, conservées dix ans.", source: AUDCIF },
  },
  {
    cle: "doublon", organisme: "interne", domaine: "achats", gravite: "important",
    titre: "Doublons possibles",
    risque: "La même facture payée deux fois, ou la même dépense sortie deux fois.",
    remede: "Comparer les pièces. Annuler la seconde, ou noter pourquoi les deux sont justes.",
  },
  {
    cle: "trou_numerotation", organisme: "dgi", domaine: "achats", gravite: "critique",
    titre: "Numéros manquants dans les factures et avoirs",
    risque: "Un trou dans la suite laisse penser qu'une vente a été effacée.",
    remede: "Expliquer chaque numéro. À l'avenir, annuler par un avoir au lieu de supprimer.",
    base: { texte: "AUDCIF, article 22 : des traitements qui ne s'effacent pas.", source: AUDCIF, aConfirmer: true },
  },
  // -------------------------------------------------------- comptabilité
  {
    cle: "ecriture_desequilibree", organisme: "dgi", domaine: "comptabilite", gravite: "critique",
    titre: "Écritures déséquilibrées",
    risque: "La balance ne tombe plus juste.",
    remede: "Signaler l'écriture au support : l'application n'aurait pas dû la laisser passer.",
    base: { texte: "AUDCIF, article 17 : partie double.", source: AUDCIF },
  },
  {
    cle: "compte_attente", organisme: "dgi", domaine: "comptabilite", gravite: "a_surveiller",
    titre: "Comptes d'attente non soldés",
    risque: "Un vérificateur commence souvent par les sommes que personne n'a classées.",
    remede: "Reclasser ou justifier chaque solde.",
  },
  {
    cle: "exercice_ouvert", organisme: "dgi", domaine: "comptabilite", gravite: "important",
    titre: "Exercices passés non clôturés",
    risque: "Les états financiers d'une année encore ouverte peuvent changer sans laisser de trace.",
    remede: "Terminer les travaux de fin d'exercice, puis clôturer.",
    base: { texte: "AUDCIF, article 23 : états financiers arrêtés dans les quatre mois de la fin de l'exercice.", source: AUDCIF },
  },
  {
    cle: "dossier_mensuel", organisme: "interne", domaine: "comptabilite", gravite: "a_surveiller",
    titre: "Dossiers mensuels en retard",
    risque: "La direction décide sans les chiffres du mois.",
    remede: "Transmettre le dossier du mois.",
  },
  // --------------------------------------------------------------- biens
  {
    cle: "bien_sans_plan", organisme: "dgi", domaine: "biens", gravite: "a_surveiller",
    titre: "Biens sans plan d'amortissement",
    risque: "L'usure d'un bien non suivi n'est pas déduite, et l'inventaire ne correspond plus.",
    remede: "Ouvrir son plan dans Immobilisations.",
    base: { texte: "AUDCIF, article 16 : inventaire des biens.", source: AUDCIF },
  },
  {
    cle: "echeance_bien", organisme: "interne", domaine: "biens", gravite: "critique",
    titre: "Assurances, visites techniques ou vignettes dépassées",
    risque: "Un accident sans assurance valable reste à la charge de l'entreprise.",
    remede: "Renouveler, puis marquer l'échéance honorée.",
  },
  {
    cle: "document_expire", organisme: "interne", domaine: "biens", gravite: "important",
    titre: "Documents de l'entreprise expirés",
    risque: "Une attestation périmée bloque un appel d'offres ou un paiement.",
    remede: "Demander le document à jour et le déposer.",
  },
  {
    cle: "stock_negatif", organisme: "dgi", domaine: "biens", gravite: "important",
    titre: "Stocks négatifs",
    risque: "On ne sort pas plus que ce qu'on a : une entrée manque, donc peut-être un achat.",
    remede: "Enregistrer l'entrée oubliée, ou faire l'inventaire de l'article.",
  },
  {
    cle: "chantier_sans_budget", organisme: "interne", domaine: "biens", gravite: "a_surveiller",
    titre: "Chantiers en cours sans budget",
    risque: "Un dépassement ne se voit qu'à la fin.",
    remede: "Saisir le budget du chantier.",
  },
  {
    cle: "recommandation_retard", organisme: "interne", domaine: "biens", gravite: "a_surveiller",
    titre: "Recommandations des cabinets en retard",
    risque: "Un risque déjà signalé par écrit et non traité se défend mal.",
    remede: "Appliquer la recommandation, ou l'écarter avec un motif.",
  },
  // --------------------------------------------------------------- accès
  {
    cle: "compte_orphelin", organisme: "interne", domaine: "acces", gravite: "critique",
    titre: "Comptes encore ouverts pour des personnes parties",
    risque: "Un ancien collaborateur lit ou modifie encore les données de l'entreprise.",
    remede: "Suspendre le compte dans Utilisateurs.",
  },
  {
    cle: "compte_sensible", organisme: "interne", domaine: "acces", gravite: "a_surveiller",
    titre: "Comptes sensibles sans double vérification",
    risque: "Un mot de passe deviné suffit pour approuver des dépenses ou ouvrir des accès.",
    remede: "Chacun l'active depuis le menu de son compte, « Double vérification ».",
  },
  {
    cle: "compte_dormant", organisme: "interne", domaine: "acces", gravite: "a_surveiller",
    titre: "Comptes inutilisés",
    risque: "Un accès que personne n'utilise, personne ne le surveille.",
    remede: "Suspendre le compte s'il ne sert plus.",
  },
] as const satisfies readonly Commun[];

export type CleControle = (typeof CATALOGUE)[number]["cle"];
export type Controle = Commun & { cle: CleControle };
export const CONTROLES: readonly Controle[] = CATALOGUE;

export const controleDe = (cle: string): Controle | undefined => CONTROLES.find((c) => c.cle === cle);
export const duPays = <T extends { pays?: string }>(liste: readonly T[], pays: string): T[] => liste.filter((x) => !x.pays || x.pays === pays);

// --------------------------------------------------------- déclarations

export interface Point extends Commun {
  /** Une réponse « conforme » se redemande après ce délai. */
  moisValables: number;
  /** Ne concerne l'entreprise qu'au-dessus de cet effectif. */
  auDessusDe?: number;
}

/** `titre` se lit comme une affirmation : on répond conforme, non conforme, ou sans objet. */
export const POINTS: readonly Point[] = [
  { cle: "fne_portail", organisme: "dgi", domaine: "impots", gravite: "critique", pays: "CI", moisValables: 3, titre: "Toutes les factures clients sont émises en facture normalisée électronique (FNE)", risque: "Amende par facture manquante, jusqu'à la fermeture temporaire si elle n'est pas payée.", remede: "Émettre sur le portail de la DGI, ou relier l'application dans Entreprise, FNE.", base: { texte: "Livre de procédures fiscales, articles 144, 145 et 168. La DGI annonce des contrôles depuis septembre 2026.", source: FNE, aConfirmer: true } },
  { cle: "fne_achats", organisme: "dgi", domaine: "impots", gravite: "important", pays: "CI", moisValables: 3, titre: "Les fournisseurs remettent une facture normalisée avant d'être payés", risque: "Charge rejetée et TVA perdue.", remede: "Ne plus payer sans FNE, sauf fournisseurs dispensés.", base: { texte: "Code général des impôts, article 385.", source: FNE, aConfirmer: true } },
  { cle: "patente", organisme: "dgi", domaine: "impots", gravite: "critique", pays: "CI", moisValables: 12, titre: "La patente de l'année est déclarée et payée", risque: "Pénalités, et pas d'attestation de régularité fiscale.", remede: "Déclarer au 15 mars, payer au 15 mars et au 15 juillet.", base: { texte: "Le système fiscal ivoirien (DGI), patente.", source: DGI, aConfirmer: true } },
  { cle: "foncier", organisme: "dgi", domaine: "impots", gravite: "important", pays: "CI", moisValables: 12, titre: "Les immeubles de l'entreprise sont déclarés à l'impôt foncier", risque: "Rappel d'impôt sur plusieurs années.", remede: "Déclarer au 15 janvier. Répondre « sans objet » si l'entreprise n'a aucun immeuble.", base: { texte: "Le système fiscal ivoirien (DGI), impôts fonciers.", source: DGI, aConfirmer: true } },
  { cle: "retenues", organisme: "dgi", domaine: "impots", gravite: "critique", moisValables: 3, titre: "Les retenues à la source (loyers, prestataires, honoraires) sont faites et reversées", risque: "L'entreprise paie à la place de celui dont elle n'a pas retenu l'impôt.", remede: "Lister avec le comptable les paiements soumis à retenue, et reverser le 15 du mois suivant.", base: { texte: "Le système fiscal ivoirien (DGI), retenues à la source.", source: DGI, aConfirmer: true } },
  { cle: "honoraires", organisme: "dgi", domaine: "impots", gravite: "important", pays: "CI", moisValables: 12, titre: "Les honoraires et commissions versés sont déclarés nom par nom", risque: "Perte de la déduction et amende par omission.", remede: "Joindre l'état aux états financiers : au-dessus de 50 000 F par an et par bénéficiaire.", base: { texte: "Code général des impôts, article 108.", source: HONORAIRES, aConfirmer: true } },
  { cle: "quittances", organisme: "dgi", domaine: "comptabilite", gravite: "important", moisValables: 6, titre: "Les déclarations déposées et leurs quittances sont classées et retrouvables", risque: "Sans quittance, un impôt payé peut être réclamé à nouveau.", remede: "Les ranger par mois dans les Archives." },
  { cle: "conservation", organisme: "dgi", domaine: "comptabilite", gravite: "important", moisValables: 12, titre: "Les livres et pièces comptables des dix dernières années sont conservés", risque: "Une pièce introuvable compte comme une pièce absente.", remede: "Inventorier les cartons et numériser les années qui manquent.", base: { texte: "AUDCIF, article 24 : dix ans. Un contrôle fiscal remonte en principe à trois ans.", source: AUDCIF } },
  { cle: "procedures", organisme: "dgi", domaine: "comptabilite", gravite: "a_surveiller", moisValables: 12, titre: "Un manuel de procédures comptables et un livre d'inventaire existent", risque: "Leur absence affaiblit la valeur de la comptabilité.", remede: "Les établir avec le cabinet comptable.", base: { texte: "AUDCIF, articles 16 et 19.", source: AUDCIF } },
  { cle: "assemblee", organisme: "interne", domaine: "comptabilite", gravite: "important", moisValables: 12, titre: "Les comptes de l'année passée sont approuvés par les associés, avec procès-verbal", risque: "Dividendes et décisions contestables.", remede: "Tenir l'assemblée et classer le procès-verbal.", base: { texte: "Droit OHADA des sociétés : délai et formalités à confirmer.", aConfirmer: true } },

  { cle: "disa", organisme: "cnps", domaine: "social", gravite: "critique", pays: "CI", moisValables: 12, titre: "La déclaration annuelle des salaires (DISA) est déposée", risque: "Pénalité de 10 %.", remede: "La déposer avant le 31 mars.", base: { texte: "Code de prévoyance sociale, articles 26 et 30.", source: CNPS, aConfirmer: true } },
  { cle: "journaliers", organisme: "cnps", domaine: "social", gravite: "critique", moisValables: 3, titre: "Les journaliers et ouvriers de chantier sont déclarés", risque: "Un accident de chantier sur un ouvrier non déclaré retombe sur l'entreprise.", remede: "Faire le point avec le comptable sur chaque intervenant payé à la journée ou à la tâche.", base: { texte: "Code du travail, article 92.2.", source: EMBAUCHE, aConfirmer: true } },
  { cle: "attestation_cnps", organisme: "cnps", domaine: "social", gravite: "important", moisValables: 3, titre: "L'attestation de mise à jour CNPS est en cours de validité", risque: "Elle est demandée dans les marchés, et son refus révèle un arriéré.", remede: "La demander à la CNPS et la déposer dans Documents avec sa date de fin." },
  { cle: "cmu", organisme: "cnps", domaine: "social", gravite: "important", pays: "CI", moisValables: 12, titre: "Les salariés sont inscrits à la couverture maladie universelle (CMU)", risque: "Majoration en cas de retard de versement.", remede: "Vérifier l'inscription de chacun.", base: { texte: "Décret 2017-123.", source: CNPS, aConfirmer: true } },

  { cle: "declaration_ouverture", organisme: "travail", domaine: "personnel", gravite: "important", moisValables: 36, titre: "Chaque établissement est déclaré à l'inspection du travail", risque: "Amende de 500 000 à 1 000 000 F.", remede: "Déclarer le siège et chaque bureau secondaire.", base: { texte: "Code du travail, articles 92.1 et 102.2.", source: EMBAUCHE, aConfirmer: true } },
  { cle: "registre_employeur", organisme: "travail", domaine: "personnel", gravite: "critique", moisValables: 6, titre: "Le registre d'employeur est tenu à jour, sur place", risque: "Amende de 1 000 000 à 2 000 000 F.", remede: "Le compléter, et le garder cinq ans après la dernière mention.", base: { texte: "Code du travail, articles 92.3 et 102.5.", source: EMBAUCHE, aConfirmer: true } },
  { cle: "affichages", organisme: "travail", domaine: "personnel", gravite: "important", moisValables: 12, titre: "Horaires, salaires minima et textes obligatoires sont affichés", risque: "C'est ce qu'un inspecteur voit en entrant.", remede: "Afficher dans chaque bureau et sur chaque lieu de paie.", base: { texte: "Code du travail, articles 7, 21.1 et 31.6.", source: TRAVAIL } },
  { cle: "reglement_inspection", organisme: "travail", domaine: "personnel", gravite: "important", moisValables: 36, titre: "Le règlement intérieur est affiché et communiqué à l'inspection du travail", risque: "Sans cette formalité, ses sanctions sont contestables.", remede: "Le transmettre contre décharge et classer la décharge.", base: { texte: "Code du travail, article 16.1.", source: TRAVAIL } },
  { cle: "delegues", organisme: "travail", domaine: "personnel", gravite: "important", auDessusDe: 10, moisValables: 24, titre: "Les délégués du personnel sont élus", risque: "Procédures de licenciement fragilisées.", remede: "Organiser l'élection et classer le procès-verbal.", base: { texte: "Décret relatif aux délégués du personnel, article 2 : plus de dix travailleurs.", source: DELEGUES, aConfirmer: true } },
  { cle: "comite_sante", organisme: "travail", domaine: "personnel", gravite: "important", auDessusDe: 50, moisValables: 12, titre: "Le comité de santé et sécurité au travail est en place", risque: "Responsabilité aggravée en cas d'accident.", remede: "Le créer et tenir ses réunions.", base: { texte: "Code du travail, article 42.1 : plus de cinquante salariés.", source: TRAVAIL } },
  { cle: "medecine", organisme: "travail", domaine: "personnel", gravite: "important", moisValables: 12, titre: "Un service de santé au travail suit les salariés, visites médicales comprises", risque: "Un accident ou une maladie sans suivi engage l'employeur.", remede: "Signer avec un service médical interentreprises.", base: { texte: "Code du travail, articles 43.1 et 43.2.", source: TRAVAIL } },
  { cle: "conges", organisme: "travail", domaine: "personnel", gravite: "a_surveiller", moisValables: 12, titre: "Chaque salarié a pris ses congés de l'année", risque: "Des indemnités s'accumulent et sortent d'un coup.", remede: "Établir le planning des départs.", base: { texte: "Code du travail, article 25.5 : dans les douze mois.", source: TRAVAIL } },

  { cle: "sauvegarde", organisme: "interne", domaine: "acces", gravite: "critique", moisValables: 3, titre: "Les données de l'application sont sauvegardées ailleurs, et une restauration a été essayée", risque: "Une panne du serveur effacerait la comptabilité, la paie et les preuves.", remede: "Faire copier la sauvegarde hors du serveur, et essayer de la restaurer." },
  { cle: "donnees_personnelles", organisme: "interne", domaine: "acces", gravite: "important", pays: "CI", moisValables: 24, titre: "Les fichiers de données personnelles sont déclarés à l'ARTCI", risque: "Sanction, et perte de confiance des salariés et des clients.", remede: "Faire le point avec le conseil juridique.", base: { texte: "Loi 2013-450 sur la protection des données personnelles.", aConfirmer: true } },
  { cle: "caisse_inopinee", organisme: "interne", domaine: "tresorerie", gravite: "important", moisValables: 3, titre: "Une caisse a été comptée à l'improviste par quelqu'un d'autre que le caissier", risque: "Un comptage annoncé ne trouve jamais rien.", remede: "Compter sans prévenir et enregistrer l'arrêté." },
  { cle: "signatures_banque", organisme: "interne", domaine: "tresorerie", gravite: "important", moisValables: 6, titre: "Les pouvoirs en banque et les chéquiers sont tenus par les bonnes personnes", risque: "Un ancien signataire peut encore engager l'entreprise.", remede: "Demander à la banque la liste des signataires et la corriger." },
  { cle: "inventaire", organisme: "interne", domaine: "biens", gravite: "important", moisValables: 12, titre: "Stocks et biens ont été comptés physiquement cette année", risque: "Le bilan annonce des biens que personne n'a vus.", remede: "Compter, puis corriger les écarts dans l'application.", base: { texte: "AUDCIF, article 16.", source: AUDCIF } },
  { cle: "assurances", organisme: "interne", domaine: "biens", gravite: "critique", moisValables: 12, titre: "Bureaux, responsabilité civile et chantiers sont assurés", risque: "Un sinistre reste entièrement à la charge de l'entreprise.", remede: "Relire les contrats avec l'assureur : ce qui est couvert, et jusqu'à combien." },
  { cle: "securite_chantier", organisme: "travail", domaine: "biens", gravite: "critique", moisValables: 3, titre: "Casques, chaussures, secours et signalisation sont en place sur chaque chantier", risque: "Un accident grave engage la responsabilité du dirigeant.", remede: "Faire vérifier chaque chantier par le cabinet QHSE." },
  { cle: "incendie", organisme: "interne", domaine: "biens", gravite: "important", moisValables: 12, titre: "Les extincteurs sont vérifiés et les issues dégagées", risque: "Sécurité des personnes, et garantie de l'assureur.", remede: "Faire passer le vérificateur et classer son attestation." },
];

export const pointDe = (cle: string): Point | undefined => POINTS.find((p) => p.cle === cle);

/** Les points qui concernent l'entreprise, pour son pays et son effectif. */
export const pointsApplicables = (pays: string, effectif: number): Point[] => duPays(POINTS, pays).filter((p) => p.auDessusDe === undefined || effectif > p.auDessusDe);

export const REPONSES = { conforme: "Conforme", non_conforme: "Non conforme", sans_objet: "Sans objet" } as const;
export type Reponse = keyof typeof REPONSES;

export function ajouterMois(jour: string, mois: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  const dernier = new Date(Date.UTC(a, m - 1 + mois + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + mois, Math.min(j, dernier))).toISOString().slice(0, 10);
}

/** « À vérifier » : jamais répondu, ou réponse trop vieille. Ce n'est PAS « conforme ». */
export type EtatPoint = "a_verifier" | Reponse;
export function etatPoint(p: Point, r: { reponse: Reponse; verifieLe: string } | undefined, aujourdhui: string): EtatPoint {
  if (!r) return "a_verifier";
  // Un problème reconnu le reste tant qu'on n'a pas répondu autre chose.
  if (r.reponse === "non_conforme") return "non_conforme";
  return ajouterMois(r.verifieLe, p.moisValables) < aujourdhui ? "a_verifier" : r.reponse;
}

// ------------------------------------------------------------- résultats

/** Une pièce, une personne ou un mois à corriger. `cle` ne change pas d'un jour à l'autre : une justification s'y accroche. */
export interface Cible {
  cle: string;
  libelle: string;
  detail?: string | null;
  montant?: number | null;
  lien?: string;
}

/** Ce qu'un contrôle a lu : combien d'éléments examinés, et lesquels clochent. */
export interface Lecture {
  examines: number;
  cibles: Cible[];
  /** Le contrôle ne peut pas conclure, et pourquoi. */
  impossible?: string;
}

/**
 * `rien` : aucune donnée à examiner. `impossible` : l'application ne sait pas
 * conclure. `panne` : la lecture a échoué. Aucun des trois ne vaut « conforme ».
 */
export type EtatControle = "a_corriger" | "conforme" | "rien" | "impossible" | "panne";

export interface Constat {
  cle: CleControle;
  etat: EtatControle;
  examines: number;
  cibles: Cible[];
  justifiees: (Cible & { motif: string; par: string | null })[];
  montant: number | null;
  raison: string | null;
}

export type Justifications = ReadonlyMap<string, { motif: string; par: string | null }>;
export const cleJustification = (controle: string, cible: string) => `${controle}|${cible}`;

export function constater(cle: CleControle, lecture: Lecture | null, justifications: Justifications): Constat {
  if (!lecture) return { cle, etat: "panne", examines: 0, cibles: [], justifiees: [], montant: null, raison: "Ce contrôle n'a pas pu être lu. Rechargez la page." };
  const cibles: Cible[] = [];
  const justifiees: Constat["justifiees"] = [];
  for (const c of lecture.cibles) {
    const j = justifications.get(cleJustification(cle, c.cle));
    if (j) justifiees.push({ ...c, ...j });
    else cibles.push(c);
  }
  const montants = cibles.flatMap((c) => (typeof c.montant === "number" ? [c.montant] : []));
  const etat: EtatControle = cibles.length > 0 ? "a_corriger" : lecture.impossible ? "impossible" : lecture.examines === 0 ? "rien" : "conforme";
  return { cle, etat, examines: lecture.examines, cibles, justifiees, montant: montants.length ? montants.reduce((s, m) => s + m, 0) : null, raison: lecture.impossible ?? null };
}

/** À corriger d'abord, le plus grave en tête ; puis ce qu'on n'a pas pu juger ; puis ce qui va bien. */
export function trierConstats(constats: readonly Constat[]): Constat[] {
  const rang: Record<EtatControle, number> = { a_corriger: 0, panne: 1, impossible: 2, conforme: 3, rien: 4 };
  return [...constats].sort((a, b) => rang[a.etat] - rang[b.etat] || RANG_GRAVITE[controleDe(a.cle)!.gravite] - RANG_GRAVITE[controleDe(b.cle)!.gravite] || b.cibles.length - a.cibles.length);
}

export interface PointVu {
  cle: string;
  etat: EtatPoint;
  precision: string | null;
  verifieLe: string | null;
  par: string | null;
}

export interface Synthese {
  /** Contrôles et déclarations non conformes, par gravité. */
  critique: number;
  important: number;
  a_surveiller: number;
  aVerifier: number;
  /** Contrôles conformes et déclarations conformes. */
  conformes: number;
  nonJuges: number;
}

export function synthese(constats: readonly Constat[], points: readonly PointVu[]): Synthese {
  const s: Synthese = { critique: 0, important: 0, a_surveiller: 0, aVerifier: 0, conformes: 0, nonJuges: 0 };
  for (const c of constats) {
    if (c.etat === "a_corriger") s[controleDe(c.cle)!.gravite] += 1;
    else if (c.etat === "conforme") s.conformes += 1;
    else if (c.etat !== "rien") s.nonJuges += 1;
  }
  for (const p of points) {
    if (p.etat === "non_conforme") s[pointDe(p.cle)!.gravite] += 1;
    else if (p.etat === "a_verifier") s.aVerifier += 1;
    else if (p.etat === "conforme") s.conformes += 1;
  }
  return s;
}

/** Numéros absents d'une suite « FAC-2027-00012 » : de 1 au plus grand, préfixe par préfixe. */
export function numerosManquants(numeros: readonly string[]): string[] {
  const suites = new Map<string, { vus: Set<number>; largeur: number }>();
  for (const n of numeros) {
    const m = /^(.*?)(\d+)$/.exec(n);
    if (!m) continue;
    const s = suites.get(m[1]) ?? { vus: new Set<number>(), largeur: m[2].length };
    s.vus.add(Number(m[2]));
    suites.set(m[1], s);
  }
  const manquants: string[] = [];
  for (const [prefixe, { vus, largeur }] of suites) {
    const max = Math.max(...vus);
    // Une suite aberrante (numéro repris d'un ancien logiciel) ne remplit pas l'écran.
    for (let i = 1; i < max && manquants.length < 500; i++) if (!vus.has(i)) manquants.push(`${prefixe}${String(i).padStart(largeur, "0")}`);
  }
  return manquants;
}

/** Obligations qu'une entreprise ivoirienne doit suivre, reconnues à leur libellé dans le calendrier. */
export const OBLIGATIONS_ATTENDUES: readonly { cle: string; libelle: string; motif: RegExp }[] = [
  { cle: "patente", libelle: "Patente", motif: /patente/i },
  { cle: "foncier", libelle: "Impôt foncier", motif: /foncier/i },
  { cle: "its", libelle: "Régularisation annuelle de l'impôt sur salaires", motif: /r[ée]gularisation.*(salaires|its)|[ée]tat 301/i },
  { cle: "resultat", libelle: "Déclaration de résultat et états financiers", motif: /r[ée]sultat|[ée]tats financiers|liasse|dsf/i },
  { cle: "disa", libelle: "Déclaration annuelle des salaires (DISA)", motif: /disa|annuelle des salaires/i },
];

export const obligationsAbsentes = (libelles: readonly string[]) => OBLIGATIONS_ATTENDUES.filter((o) => !libelles.some((l) => o.motif.test(l)));

// ----------------------------------------------------------- corrections

export const STATUTS_CORRECTION = { a_faire: "À faire", faite: "Faite", abandonnee: "Abandonnée" } as const;
export type StatutCorrection = keyof typeof STATUTS_CORRECTION;
export const TEXTE_MAX = 1000;

export const estCle = <T extends object>(table: T, v: unknown): v is keyof T => typeof v === "string" && Object.hasOwn(table, v);

/** Le responsable déclare sa correction faite ; l'abandonner ou la rouvrir revient à qui tient l'audit. */
export const peutRepondreCorrection = (a: { userId: string; auditer: boolean }, responsableUserId: string | null, vers: StatutCorrection): boolean => a.auditer || (vers === "faite" && responsableUserId === a.userId);

export type Verification = "en_cours" | "en_retard" | "resolue" | "persiste" | "declaree" | "abandonnee";

/**
 * « Faite » est une parole ; le contrôle, lui, relit les pièces. Une correction
 * déclarée faite alors que le problème est toujours là s'affiche « Persiste ».
 */
export function verifierCorrection(c: { statut: StatutCorrection; echeance: string | null; sujet: string | null }, etatSujet: EtatControle | EtatPoint | undefined, aujourdhui: string): Verification {
  if (c.statut === "abandonnee") return "abandonnee";
  if (c.statut === "a_faire") return c.echeance !== null && c.echeance < aujourdhui ? "en_retard" : "en_cours";
  if (!c.sujet || etatSujet === undefined || etatSujet === "panne" || etatSujet === "impossible") return "declaree";
  if (etatSujet === "a_corriger" || etatSujet === "non_conforme" || etatSujet === "a_verifier") return "persiste";
  return "resolue";
}
export const LIBELLES_VERIFICATION: Record<Verification, string> = { en_cours: "À faire", en_retard: "En retard", resolue: "Faite, vérifiée", persiste: "Faite, mais le problème persiste", declaree: "Faite", abandonnee: "Abandonnée" };

export const titreSujet = (cle: string | null): string | null => (cle ? (controleDe(cle)?.titre ?? pointDe(cle)?.titre ?? null) : null);

// ----------------------------------------------------------- audit arrêté

/** Ce qu'un audit arrêté garde : le texte d'alors, pas un renvoi vers un catalogue qui changera. */
export interface LigneArretee {
  cle: string;
  genre: "controle" | "declaration";
  organisme: Organisme;
  domaine: Domaine;
  gravite: Gravite;
  titre: string;
  remede: string;
  etat: EtatControle | EtatPoint;
  nombre: number;
  montant: number | null;
  /** Les premiers éléments, pour que le papier se lise seul. */
  exemples: string[];
  justifiees: { libelle: string; motif: string; par: string | null }[];
  precision: string | null;
}
export interface ContenuAudit {
  synthese: Synthese;
  lignes: LigneArretee[];
  corrections: { numero: string; texte: string; responsable: string | null; echeance: string | null; etat: Verification }[];
}
const EXEMPLES_MAX = 10;

export function figer(constats: readonly Constat[], points: readonly PointVu[], corrections: ContenuAudit["corrections"]): ContenuAudit {
  const lignes: LigneArretee[] = [
    ...trierConstats(constats).map((c): LigneArretee => {
      const d = controleDe(c.cle)!;
      return {
        cle: c.cle, genre: "controle", organisme: d.organisme, domaine: d.domaine, gravite: d.gravite, titre: d.titre, remede: d.remede,
        etat: c.etat, nombre: c.cibles.length, montant: c.montant,
        exemples: c.cibles.slice(0, EXEMPLES_MAX).map((x) => [x.libelle, x.detail].filter(Boolean).join(", ")),
        justifiees: c.justifiees.map(({ libelle, motif, par }) => ({ libelle, motif, par })),
        precision: c.raison,
      };
    }),
    ...points.map((p): LigneArretee => {
      const d = pointDe(p.cle)!;
      return { cle: p.cle, genre: "declaration", organisme: d.organisme, domaine: d.domaine, gravite: d.gravite, titre: d.titre, remede: d.remede, etat: p.etat, nombre: p.etat === "non_conforme" ? 1 : 0, montant: null, exemples: [], justifiees: [], precision: p.precision };
    }),
  ];
  return { synthese: synthese(constats, points), lignes, corrections: [...corrections] };
}

export const ligneEnDefaut = (l: Pick<LigneArretee, "etat">) => l.etat === "a_corriger" || l.etat === "non_conforme";

/** Ce qui est apparu et ce qui a disparu depuis l'audit d'avant. */
export function comparerAudits(avant: ContenuAudit, apres: ContenuAudit): { nouveaux: string[]; resolus: string[] } {
  const defauts = (c: ContenuAudit) => new Map(c.lignes.filter(ligneEnDefaut).map((l) => [l.cle, l.titre]));
  const [a, b] = [defauts(avant), defauts(apres)];
  const jugees = new Map(apres.lignes.map((l) => [l.cle, l.etat]));
  return {
    nouveaux: [...b].filter(([cle]) => !a.has(cle)).map(([, t]) => t),
    // Un contrôle en panne ou redevenu « à vérifier » n'est pas un problème résolu.
    resolus: [...a].filter(([cle]) => !b.has(cle) && ["conforme", "sans_objet", "rien"].includes(jugees.get(cle) ?? "")).map(([, t]) => t),
  };
}

export const formatNumeroAudit = (annee: number) => ({ cle: "audit_interne", prefix: `AUD-${annee}-`, padding: 5, periode: String(annee) });
export const formatNumeroCorrection = (annee: number) => ({ cle: "correction_audit", prefix: `COR-${annee}-`, padding: 5, periode: String(annee) });
