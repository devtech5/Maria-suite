/**
 * Règles de gestion que chaque entreprise règle elle-même : délais, seuils,
 * taux et horaires, sur Entreprise › Règles.
 *
 * Le code ne porte plus que la valeur de DÉPART. Un nouveau délai, un nouveau
 * seuil métier s'ajoute ici et se lit par `parametre("cle")`, à l'usage et
 * jamais au chargement d'un module : la valeur changerait sans être relue.
 * Restent des constantes les limites techniques (taille d'un texte, cadence
 * d'une interrogation) : les régler ne servirait à personne.
 *
 * Seules les valeurs changées sont en base (`organizations.parametres`).
 * Elles partent au navigateur avec les réglages : rien de confidentiel.
 */
import { reglages } from "./reglages";

/** `heure` : minutes depuis minuit. Les autres unités s'affichent telles quelles. */
export type Unite = "jours" | "jours ouvrés" | "jours ouvrables" | "heures" | "minutes" | "mois" | "%" | "Mo" | "heure" | "essais" | "caractères" | "questions" | "personnes" | "du mois" | "h par semaine";

export interface Parametre {
  libelle: string;
  precision?: string;
  unite: Unite;
  depart: number;
  min: number;
  max: number;
}

const p = (libelle: string, unite: Unite, depart: number, min: number, max: number, precision?: string): Parametre => ({ libelle, unite, depart, min, max, precision });

