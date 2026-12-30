/**
 * Courriers rédigés et imputés : les règles, sans base ni React.
 *
 * Tout compte écrit un courrier (saisi ou importé). Avant de sortir, il passe
 * deux regards, dans l'ordre (direction, 30 décembre 2026) : l'assistant(e)
 * vérifie sa CONFORMITÉ, puis la PDG le VALIDE. Validé, il s'imprime,
 * s'envoie à l'extérieur, ou s'IMPUTE à un ou plusieurs départements. Chaque
 * département ACCUSE RÉCEPTION, puis TRAITE avec une réponse, ou réoriente.
 *
 * Un courrier transmis ne se corrige plus : ce que les uns ont lu et signé
 * reste ce que les autres liront.
 */

export const STATUTS_IMPUTATION = ["impute", "recu", "traite"] as const;
export type StatutImputation = (typeof STATUTS_IMPUTATION)[number];
export const LIBELLE_IMPUTATION: Record<StatutImputation, string> = { impute: "À recevoir", recu: "Reçu", traite: "Traité" };

export const STATUTS_COURRIER = ["brouillon", "a_verifier", "a_valider", "valide"] as const;
export type StatutCourrier = (typeof STATUTS_COURRIER)[number];

/** Chaque pas du circuit, dans l'historique. « corriger » : la correction de qui vérifie ou valide. */
export const ACTIONS_COURRIER = ["soumettre", "verifier", "valider", "renvoyer", "corriger", "reprendre"] as const;
export type ActionCourrier = (typeof ACTIONS_COURRIER)[number];
export const LIBELLE_ACTION_COURRIER: Record<ActionCourrier, string> = {
  soumettre: "Soumis",
  verifier: "Déclaré conforme",
  valider: "Validé",
  renvoyer: "Renvoyé à corriger",
  corriger: "Corrigé pendant l'examen",
  reprendre: "Repris par son auteur",
};
export const MOTIF_RENVOI_MAX = 1000;

export const PRIORITES = { normale: "Normale", haute: "Haute", urgente: "Urgente" } as const;
export type Priorite = keyof typeof PRIORITES;
export const estPriorite = (v: unknown): v is Priorite => typeof v === "string" && Object.hasOwn(PRIORITES, v);

export type CanalEnvoi = "email" | "whatsapp";
export const CANAUX_ENVOI: Record<CanalEnvoi, string> = { email: "E-mail", whatsapp: "WhatsApp" };

export const INSTRUCTIONS_MAX = 1000;
export const REPONSE_MAX = 2000;
export const DEPARTEMENTS_MAX = 20;

/** Fichiers dont le contenu se lit. L'ancien .doc de Word n'en est pas. */
export const EXTENSIONS_IMPORT = ["jpg", "jpeg", "png", "webp", "pdf", "docx", "txt"] as const;

export interface ActeurCourrier {
  userId: string;
  estProprietaire: boolean;
  /** Départements de sa fiche au Personnel. */
  serviceIds: readonly string[];
  /** Tient les courriers de l'entreprise : voit et corrige ceux des autres. */
  gerer: boolean;
  /** Consulte les documents de l'entreprise : lit les courriers non confidentiels. */
  consulter: boolean;
  /** Impute le courrier de l'entreprise : répond pour un département absent. */
  imputer: boolean;
  /** Vérifie la conformité : l'assistant(e) de la PDG. */
  verifier: boolean;
  /** Donne la validation définitive. */
  valider: boolean;
  /** La PDG elle-même : son propre courrier n'attend personne. */
  estPdg: boolean;
}

export interface CourrierVu {
  auteurId: string | null;
  confidentiel: boolean;
  statut: StatutCourrier;
  /** Importé : ce peut être un courrier reçu de l'extérieur. */
  importe: boolean;
  /** Qui l'a déclaré conforme ou validé. */
  examinateurs?: readonly (string | null)[];
  /** Sa signature est attendue ou posée sur le courrier. */
  signataire?: boolean;
  /** Il a écrit le courrier auquel celui-ci a répondu. */
  recuEnReponse?: boolean;
}

export interface ImputationVue {
  serviceId: string;
  destinataireUserId: string | null;
  imputeParUserId: string | null;
  statut: StatutImputation;
}

