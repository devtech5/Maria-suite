import type { Droit } from "@/lib/droits/catalogue";

/**
 * Signer les fiches de l'application, règles pures : quelles fiches, quelles
 * cases, et qui signe dans laquelle.
 */

export const TYPES_FICHE = {
  bon_caisse: "Bon de caisse",
  commande_interne: "Bon de commande interne",
  avance: "Avance au personnel",
  tableau_caisse: "Tableau de caisse",
  ordre_virement: "Ordre de virement",
  commande_achat: "Bon de commande fournisseur",
  conge: "Demande de congé",
  permission: "Demande de permission",
  contrat_travail: "Contrat de travail",
  bulletin_paie: "Bulletin de paie",
  attestation_travail: "Attestation de travail",
  rapport_journalier: "Rapport journalier",
  rapport_taches: "Récapitulatif des tâches",
  evaluation: "Fiche d'évaluation",
  suivi_chantier: "Fiche de suivi des travaux",
  journal_chantier: "Journal de chantier",
  dossier_mensuel: "Dossier mensuel",
  bordereau: "Bordereau de transmission",
  courrier: "Courrier",
  rapport_commercial: "Rapport commercial",
  rapport_visite: "Rapport de visite",
  plan_travail: "Plan de travail du technicien",
  hebdo_chantier: "Rapport hebdomadaire de chantier",
  controle_chantier: "Contrôle de chantier",
  bon_magasin: "Bon de magasin",
  ordre_mission: "Ordre de mission",
  note_service: "Note de service",
  rapport_faits: "Rapport des faits",
  demande_explications: "Demande d'explications",
  notification_sanction: "Notification de sanction",
} as const;

/** Fiches disciplinaires : au registre des signatures, seuls ceux qui les ont signées ou qui suivent ces dossiers les voient. */
export const FICHES_DISCIPLINE = ["rapport_faits", "demande_explications", "notification_sanction"] as const;

export type TypeFiche = keyof typeof TYPES_FICHE;
export const estTypeFiche = (v: string): v is TypeFiche => Object.hasOwn(TYPES_FICHE, v);

/** Une case de la fiche, et qui peut la signer. */
export interface CaseVisa {
  place: string;
  /** Libellé imprimé : « La Comptable ». */
  qualite: string;
  /** Titulaire attendu, quand l'application le connaît. */
  nom?: string | null;
  /** Comptes à qui la case revient en propre. */
  comptes?: readonly (string | null | undefined)[];
  /** À défaut du titulaire, qui détient l'un de ces droits signe pour son ordre. */
  droits?: readonly Droit[];
  /** Qui détient l'un de ces droits recueille ici la signature de la personne présente, sur son propre appareil. */
  surPlace?: readonly Droit[];
  /** La même chose, quand la page a déjà décidé que celui qui regarde peut recueillir. */
  recueillir?: boolean;
  /** Ligne imprimée sous le libellé tant que la case est vide : « Lu et approuvé », « Reçu la somme »… */
  mention?: string;
  /** Le cachet de l'entreprise s'appose avec la signature. */
  cachet?: boolean;
  /** Jour déjà porté dans la case, pour la fiche signée sur papier : approbation, décaissement… */
  date?: Date | null;
  /** Hors du circuit : le bénéficiaire acquitte la somme quand il la reçoit, pas à un rang. */
  horsOrdre?: boolean;
}

/** Préfixe d'une case ajoutée au circuit pour un poste du Personnel. */
export const PLACE_POSTE = "poste:";

/**
 * Le circuit réglé, appliqué aux cases de la fiche : cases retirées, postes
 * ajoutés, ordre choisi. Une étape inconnue (poste supprimé) est ignorée ; un
 * circuit devenu vide laisse les cases de départ.
 */
export function appliquerCircuit(base: readonly CaseVisa[], etapes: readonly { place: string }[] | null, poste: (id: string) => CaseVisa | null): CaseVisa[] {
  if (!etapes) return [...base];
  const vues = new Set<string>();
  const cases = etapes.flatMap(({ place }) => {
    if (vues.has(place)) return [];
    vues.add(place);
    const c = place.startsWith(PLACE_POSTE) ? poste(place.slice(PLACE_POSTE.length)) : base.find((b) => b.place === place);
    return c ? [c] : [];
  });
  return cases.length > 0 ? cases : [...base];
}