export const GROUPES_PARAMETRES = {
  commercial: {
    titre: "Ventes",
    regles: {
      relanceDevisJours: p("Relancer un devis sans réponse après", "jours ouvrés", 5, 1, 60),
      sansContactJours: p("Client « sans contact » après", "jours", 60, 7, 365),
      transformationVisee: p("Part des devis à transformer en vente", "%", 25, 1, 100),
      delaiOffreHeures: p("Remettre une offre sous", "heures", 72, 1, 720),
      limiteRapportCommercial: p("Rapport commercial attendu le vendredi avant", "heure", 990, 720, 1200),
      destinatairesCampagne: p("Destinataires d'une campagne, au plus", "personnes", 500, 10, 5000),
    },
  },
  chantiers: {
    titre: "Projets et chantiers",
    regles: {
      surveillanceBudgetProjet: p("Signaler un poste de budget consommé à", "%", 80, 10, 100),
      margeOuvrage: p("Marge proposée sur le prix de revient d'un ouvrage", "%", 30, 0, 200),
      retenueGarantie: p("Retenue de garantie proposée", "%", 5, 0, 20),
      etudeJours: p("Durée des études d'un projet", "jours", 15, 1, 180),
      planificationJours: p("Durée de la planification, après les études", "jours", 7, 1, 90),
    },
  },
  finance: {
    titre: "Finance",
    regles: {
      alerteBudget: p("Signaler un budget de département consommé à", "%", 80, 10, 100),
      alerteCharges: p("Signaler un budget de charges consommé à", "%", 90, 10, 100),
      preuveJours: p("Réclamer la preuve d'un bon de caisse après", "jours", 2, 1, 60),
      relancePreuveJours: p("Puis relancer tous les", "jours", 3, 1, 60),
      preavisFiscalJours: p("Rappeler une échéance fiscale", "jours", 7, 1, 60, "Avant la date limite."),
      retardFiscalJours: p("Rappeler une échéance fiscale dépassée pendant", "jours", 30, 1, 180),
      rappelDossierJour: p("Dossier mensuel : premier rappel le", "du mois", 5, 1, 28),
      limiteDossierJour: p("Dossier mensuel : à remettre le", "du mois", 10, 1, 28),
      prixPlancherBien: p("Prix conseillé d'un bien usé, au moins", "%", 10, 0, 50, "Part du prix d'achat, même une fois le bien amorti."),
      prixEtatMoyen: p("Prix conseillé d'un bien en état moyen", "%", 80, 10, 100, "Part de la valeur restante."),
      prixEtatMauvais: p("Prix conseillé d'un bien en mauvais état", "%", 50, 0, 100, "Part de la valeur restante."),
    },
  },
  personnel: {
    titre: "Personnel",
    regles: {
      essaiMois: p("Durée d'une embauche à l'essai", "mois", 3, 1, 12),
      essaiMaxMois: p("Période d'essai d'un contrat, au plus", "mois", 3, 1, 12, "À accorder avec le droit du travail de votre pays."),
      cddMaxMois: p("Durée d'un CDD, au plus", "mois", 24, 1, 120, "À accorder avec le droit du travail de votre pays."),
      dureeHebdo: p("Durée légale du travail", "h par semaine", 40, 20, 60),
      termeContratJours: p("Annoncer la fin d'un contrat", "jours", 30, 1, 180, "Avant le terme."),
      expirationPieceJours: p("Annoncer la fin de validité d'une pièce", "jours", 30, 1, 180, "Carte d'identité, permis, document de l'entreprise."),
      anniversaireJours: p("Annoncer un anniversaire", "jours", 7, 1, 31, "Avant la date."),
      regularisationJours: p("Régulariser une permission sous", "jours", 30, 1, 180),
      absenceMaxJours: p("Durée d'une absence, au plus", "jours", 31, 1, 180, "Au-delà, c'est un congé."),
      disciplineReponseHeures: p("Discipline : répondre à une demande d'explications sous", "heures", 72, 24, 240, "Délai du règlement intérieur, compté depuis la remise."),
      disciplineSanctionJours: p("Discipline : notifier la sanction sous", "jours ouvrables", 15, 1, 60, "Après les explications. À accorder avec le règlement intérieur."),
      disciplinePrescriptionMois: p("Discipline : ne plus sanctionner des faits connus depuis plus de", "mois", 3, 1, 12, "À accorder avec le règlement intérieur."),
      disciplineAntecedentMois: p("Discipline : une sanction en appuie une autre pendant", "mois", 6, 1, 36, "À accorder avec le règlement intérieur."),
      disciplineRecoursJours: p("Discipline : répondre à une réclamation sous", "jours", 15, 1, 60),
    },
  },
  consultants: {
    titre: "Consultants",
    regles: {
      termeCabinetJours: p("Annoncer la fin du contrat d'un cabinet", "jours", 30, 1, 180, "Avant le terme."),
    },
  },
  equipe: {
    titre: "Tâches et organisation",
    regles: {
      partTaches: p("Évaluation : part de la note des tâches", "%", 70, 0, 100, "Le reste vient de l'appréciation de la direction."),
      creditRetard: p("Évaluation : tâche terminée en retard comptée à", "%", 75, 0, 100),
      rattrapageRapportJours: p("Rattraper un rapport journalier sous", "jours", 7, 1, 60),
      rappelRapport: p("Rappeler le rapport journalier à", "heure", 1050, 480, 1380),
      ouvertureAgenda: p("Agenda de la direction : début de journée", "heure", 480, 300, 720),
      fermetureAgenda: p("Agenda de la direction : fin de journée", "heure", 1080, 780, 1380),
      reussiteQuiz: p("Quiz du guide réussi à partir de", "%", 80, 10, 100),
      questionsQuiz: p("Questions du quiz, au plus", "questions", 12, 3, 30),
    },
  },
  biens: {
    titre: "Biens, fichiers et liens",
    regles: {
      echeanceActifJours: p("Annoncer l'échéance d'un bien", "jours", 30, 1, 180, "Assurance, visite technique, vignette, garantie."),
      licenceJours: p("Annoncer la fin d'une licence informatique", "jours", 30, 1, 180),
      quotaArchives: p("Espace d'archives de chacun", "Mo", 500, 50, 10_000),
      retraitArchiveHeures: p("Retirer soi-même une archive déposée sous", "heures", 24, 1, 720),
      lienCourrierJours: p("Lien d'un courrier envoyé, valable", "jours", 60, 1, 730),
      lienEnqueteJours: p("Lien d'une enquête, valable", "jours", 90, 1, 730),
    },
  },
  securite: {
    titre: "Connexion",
    regles: {
      deconnexionMinutes: p("Déconnecter après, sans activité", "minutes", 30, 20, 480),
      sessionJours: p("Redemander le mot de passe au moins tous les", "jours", 30, 1, 90),
      motDePasseMin: p("Longueur d'un mot de passe, au moins", "caractères", 8, 8, 32, "Vaut pour les prochains mots de passe."),
      essaisConnexion: p("Bloquer un compte après", "essais", 5, 3, 10, "Mots de passe faux de suite."),
      blocageMinutes: p("Durée du blocage", "minutes", 15, 5, 1440),
      lienMotDePasseMinutes: p("Lien « mot de passe oublié », valable", "minutes", 60, 10, 1440),
    },
  },
} satisfies Record<string, { titre: string; regles: Record<string, Parametre> }>;

