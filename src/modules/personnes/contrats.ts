/**
 * Contrat de travail : règles pures, sans base.
 *
 * Le contrat se génère depuis un modèle conforme au droit ivoirien (loi
 * n° 2015-532 du 20 juillet 2015 portant Code du travail, Convention
 * collective interprofessionnelle du 19 juillet 1977). Le texte se construit
 * ici, article par article, à partir de ce que la pièce a figé à sa
 * génération : la feuille imprimée et les tests lisent les mêmes phrases.
 *
 * Le modèle est un point de départ rédigé pour MARIA GROUP : il reste à faire
 * relire par le conseil de l'entreprise avant la première signature.
 */

import { montantEnLettres } from "@/lib/lettres";
import type { CategorieSocioprofessionnelle } from "@/lib/comptabilite/categories-socioprofessionnelles";
import { fmt } from "@/lib/format";

import { dateLongue, designation, estFeminin } from "./attestations";
import { symboleDevise } from "@/lib/reglages";
import { referentielEntreprise } from "@/lib/pays";
import { parametre } from "@/lib/parametres";

/** Les trois modèles : contrat à durée indéterminée, à durée déterminée, convention de stage. */
export const MODELES_CONTRAT = ["cdi", "cdd", "stage"] as const;
export type ModeleContrat = (typeof MODELES_CONTRAT)[number];

export const LIBELLE_MODELE: Record<ModeleContrat, string> = {
  cdi: "Contrat de travail à durée indéterminée",
  cdd: "Contrat de travail à durée déterminée",
  stage: "Convention de stage",
};

/** Le modèle proposé pour un type de contrat de la fiche : une embauche « à l'essai » se signe en CDI avec essai. */
export function modelePourContrat(contrat: "cdi" | "cdd" | "stage" | "essai"): ModeleContrat {
  return contrat === "essai" ? "cdi" : contrat;
}

/**
 * Période d'essai d'usage, en mois, selon la catégorie du poste : un mois
 * pour les employés et ouvriers, deux pour la maîtrise et les techniciens,
 * trois pour les cadres. Renouvelable une fois, pour une durée égale.
 */
export function essaiParDefaut(categorie: CategorieSocioprofessionnelle | null): number {
  switch (categorie) {
    case "cadre_superieur":
    case "cadre_moyen":
      return 3;
    case "maitrise":
      return 2;
    default:
      return 1;
  }
}

/** Durée légale hebdomadaire du travail en Côte d'Ivoire, pour les activités non agricoles. */
export const dureeLegaleHebdo = (): number => parametre("dureeHebdo");
/** Durée maximale d'un CDD, renouvellements compris, en mois. */
export const dureeMaxCddMois = (): number => parametre("cddMaxMois");
export const essaiMaxMois = (): number => parametre("essaiMaxMois");
export const LONGUEUR_MAX_CLAUSES = 3000;

/** Ce que le contrat fige à sa génération : l'entreprise, le salarié, les conditions. */
export interface DonneesContrat {
  modele: ModeleContrat;
  // Employeur
  entreprise: string;
  formeJuridique: string | null;
  capitalSocial: number | null;
  devise: string;
  siege: string | null;
  rccm: string | null;
  identifiantFiscal: string | null;
  numeroEmployeurSocial: string | null;
  signataireNom: string;
  signataireQualite: string;
  // Salarié
  civilite: string | null;
  sexe: string | null;
  nom: string;
  matricule: string;
  dateNaissance: string | null;
  lieuNaissance: string | null;
  nationalite: string | null;
  adresse: string | null;
  numeroCnps: string | null;
  // Conditions
  poste: string;
  categorie: string | null;
  service: string | null;
  lieuTravail: string;
  debut: string;
  fin: string | null;
  motifCdd: string | null;
  essaiMois: number;
  dureeHebdo: number;
  salaireBase: number;
  /** Net mensuel convenu ; absent ou nul, l'accord porte sur le brut. */
  netConvenu?: number | null;
  avantages: string | null;
  clausesParticulieres: string | null;
}

export interface Article {
  titre: string;
  paragraphes: string[];
}

/** « 250 000 FCFA (Deux cent cinquante mille francs CFA) ». */
export function montantContrat(montant: number, devise: string): string {
  const code = devise === "XOF" ? symboleDevise() : devise;
  return `${fmt(montant).replace(/\u202f/g, " ")} ${code} (${montantEnLettres(montant, devise)})`;
}