type Qui = Pick<ActeurCourrier, "userId" | "serviceIds">;

/** Cette imputation s'adresse-t-elle à lui ? Confidentiel et nominatif : à la seule personne nommée. */
export function estDestinataire(a: Qui, c: Pick<CourrierVu, "confidentiel">, i: Pick<ImputationVue, "serviceId" | "destinataireUserId">): boolean {
  if (i.destinataireUserId === a.userId) return true;
  return a.serviceIds.includes(i.serviceId) && !(c.confidentiel && i.destinataireUserId !== null);
}

export function voitCourrier(a: ActeurCourrier, c: CourrierVu, imputations: readonly ImputationVue[]): boolean {
  if (a.estProprietaire || c.auteurId === a.userId || c.signataire || c.recuEnReponse) return true;
  // Qui examine un courrier le lit, confidentiel compris, pendant l'examen et après sa décision.
  if (aExaminer(a, c) || c.examinateurs?.includes(a.userId)) return true;
  if (imputations.some((i) => i.imputeParUserId === a.userId || estDestinataire(a, c, i))) return true;
  return !c.confidentiel && (a.gerer || a.consulter || a.imputer);
}

/** Le courrier attend un regard que ce compte peut porter. */
export const aExaminer = (a: ActeurCourrier, c: Pick<CourrierVu, "statut">): boolean =>
  (c.statut === "a_verifier" && (a.verifier || a.valider)) || (c.statut === "a_valider" && a.valider);

export interface GestesExamen {
  /** Le déclarer conforme : il passe à la validation. */
  verifier: boolean;
  /** Le valider définitivement ; dès la vérification si l'assistant(e) est absent(e). */
  valider: boolean;
  renvoyer: boolean;
}

/** Ce qu'il peut décider. Personne n'examine son propre courrier, sauf la PDG et le propriétaire. */
export function gestesExamen(a: ActeurCourrier, c: Pick<CourrierVu, "auteurId" | "statut">): GestesExamen {
  const permis = c.auteurId !== a.userId || a.estPdg || a.estProprietaire;
  const verifier = permis && c.statut === "a_verifier" && a.verifier;
  const valider = permis && (c.statut === "a_verifier" || c.statut === "a_valider") && a.valider;
  return { verifier, valider, renvoyer: (verifier || valider) && c.auteurId !== a.userId };
}

/**
 * Où va un courrier soumis : à la vérification ; droit à la validation si son
 * auteur vérifie lui-même, ou si personne d'autre ne peut le faire ; validé
 * d'emblée si c'est la PDG qui l'a écrit.
 */
export function statutSoumis(a: ActeurCourrier, auteurId: string | null, verificateurs: readonly string[]): StatutCourrier {
  if (a.estPdg && auteurId === a.userId) return "valide";
  return verificateurs.length === 0 || (auteurId !== null && verificateurs.includes(auteurId)) ? "a_valider" : "a_verifier";
}

/**
 * Qui répond : le département concerné, jamais l'auteur du courrier. Qui
 * impute le courrier de l'entreprise répond aussi pour un département sans
 * compte, sauf confidentiel.
 */
export function peutTraiter(a: ActeurCourrier, c: CourrierVu, i: ImputationVue): boolean {
  if (i.statut === "traite") return false;
  if (a.estProprietaire) return true;
  if (c.auteurId === a.userId) return false;
  return estDestinataire(a, c, i) || (a.imputer && !c.confidentiel);
}

export interface GestesCourrier {
  modifier: boolean;
  soumettre: boolean;
  /** Le ramener au brouillon pour le corriger : l'examen repart au début. */
  reprendre: boolean;
  imprimer: boolean;
  imputer: boolean;
  envoyer: boolean;
  retirer: boolean;
}

/** Ce qu'il peut faire du courrier. `transmis` : imputé, envoyé ou remis en réponse. */
export function gestesCourrier(a: ActeurCourrier, c: CourrierVu, transmis: boolean): GestesCourrier {
  const sien = c.auteurId === a.userId || a.estProprietaire || (a.gerer && !c.confidentiel);
  const valide = c.statut === "valide";
  const brouillon = c.statut === "brouillon";
  return {
    // Qui examine corrige une coquille sans renvoyer ; l'historique le dit.
    modifier: !transmis && (brouillon ? sien : aExaminer(a, c) && (gestesExamen(a, c).verifier || gestesExamen(a, c).valider)),
    soumettre: sien && brouillon,
    reprendre: sien && !transmis && !brouillon,
    retirer: sien && !transmis,
    imprimer: valide,
    envoyer: sien && valide,
    // Un courrier importé peut venir de l'extérieur : le distribuer n'attend pas de validation.
    imputer: (valide || c.importe) && (sien || (a.imputer && !c.confidentiel)),
  };
}