type Groupes = typeof GROUPES_PARAMETRES;
export type CleParametre = { [G in keyof Groupes]: keyof Groupes[G]["regles"] }[keyof Groupes];

export const PARAMETRES = Object.assign({}, ...Object.values(GROUPES_PARAMETRES).map((g) => g.regles)) as Record<CleParametre, Parametre>;

const valide = (r: Parametre, v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= r.min && v <= r.max;

/** La valeur choisie par l'entreprise, sinon celle de départ. Une valeur hors bornes en base est ignorée. */
export function parametre(cle: CleParametre): number {
  const v = reglages().parametres?.[cle];
  return valide(PARAMETRES[cle], v) ? v : PARAMETRES[cle].depart;
}

/** « 16 h 30 », pour une règle en minutes depuis minuit. */
export const heureTexte = (minutes: number): string => {
  const m = minutes % 60;
  return `${Math.floor(minutes / 60)} h${m ? ` ${String(m).padStart(2, "0")}` : ""}`;
};

/** Règles qui se tiennent entre elles : le premier désaccord, ou `null`. */
function refusEnsemble(v: (cle: CleParametre) => number): string | null {
  if (v("fermetureAgenda") - v("ouvertureAgenda") < 60) return "L'agenda de la direction finit au moins une heure après avoir commencé.";
  if (v("limiteDossierJour") < v("rappelDossierJour")) return "Dossier mensuel : la remise ne peut pas précéder le premier rappel.";
  return null;
}

/**
 * Relit ce qui arrive du formulaire. Ne garde que ce qui s'écarte du départ :
 * une valeur de départ améliorée plus tard profite à qui n'y a pas touché.
 */
export function lireParametres(saisie: Record<string, unknown>): { valeurs: Partial<Record<CleParametre, number>> } | { erreur: string } {
  const valeurs: Partial<Record<CleParametre, number>> = {};
  for (const [cle, r] of Object.entries(PARAMETRES) as [CleParametre, Parametre][]) {
    const v = saisie[cle];
    if (v === undefined) continue;
    if (!valide(r, v)) {
      const borne = (n: number) => (r.unite === "heure" ? heureTexte(n) : String(n));
      return { erreur: `« ${r.libelle} » : entre ${borne(r.min)} et ${borne(r.max)}.` };
    }
    if (v !== r.depart) valeurs[cle] = v;
  }
  const refus = refusEnsemble((cle) => valeurs[cle] ?? PARAMETRES[cle].depart);
  return refus ? { erreur: refus } : { valeurs };
}

export const MENTION_MAX = 60;

/** Un intitulé de l'écran et ce que l'entreprise lit à sa place. */
export const TEXTES_PROPRES_MAX = 300;
const TEXTE_MAX = 300;

export function lireTextesPropres(lignes: { de: string; vers: string }[]): { textes: Record<string, string> } | { erreur: string } {
  const textes: Record<string, string> = {};
  for (const l of lignes) {
    const de = l.de.replace(/\s+/g, " ").trim();
    const vers = l.vers.replace(/\s+/g, " ").trim();
    if (!de && !vers) continue;
    if (!de) return { erreur: `Indiquez l'intitulé que « ${vers} » remplace.` };
    if (!vers) return { erreur: `Indiquez par quoi remplacer « ${de} ».` };
    if (!/\p{L}{2}/u.test(de)) return { erreur: `« ${de} » est trop court pour être remplacé.` };
    if (de.length > TEXTE_MAX || vers.length > TEXTE_MAX) return { erreur: `Un intitulé fait ${TEXTE_MAX} caractères au plus.` };
    if (Object.hasOwn(textes, de)) return { erreur: `« ${de} » est remplacé deux fois.` };
    if (de !== vers) textes[de] = vers;
  }
  return Object.keys(textes).length > TEXTES_PROPRES_MAX ? { erreur: `${TEXTES_PROPRES_MAX} intitulés au plus.` } : { textes };
}