/** Comparution de l'employeur : raison sociale, forme, capital, siège, immatriculations, représentant. */
export function comparutionEmployeur(d: DonneesContrat): string {
  const morceaux = [d.entreprise];
  if (d.formeJuridique) morceaux.push(d.formeJuridique);
  if (d.capitalSocial) morceaux.push(`au capital de ${montantContrat(d.capitalSocial, d.devise).split(" (")[0]}`);
  if (d.siege) morceaux.push(`dont le siège est situé à ${d.siege}`);
  if (d.rccm) morceaux.push(`immatriculée au ${referentielEntreprise().registre} sous le n° ${d.rccm}`);
  if (d.identifiantFiscal) morceaux.push(`${referentielEntreprise().identifiantFiscal} ${d.identifiantFiscal}`);
  if (d.numeroEmployeurSocial) morceaux.push(`n° employeur CNPS ${d.numeroEmployeurSocial}`);
  return `${morceaux.join(", ")}, représentée par ${d.signataireNom}, en sa qualité de ${d.signataireQualite}, ci-après dénommée « l'Employeur »,`;
}

/** Comparution du salarié (ou du stagiaire) : identité telle que la fiche la porte. */
export function comparutionSalarie(d: DonneesContrat): string {
  const feminin = estFeminin(d);
  const morceaux = [designation(d)];
  if (d.dateNaissance) morceaux.push(`${feminin ? "née" : "né"} le ${dateLongue(d.dateNaissance)}${d.lieuNaissance ? ` à ${d.lieuNaissance}` : ""}`);
  else if (d.lieuNaissance) morceaux.push(`${feminin ? "née" : "né"} à ${d.lieuNaissance}`);
  if (d.nationalite) morceaux.push(`de nationalité ${d.nationalite}`);
  if (d.adresse) morceaux.push(`${feminin ? "domiciliée" : "domicilié"} à ${d.adresse}`);
  if (d.numeroCnps && d.modele !== "stage") morceaux.push(`n° CNPS ${d.numeroCnps}`);
  morceaux.push(`matricule ${d.matricule}`);
  const role = d.modele === "stage" ? (feminin ? "la Stagiaire" : "le Stagiaire") : feminin ? "la Salariée" : "le Salarié";
  return `${morceaux.join(", ")}, ci-après dénommé${feminin ? "e" : ""} « ${role.charAt(0).toUpperCase()}${role.slice(1)} ».`;
}

/** « le Salarié », « la Salariée », « le Stagiaire »… */
function partie(d: DonneesContrat): string {
  const feminin = estFeminin(d);
  if (d.modele === "stage") return feminin ? "la Stagiaire" : "le Stagiaire";
  return feminin ? "la Salariée" : "le Salarié";
}

const mois = (n: number) => (n === 1 ? "un (1) mois" : `${n === 2 ? "deux" : n === 3 ? "trois" : String(n)} (${n}) mois`);