/**
 * La case qu'il faut signer avant celle-ci, ou `null` si son tour est venu.
 * Une case dont aucun compte n'est titulaire (poste vacant, collaborateur sans
 * accès) n'arrête personne : on ne ferait attendre la direction pour rien.
 */
export function casePrecedente(cases: readonly CaseVisa[], place: string, signees: ReadonlySet<string>): CaseVisa | null {
  for (const c of cases) {
    if (c.place === place) return null;
    if (!c.horsOrdre && c.comptes?.some(Boolean) && !signees.has(c.place)) return c;
  }
  return null;
}

export interface Signataire {
  userId: string;
  nom: string;
  droits: ReadonlySet<string>;
}

export type FaconDeSigner = { facon: "compte"; pourOrdre: string | null } | { facon: "sur_place" };

const memeNom = (a: string, b: string) => a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");

/**
 * Comment cette personne signe cette case : en son nom, pour l'ordre du
 * titulaire, en recueillant sur place la signature d'un autre, ou pas du tout.
 *
 * `engage` : ce compte a déjà signé cette fiche, ou en tient une autre case.
 * Il ne signe alors pour l'ordre de personne — la PDG ne vise pas aussi pour
 * la comptable. Les cases dont il est lui-même titulaire lui restent toutes :
 * la PDG peut être aussi le responsable hiérarchique. Recueillir la
 * signature d'un autre n'est pas signer.
 */
export function faconsDeSigner(c: CaseVisa, qui: Signataire, engage = false): FaconDeSigner[] {
  const facons: FaconDeSigner[] = [];
  const titulaire = (c.comptes ?? []).includes(qui.userId);
  if (titulaire) facons.push({ facon: "compte", pourOrdre: null });
  else if (!engage && c.droits?.some((d) => qui.droits.has(d))) facons.push({ facon: "compte", pourOrdre: c.nom && !memeNom(c.nom, qui.nom) ? c.nom : null });
  if (!titulaire && (c.recueillir || c.surPlace?.some((d) => qui.droits.has(d)))) facons.push({ facon: "sur_place" });
  return facons;
}

/** Ce qu'une fiche imprime dans une case signée. */
export interface VisaPose {
  id: string;
  place: string;
  nom: string;
  pourOrdre: string | null;
  recueilliePar: string | null;
  mode: "dessinee" | "tapee";
  trace: string;
  signeLe: Date;
  /** La fiche a été corrigée depuis : la case est à signer de nouveau. */
  perimee: boolean;
  /** Celui qui regarde peut la retirer : c'est la sienne, ou il l'a recueillie. */
  retirable: boolean;
}

/** Les cases d'une fiche dans l'ordre du circuit, chacune avec sa signature. */
export type CaseImprimee = Pick<CaseVisa, "place" | "qualite" | "nom" | "mention" | "cachet" | "date"> & { visa: VisaPose | null };

/** Référence courte imprimée sous la signature, retrouvée au registre. */
export const referenceVisa = (id: string) => id.replaceAll("-", "").slice(-8).toUpperCase();

type Depart = Pick<CaseVisa, "place" | "qualite" | "mention" | "cachet" | "horsOrdre">;

const COMPTABLE: Depart = { place: "comptable", qualite: "La Comptable" };
const PDG: Depart = { place: "pdg", qualite: "La PDG", cachet: true };
const RESPONSABLE: Depart = { place: "responsable", qualite: "Le responsable hiérarchique" };
const RECU: Depart = { place: "beneficiaire", qualite: "Le bénéficiaire", mention: "« Reçu la somme ci-dessus »", horsOrdre: true };

/**
 * Cases de chaque fiche, dans l'ordre hiérarchique de départ : l'intéressé,
 * son responsable, le service, puis la direction. L'entreprise le change dans
 * « Circuits de signature ».
 */
