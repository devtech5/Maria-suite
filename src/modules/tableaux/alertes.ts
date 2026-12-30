import "server-only";

import { cache } from "react";

import type { Droit } from "@/lib/droits/catalogue";
import { cheminMasque } from "@/lib/navigation";
import { alertes, ORDRE_GRAVITE, type Alerte } from "@/lib/tableau-de-bord";
import { apercuActif } from "@/lib/modules/garde";
import { listerActifs, resumeParc } from "@/modules/actifs/requetes";
import { etatFacturation } from "@/modules/facturation/requetes";
import { etatFiscalite } from "@/modules/fiscalite/requetes";
import { etatMarches } from "@/modules/marches/creation";
import { etatMissions } from "@/modules/missions/requetes";
import { etatPaie } from "@/modules/paie/requetes";
import { etatLicences } from "@/modules/parc-informatique/requetes";
import { etatDossiers } from "@/modules/personnes/dossier";
import { etatPresences } from "@/modules/presences/requetes";
import { etatDepenses } from "@/modules/projets/requetes";
import { joursRestants } from "@/modules/stock/requetes";
import { etatTresorerie, planDeTresorerie } from "@/modules/tresorerie/requetes";

import { achats as lireAchats, aCommander as lireACommander, contexte, demandesEnAttente, echeancesMateriel, retardsEquipe, stock } from "./donnees";

/**
 * « Ce qui demande une décision » : les alertes de tous les modules, réduites
 * à celles dont le compte peut ouvrir l'écran.
 */

/**
 * Délai de réaction : au-delà, une commande passée aujourd'hui arrive trop
 * tard. Trois jours couvrent le délai courant d'un fournisseur d'Abidjan.
 */
const DELAI_REACTION_JOURS = 3;

/**
 * Droit de consultation qu'exige chaque destination d'alerte.
 *
 * Le tableau de bord traverse tous les modules : sans ce filtre, un caissier
 * y lirait les soldes bancaires et les échéances du parc qu'aucun de ses
 * écrans ne lui montre. L'alerte suit le droit de l'écran vers lequel elle
 * mène — la plus longue racine l'emporte (/commercial/factures avant
 * /commercial).
 */
const DROIT_PAR_RACINE: [string, Droit][] = [
  ["/commercial/factures", "commercial.piece.consulter"],
  ["/commercial", "tiers.fiche.consulter"],
  ["/stock", "stock.article.consulter"],
  ["/comptabilite", "comptabilite.ecriture.consulter"],
  ["/actifs", "actifs.consulter"],
  ["/parc-auto", "parc_auto.consulter"],
  ["/marches", "marches.consulter"],
  ["/parc-informatique", "parc_informatique.consulter"],
  ["/missions", "missions.consulter"],
  ["/projets", "projet.consulter"],
  ["/rh", "personnes.consulter"],
  ["/documents", "documents.consulter"],
  ["/taches", "taches.consulter"],
  ["/tresorerie", "tresorerie.consulter"],
  ["/achats", "achats.consulter"],
];

function droitRequis(href: string): Droit | null {
  const entree = DROIT_PAR_RACINE.find(([racine]) => href === racine || href.startsWith(`${racine}/`));
  return entree ? entree[1] : null;
}

/** Sans le droit de décider pour tous, un supérieur ne compte que les demandes des siens. */
async function demandesDeLEquipe() {
  const liste = await demandesEnAttente();
  const conges = liste.filter((x) => x.href === "/presences/conges").length;
  return { demandesEnAttente: conges, permissionsEnAttente: liste.length - conges };
}