/** Le corps du contrat, article par article, numérotés dans l'ordre. */
export function articlesContrat(d: DonneesContrat): Article[] {
  const lui = partie(d);
  const Lui = lui.charAt(0).toUpperCase() + lui.slice(1);
  const e = estFeminin(d) ? "e" : "";
  const il = estFeminin(d) ? "elle" : "il";
  const articles: Article[] = [];

  if (d.modele === "stage") {
    articles.push({
      titre: "Objet",
      paragraphes: [
        `La présente convention a pour objet de définir les conditions dans lesquelles ${lui} effectue un stage au sein de ${d.entreprise}, en qualité de ${d.poste}${d.service ? `, au service ${d.service}` : ""}. Le stage a un but de formation pratique : il ne constitue pas un contrat de travail.`,
      ],
    });
    articles.push({
      titre: "Durée",
      paragraphes: [`Le stage débute le ${dateLongue(d.debut)}${d.fin ? ` et prend fin le ${dateLongue(d.fin)}` : ""}. Il peut être interrompu à tout moment par l'une ou l'autre des parties, moyennant un délai de prévenance de huit (8) jours.`],
    });
    articles.push({
      titre: "Lieu et horaires",
      paragraphes: [`Le stage se déroule à ${d.lieuTravail}. ${Lui} est soumis${e} aux horaires en vigueur dans l'entreprise, dans la limite de ${d.dureeHebdo} heures par semaine, ainsi qu'au règlement intérieur.`],
    });
    articles.push({
      titre: "Gratification",
      paragraphes: [
        d.salaireBase > 0
          ? `${Lui} perçoit une gratification mensuelle ${d.netConvenu ? `nette de ${montantContrat(d.netConvenu, d.devise)}` : `de ${montantContrat(d.salaireBase, d.devise)}`}.`
          : `Le stage n'ouvre droit à aucune gratification. Les frais engagés pour les besoins du service sont remboursés sur justificatifs.`,
        ...(d.avantages ? [`Avantages : ${d.avantages}`] : []),
      ],
    });
    articles.push({
      titre: "Obligations du stagiaire",
      paragraphes: [`${Lui} s'engage à respecter la discipline de l'entreprise et à garder le secret sur toutes les informations dont ${il} aurait connaissance pendant et après le stage.`],
    });
    articles.push({
      titre: "Fin du stage",
      paragraphes: [`À l'issue du stage, l'Employeur délivre à ${lui} une attestation de stage précisant sa durée et les fonctions occupées.`],
    });
  } else {
    articles.push({
      titre: "Engagement",
      paragraphes: [
        `L'Employeur engage ${lui}, qui l'accepte, en qualité de ${d.poste}${d.categorie ? `, catégorie ${d.categorie}` : ""}${d.service ? `, au sein du service ${d.service}` : ""}, à compter du ${dateLongue(d.debut)}.`,
        `${Lui} déclare être libre de tout engagement envers un autre employeur.`,
      ],
    });
    articles.push({
      titre: "Nature et durée du contrat",
      paragraphes:
        d.modele === "cdi"
          ? ["Le présent contrat est conclu pour une durée indéterminée."]
          : [
              `Le présent contrat est conclu pour une durée déterminée, du ${dateLongue(d.debut)} au ${d.fin ? dateLongue(d.fin) : "…"}${d.motifCdd ? `, pour le motif suivant : ${d.motifCdd}` : ""}.`,
              `Il prend fin de plein droit à son terme. Il ne peut être renouvelé qu'une fois et sa durée totale, renouvellement compris, ne peut excéder deux (2) ans, conformément au Code du travail.`,
            ],
    });
    if (d.essaiMois > 0) {
      articles.push({
        titre: "Période d'essai",
        paragraphes: [
          `Le présent contrat ne devient définitif qu'à l'issue d'une période d'essai de ${mois(d.essaiMois)}, renouvelable une fois pour une durée égale par accord écrit des parties. Pendant cette période, chacune des parties peut y mettre fin à tout moment, sans préavis ni indemnité.`,
        ],
      });
    }
    articles.push({
      titre: "Fonctions et lieu de travail",
      paragraphes: [
        `${Lui} exerce les fonctions de ${d.poste} et toute tâche connexe que l'Employeur lui confie dans le cadre de sa qualification. ${Lui} est placé${e} sous l'autorité de la direction ou de toute personne qu'elle désigne.`,
        `Le lieu de travail est fixé à ${d.lieuTravail}. Pour les besoins du service, notamment sur les chantiers et sites de l'entreprise, ${lui} peut être appelé${e} à se déplacer ou à être affecté${e} dans un autre lieu en Côte d'Ivoire.`,
      ],
    });
    articles.push({
      titre: "Durée du travail",
      paragraphes: [
        `La durée du travail est fixée à ${d.dureeHebdo} heures par semaine${d.dureeHebdo === dureeLegaleHebdo() ? ", durée légale" : ""}, selon les horaires en vigueur dans l'entreprise. Les heures supplémentaires effectuées à la demande de l'Employeur sont rémunérées aux taux majorés prévus par la réglementation.`,
      ],
    });
    articles.push({
      titre: "Rémunération",
      paragraphes: [
        d.netConvenu
          ? `En contrepartie de son travail, ${lui} perçoit un salaire mensuel net de ${montantContrat(d.netConvenu, d.devise)}, hors primes, payable à terme échu. Il correspond, à la date du présent contrat, à un salaire mensuel brut de base de ${montantContrat(d.salaireBase, d.devise)}, qui s'ajuste aux cotisations, à l'impôt et à la situation familiale en vigueur.`
          : `En contrepartie de son travail, ${lui} perçoit un salaire mensuel brut de base de ${montantContrat(d.salaireBase, d.devise)}, payable à terme échu.`,
        ...(d.avantages ? [`S'y ajoutent les primes et avantages suivants : ${d.avantages}`] : []),
        "La rémunération supporte les cotisations sociales et l'impôt sur salaire prévus par la législation ivoirienne en vigueur. Un bulletin de paie est remis à chaque paiement.",
      ],
    });
    articles.push({
      titre: "Congés payés",
      paragraphes: [`${Lui} bénéficie d'un congé payé acquis à raison de deux jours ouvrables et deux dixièmes (2,2) par mois de service effectif, augmenté le cas échéant des majorations pour ancienneté prévues par la réglementation.`],
    });
    articles.push({
      titre: "Protection sociale",
      paragraphes: [`${Lui} est déclaré${e} à la Caisse nationale de prévoyance sociale (CNPS) et bénéficie des régimes de prestations familiales, d'accidents du travail, de retraite et de couverture maladie universelle (CMU), dans les conditions légales.`],
    });
    articles.push({
      titre: "Obligations professionnelles et confidentialité",
      paragraphes: [
        `${Lui} s'engage à respecter le règlement intérieur, les consignes d'hygiène et de sécurité, notamment le port des équipements de protection sur les chantiers, et à exécuter ses fonctions avec loyauté.`,
        `${Lui} est tenu${e} au secret professionnel sur toutes les informations dont ${il} a connaissance dans l'exercice de ses fonctions, pendant toute la durée du contrat et après sa rupture.`,
      ],
    });
    articles.push({
      titre: "Rupture du contrat",
      paragraphes:
        d.modele === "cdi"
          ? ["Chacune des parties peut mettre fin au présent contrat, par écrit, sous réserve de respecter le préavis prévu par la Convention collective interprofessionnelle selon la catégorie et l'ancienneté, sauf faute lourde. La rupture à l'initiative de l'Employeur ouvre droit aux indemnités prévues par le Code du travail."]
          : ["Le présent contrat ne peut être rompu avant son terme qu'en cas d'accord des parties constaté par écrit, de faute lourde ou de force majeure. À son terme, l'indemnité de fin de contrat prévue par la réglementation est versée lorsqu'elle est due."],
    });
  }

  if (d.clausesParticulieres?.trim()) {
    articles.push({ titre: "Clauses particulières", paragraphes: d.clausesParticulieres.trim().split(/\n{2,}|\r\n\r\n/).map((p) => p.trim()).filter(Boolean) });
  }

  articles.push({
    titre: "Dispositions générales",
    paragraphes: [
      `Pour tout ce qui n'est pas prévu ${d.modele === "stage" ? "par la présente convention" : "au présent contrat"}, les parties se réfèrent à la loi n° 2015-532 du 20 juillet 2015 portant Code du travail, à ses textes d'application et à la Convention collective interprofessionnelle du 19 juillet 1977.`,
      "Tout différend né de son exécution ou de sa rupture est, à défaut de règlement amiable, porté devant la juridiction compétente du lieu de travail.",
    ],
  });

  return articles;
}