export const CIRCUITS_DEPART: Record<TypeFiche, readonly Depart[]> = {
  bon_caisse: [COMPTABLE, PDG, RECU],
  commande_interne: [{ place: "beneficiaire", qualite: "Le bénéficiaire" }, COMPTABLE, PDG],
  avance: [COMPTABLE, PDG, RECU],
  tableau_caisse: [{ place: "caissier", qualite: "Le caissier" }, COMPTABLE, PDG],
  ordre_virement: [PDG],
  commande_achat: [COMPTABLE, PDG],
  conge: [{ place: "demandeur", qualite: "Le demandeur" }, RESPONSABLE, { place: "direction", qualite: "La direction / RH" }],
  permission: [{ place: "demandeur", qualite: "Le demandeur" }, RESPONSABLE, { place: "direction", qualite: "La direction / RH" }],
  contrat_travail: [
    { place: "salarie", qualite: "Le Salarié", mention: "« Lu et approuvé »" },
    { place: "employeur", qualite: "Pour l'Employeur", mention: "« Lu et approuvé »" },
  ],
  bulletin_paie: [
    { place: "employeur", qualite: "L'Employeur", cachet: true },
    { place: "salarie", qualite: "Le Salarié", mention: "Pour acquit" },
  ],
  note_service: [PDG],
  attestation_travail: [{ place: "employeur", qualite: "L'Employeur", cachet: true }],
  rapport_journalier: [{ place: "collaborateur", qualite: "Le collaborateur" }, RESPONSABLE, { place: "pdg", qualite: "La direction" }],
  rapport_taches: [{ place: "auteur", qualite: "Établi par" }, { place: "gerant", qualite: "Le Gérant" }, { place: "pdg", qualite: "La direction générale" }],
  evaluation: [{ place: "collaborateur", qualite: "Le collaborateur", mention: "Lu et pris connaissance" }, RESPONSABLE, { place: "pdg", qualite: "La direction générale" }],
  suivi_chantier: [
    { place: "chef_chantier", qualite: "Le chef de chantier" },
    { place: "responsable_travaux", qualite: "Le responsable du volet construction" },
    { place: "bailleur", qualite: "Le bailleur" },
  ],
  journal_chantier: [
    { place: "entreprise", qualite: "Visa d'entreprise" },
    { place: "maitre_oeuvre", qualite: "Visa du maître d'œuvre" },
  ],
  dossier_mensuel: [{ place: "comptable", qualite: "Le service comptable" }, { place: "pdg", qualite: "La direction" }],
  bordereau: [{ place: "remis", qualite: "Remis par" }, { place: "recu", qualite: "Reçu par" }],
  courrier: [{ place: "signataire", qualite: "Le signataire" }],
  rapport_commercial: [{ place: "commercial", qualite: "Le commercial" }, { place: "gerant", qualite: "Le Gérant" }],
  rapport_visite: [{ place: "redacteur", qualite: "Le rédacteur" }, { place: "responsable_projets", qualite: "Le responsable de projets" }],
  plan_travail: [{ place: "technicien", qualite: "Le technicien" }, { place: "responsable_travaux", qualite: "Le responsable des travaux" }],
  hebdo_chantier: [{ place: "technicien", qualite: "Le technicien" }, { place: "responsable_travaux", qualite: "Le responsable des travaux" }],
  controle_chantier: [
    { place: "technicien", qualite: "Le technicien" },
    { place: "responsable_travaux", qualite: "Le responsable des travaux" },
    { place: "client", qualite: "Le client ou son représentant", mention: "Nom et qualité" },
  ],
  ordre_mission: [{ place: "missionnaire", qualite: "Le chef de mission" }, { place: "assistant", qualite: "L'Assistant(e)" }, PDG],
  // Celui qui livre ou qui reçoit signe sur le téléphone du magasinier, au moment de la remise.
  bon_magasin: [
    { place: "magasinier", qualite: "Le magasinier" },
    { place: "remise", qualite: "Le livreur ou le bénéficiaire", horsOrdre: true },
    { place: "responsable_travaux", qualite: "Le responsable du chantier" },
  ],
  rapport_faits: [{ place: "auteur", qualite: "L'auteur du rapport" }],
  demande_explications: [
    { place: "direction", qualite: "La direction", cachet: true },
    { place: "salarie", qualite: "Le collaborateur", mention: "« Reçu en main propre le … »" },
  ],
  // Signer la décharge, c'est l'avoir reçue, pas l'accepter.
  notification_sanction: [
    { place: "direction", qualite: "La direction", cachet: true },
    { place: "salarie", qualite: "Le collaborateur", mention: "« Reçu notification le … »" },
  ],
};

/** Les cases de départ d'une fiche, chacune avec qui la signe. */
export const casesDe = (type: TypeFiche, qui: Record<string, Omit<CaseVisa, "place" | "qualite">>): CaseVisa[] =>
  CIRCUITS_DEPART[type].map((c) => ({ ...c, ...qui[c.place] }));

/** Régler les circuits revient à la direction, et à qui règle l'entreprise. */
export const peutReglerCircuits = (droits: ReadonlySet<string>) => droits.has("organisation.parametres.gerer") || droits.has("budgets.direction.valider");