/** On reprend une imputation tant que personne ne l'a reçue. */
export function peutReprendre(a: ActeurCourrier, c: CourrierVu, i: ImputationVue): boolean {
  return i.statut === "impute" && (i.imputeParUserId === a.userId || gestesCourrier(a, c, false).retirer);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Ce qui empêche une imputation, ou null. */
export function refusImputation(i: { serviceIds: readonly string[]; instructions: string; delaiReponse: string; priorite: string }, aujourdhui: string): string | null {
  if (i.serviceIds.length === 0) return "Choisissez au moins un département.";
  if (i.serviceIds.length > DEPARTEMENTS_MAX) return `${DEPARTEMENTS_MAX} départements au plus à la fois.`;
  if (i.instructions.trim().length > INSTRUCTIONS_MAX) return `Les instructions dépassent ${INSTRUCTIONS_MAX} caractères.`;
  if (i.delaiReponse && (!DATE.test(i.delaiReponse) || Number.isNaN(Date.parse(i.delaiReponse)))) return "La date de réponse est illisible.";
  if (i.delaiReponse && i.delaiReponse < aujourdhui) return "La date de réponse ne peut pas être déjà passée.";
  if (!estPriorite(i.priorite)) return "Priorité inconnue.";
  return null;
}

export const enRetard = (i: { statut: StatutImputation; delaiReponse: string | null }, aujourdhui: string): boolean => i.statut !== "traite" && i.delaiReponse !== null && i.delaiReponse < aujourdhui;

/** Où en est un courrier, en un mot, pour la liste de son auteur. */
export function resumeSuivi(imputations: readonly { statut: StatutImputation }[], envoye: boolean, remisEnReponse: boolean, statut: StatutCourrier, aCorriger = false): { libelle: string; ton: "neutre" | "marque" | "valide" | "alerte" } {
  const n = imputations.length;
  if (n > 0) {
    const traites = imputations.filter((i) => i.statut === "traite").length;
    if (traites === n) return { libelle: "Traité", ton: "valide" };
    if (traites > 0) return { libelle: `Traité par ${traites} sur ${n}`, ton: "marque" };
    if (imputations.some((i) => i.statut === "recu")) return { libelle: "Reçu", ton: "marque" };
    return { libelle: "Imputé, à recevoir", ton: "alerte" };
  }
  if (remisEnReponse) return { libelle: "Remis en réponse", ton: "valide" };
  if (envoye) return { libelle: "Envoyé", ton: "valide" };
  if (statut === "a_verifier") return { libelle: "À vérifier", ton: "alerte" };
  if (statut === "a_valider") return { libelle: "Conforme, à valider", ton: "alerte" };
  if (statut === "valide") return { libelle: "Validé, à transmettre", ton: "marque" };
  return aCorriger ? { libelle: "À corriger", ton: "alerte" } : { libelle: "Brouillon", ton: "neutre" };
}

/** Objet d'une réponse, sans empiler les « Réponse : ». */
export const objetReponse = (objet: string): string => (/^réponse\b/i.test(objet) ? objet : `Réponse : ${objet}`).slice(0, 200);

/** Le type réel d'un fichier importé, d'après ses premiers octets et son nom ; `null` s'il n'est pas admis. */
export function typeImporte(nom: string, debut: Uint8Array): string | null {
  const ext = nom.toLowerCase().split(".").pop() ?? "";
  const commence = (...o: number[]) => o.every((x, i) => debut[i] === x);
  if (commence(0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (commence(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (commence(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (commence(0x52, 0x49, 0x46, 0x46) && debut[8] === 0x57 && debut[9] === 0x45) return "image/webp";
  if (commence(0x50, 0x4b, 0x03, 0x04) && ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return ext === "txt" && !debut.includes(0) ? "text/plain" : null;
}