export const alertesDuCompte = cache(async (): Promise<Alerte[]> => {
  const { session, org, jour, droits, a } = await contexte();
  const tresorerie = a("tresorerie.consulter");
  const [facturation, resume, aCommander, parc, echeances, missions, depenses, retards, caisses, plan, achats, paie, fiscalite, dossiers, licences, marches, presencesEtat] = await Promise.all([
    etatFacturation(org),
    stock(),
    lireACommander(),
    listerActifs(org),
    echeancesMateriel(),
    etatMissions(org),
    etatDepenses(org),
    retardsEquipe(),
    tresorerie ? etatTresorerie(org) : null,
    tresorerie ? planDeTresorerie(org, jour) : null,
    a("achats.consulter") ? lireAchats() : undefined,
    a("personnes.paie.payer") || a("personnes.paie.valider") ? etatPaie(org, jour) : undefined,
    a("comptabilite.fiscalite.declarer") ? etatFiscalite(org, jour) : undefined,
    a("personnes.dossier.consulter") ? etatDossiers(org, jour) : null,
    a("parc_informatique.consulter") ? etatLicences(org) : null,
    a("marches.consulter") ? etatMarches(org) : null,
    a("conges.valider") ? etatPresences(org, jour) : demandesDeLEquipe(),
  ]);

  const toutesLesAlertes = alertes(
    facturation,
    { ruptures: resume.ruptures, aCommanderVite: aCommander.filter((x) => joursRestants(x) <= DELAI_REACTION_JOURS).length, valeur: resume.valeur },
    { echeancesDepassees: echeances.filter((e) => e.gravite === "depassee").length, indisponibles: resumeParc(parc).indisponibles },
    missions,
    depenses,
    { miennesEnRetard: retards.miennes, equipeEnRetard: retards.autres },
    caisses ? { ...caisses, premierDecouvert: plan && plan.comptes > 0 ? plan.premierDecouvert : null } : undefined,
    achats,
    paie,
    fiscalite,
  );

  // Pièces du personnel : un permis expiré met un chauffeur hors la loi, une
  // CMU échue le prive de soins. Seule la pièce en vigueur compte.
  if (dossiers && dossiers.expirees + dossiers.bientot > 0) {
    toutesLesAlertes.push({
      id: "pieces-personnel",
      gravite: dossiers.expirees > 0 ? "critique" : "attention",
      source: "base",
      module: "Personnel",
      titre: dossiers.expirees > 0 ? "Pièces du personnel expirées" : "Pièces du personnel bientôt expirées",
      detail: [
        dossiers.expirees > 0 && `${dossiers.expirees} expirée${dossiers.expirees > 1 ? "s" : ""}`,
        dossiers.bientot > 0 && `${dossiers.bientot} dans les 30 jours`,
      ]
        .filter(Boolean)
        .join(" · ") + ` — ${dossiers.salaries} collaborateur${dossiers.salaries > 1 ? "s" : ""}`,
      href: "/rh",
      nombre: dossiers.expirees + dossiers.bientot,
    });
  }

  // Congés à décider : un collaborateur qui attend sa réponse ne peut rien réserver.
  if (presencesEtat && presencesEtat.demandesEnAttente > 0) {
    const n = presencesEtat.demandesEnAttente;
    toutesLesAlertes.push({
      id: "conges-a-decider",
      gravite: "attention",
      source: "base",
      module: "Présences",
      titre: n > 1 ? `${n} demandes de congé à décider` : "Une demande de congé à décider",
      detail: "Un collaborateur attend votre réponse pour s'organiser",
      href: "/presences/conges",
      nombre: n,
    });
  }
  if (presencesEtat && presencesEtat.permissionsEnAttente > 0) {
    const n = presencesEtat.permissionsEnAttente;
    toutesLesAlertes.push({
      id: "permissions-a-decider",
      gravite: "attention",
      source: "base",
      module: "Présences",
      titre: n > 1 ? `${n} demandes de permission à décider` : "Une demande de permission à décider",
      detail: "Permissions de quelques heures et absences d'une ou plusieurs journées",
      href: "/presences/permissions",
      nombre: n,
    });
  }

  // Licences : un poste installé au-delà des droits se facture à l'audit de
  // l'éditeur ; une licence expirée coupe le logiciel un lundi matin.
  if (licences && licences.depassees + licences.expirees + licences.bientot > 0) {
    const graves = licences.depassees + licences.expirees;
    toutesLesAlertes.push({
      id: "licences-logicielles",
      gravite: graves > 0 ? "critique" : "attention",
      source: "base",
      module: "Parc informatique",
      titre: graves > 0 ? "Licences logicielles en défaut" : "Licences logicielles à renouveler",
      detail: [
        licences.depassees > 0 && `${licences.depassees} au-delà de ses postes`,
        licences.expirees > 0 && `${licences.expirees} expirée${licences.expirees > 1 ? "s" : ""}`,
        licences.bientot > 0 && `${licences.bientot} dans les 30 jours`,
      ]
        .filter(Boolean)
        .join(" · "),
      href: "/parc-informatique/licences",
      nombre: licences.depassees + licences.expirees + licences.bientot,
    });
  }
  // Marchés : un dossier incomplet à la date limite est un dossier rejeté ;
  // une convention qui entre dans son préavis se renégocie maintenant ou se subit.
  if (marches && marches.soumissionsEnDanger > 0) {
    toutesLesAlertes.push({
      id: "soumissions-en-danger",
      gravite: "critique",
      source: "base",
      module: "Marchés",
      titre: "Appel d'offres : date limite proche, dossier incomplet",
      detail: `${marches.soumissionsEnDanger} soumission${marches.soumissionsEnDanger > 1 ? "s" : ""} à compléter`,
      href: "/marches",
      nombre: marches.soumissionsEnDanger,
    });
  }
  if (marches && marches.conventionsARenouveler + marches.conventionsExpireesRecemment > 0) {
    toutesLesAlertes.push({
      id: "conventions-echeance",
      gravite: marches.conventionsExpireesRecemment > 0 ? "critique" : "attention",
      source: "base",
      module: "Marchés",
      titre: marches.conventionsExpireesRecemment > 0 ? "Conventions expirées" : "Conventions à renouveler",
      detail: [
        marches.conventionsARenouveler > 0 && `${marches.conventionsARenouveler} dans leur préavis`,
        marches.conventionsExpireesRecemment > 0 && `${marches.conventionsExpireesRecemment} expirée${marches.conventionsExpireesRecemment > 1 ? "s" : ""} ce mois-ci`,
      ]
        .filter(Boolean)
        .join(" · "),
      href: "/marches/conventions",
      nombre: marches.conventionsARenouveler + marches.conventionsExpireesRecemment,
    });
  }
  toutesLesAlertes.sort((x, y) => ORDRE_GRAVITE[x.gravite] - ORDRE_GRAVITE[y.gravite]);

  // Une alerte encore calculée sur un jeu d'essai ne sort pas d'ici : elle
  // enverrait relancer une facture qui n'existe pas. Une alerte ne s'affiche
  // qu'à qui peut ouvrir l'écran vers lequel elle mène.
  return toutesLesAlertes.filter((x) => {
    const droit = droitRequis(x.href);
    return (apercuActif() || x.source === "base") && (droit === null || droits.has(droit)) && !cheminMasque(x.href, session.entreesMasquees);
  });
});
