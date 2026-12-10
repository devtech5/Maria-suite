/**
 * Attestation de travail : règles pures, sans base.
 *
 * Le texte se construit ici, à partir de ce que la pièce a figé à sa
 * délivrance : la feuille imprimée et les tests lisent la même phrase.
 */

export type ContratAttestation = "cdi" | "cdd" | "stage" | "essai";

export interface DonneesAttestation {
  civilite: string | null;
  sexe: string | null;
  nom: string;
  matricule: string;
  poste: string;
  contrat: ContratAttestation;
  debut: string;
  fin: string | null;
  signataireNom: string;
  signataireQualite: string;
  entreprise: string;
}

const JOUR_LONG = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** « 2026-03-01 » devient « 1 mars 2026 ». */
export function dateLongue(iso: string): string {
  return JOUR_LONG.format(new Date(`${iso}T00:00:00Z`));
}

/** Une femme se déduit du sexe, à défaut de la civilité ; sinon le masculin, l'usage administratif. */
export function estFeminin(d: { civilite: string | null; sexe: string | null }): boolean {
  if (d.sexe === "F") return true;
  if (d.sexe === "M") return false;
  return d.civilite === "Mme" || d.civilite === "Mlle";
}

const CIVILITE_LONGUE: Record<string, string> = { M: "Monsieur", Mme: "Madame", Mlle: "Mademoiselle" };

/** « Madame Aya DANIELLE », « Monsieur Koffi BERNARD » ; sans civilité, selon le sexe. */
export function designation(d: { civilite: string | null; sexe: string | null; nom: string }): string {
  const civ = d.civilite ? CIVILITE_LONGUE[d.civilite] : d.sexe ? (d.sexe === "F" ? "Madame" : "Monsieur") : null;
  return civ ? `${civ} ${d.nom}` : d.nom;
}

/** La nature du contrat, dans la phrase de l'attestation. */
export function phraseContrat(contrat: ContratAttestation, fin: string | null): string {
  switch (contrat) {
    case "cdi":
      return "sous contrat à durée indéterminée";
    case "cdd":
      return fin ? `sous contrat à durée déterminée, jusqu'au ${dateLongue(fin)}` : "sous contrat à durée déterminée";
    case "stage":
      return fin ? `en stage, jusqu'au ${dateLongue(fin)}` : "en stage";
    case "essai":
      return fin ? `en période d'essai, jusqu'au ${dateLongue(fin)}` : "en période d'essai";
  }
}

/** Le corps de l'attestation, paragraphe par paragraphe. */
export function texteAttestation(d: DonneesAttestation): string[] {
  const feminin = estFeminin(d);
  return [
    `Je soussigné(e), ${d.signataireNom}, ${d.signataireQualite} de ${d.entreprise}, atteste que ${designation(d)}, matricule ${d.matricule}, est ${feminin ? "employée" : "employé"} au sein de notre entreprise depuis le ${dateLongue(d.debut)}, en qualité de ${d.poste}, ${phraseContrat(d.contrat, d.fin)}.`,
    "En foi de quoi, la présente attestation lui est délivrée pour servir et valoir ce que de droit.",
  ];
}

export const LONGUEUR_MAX_SIGNATAIRE = 120;

/** Motif du refus de délivrer, ou `null`. Seul un collaborateur en poste reçoit une attestation de travail. */
export function refusAttestation(d: { actif: boolean; debut: string; aujourdhui: string; signataireNom: string; signataireQualite: string }): string | null {
  if (!d.actif) return "Ce collaborateur n'est plus en poste : l'attestation de travail ne vaut que pour un collaborateur en poste.";
  if (d.debut > d.aujourdhui) return "Ce collaborateur n'a pas encore pris son poste.";
  if (!d.signataireNom.trim()) return "Indiquez qui signe l'attestation.";
  if (!d.signataireQualite.trim()) return "Indiquez la qualité du signataire (Gérant, Responsable RH…).";
  if (d.signataireNom.length > LONGUEUR_MAX_SIGNATAIRE || d.signataireQualite.length > LONGUEUR_MAX_SIGNATAIRE) return "Signataire trop long.";
  return null;
}