/** Motif du refus de générer, ou `null`. */
export function refusContrat(d: {
  actif: boolean;
  modele: ModeleContrat;
  debut: string;
  fin: string | null;
  essaiMois: number;
  dureeHebdo: number;
  salaireBase: number;
  signataireNom: string;
  signataireQualite: string;
  lieuTravail: string;
  clausesParticulieres: string | null;
}): string | null {
  if (!d.actif) return "Ce collaborateur n'est plus en poste.";
  if (!d.signataireNom.trim()) return "Indiquez qui signe pour l'Employeur.";
  if (!d.signataireQualite.trim()) return "Indiquez la qualité du signataire (Gérant, Responsable RH…).";
  if (!d.lieuTravail.trim()) return "Indiquez le lieu de travail.";
  if (d.modele === "cdd" && !d.fin) return "Un contrat à durée déterminée porte une date de fin.";
  if (d.fin && d.fin < d.debut) return "La date de fin précède la date d'effet.";
  if (d.modele === "cdd" && d.fin) {
    const debut = new Date(`${d.debut}T00:00:00Z`);
    const limite = new Date(Date.UTC(debut.getUTCFullYear(), debut.getUTCMonth() + dureeMaxCddMois(), debut.getUTCDate()));
    if (new Date(`${d.fin}T00:00:00Z`) > limite) return `Un contrat à durée déterminée ne peut dépasser ${dureeMaxCddMois()} mois, renouvellement compris.`;
  }
  if (!Number.isInteger(d.essaiMois) || d.essaiMois < 0 || d.essaiMois > essaiMaxMois()) return `La période d'essai va de 0 à ${essaiMaxMois()} mois (renouvelable une fois).`;
  if (!Number.isInteger(d.dureeHebdo) || d.dureeHebdo < 1 || d.dureeHebdo > 60) return "Durée hebdomadaire invalide.";
  if (!Number.isInteger(d.salaireBase) || d.salaireBase < 0) return "Salaire invalide.";
  if (d.modele !== "stage" && d.salaireBase === 0) return "Le salaire de base de la fiche est à zéro : complétez la fiche avant de générer le contrat.";
  if ((d.clausesParticulieres?.length ?? 0) > LONGUEUR_MAX_CLAUSES) return "Clauses particulières trop longues.";
  return null;
}
