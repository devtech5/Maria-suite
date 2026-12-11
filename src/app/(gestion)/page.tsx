import type { Metadata } from "next";

import Link from "next/link";

import { Anneau, Barres, Courbes } from "@/components/ui/graphiques";
import { Pastille } from "@/components/ui/primitives";
import { libelleMois, variation } from "@/lib/series-mensuelles";
import { dernieresOperations, echeancesClients, seriesTableauDeBord } from "@/lib/series-tableau-de-bord";
import { CATEGORIES_VALIDATION, categoriesVisibles, ordonner, recapituler } from "@/modules/validations/regles";
import { etatValidations } from "@/modules/validations/requetes";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmt, fmtCompact, fmtDateIso, fmtEntier } from "@/lib/format";
import { apercuActif, moduleOuvert } from "@/lib/modules/garde";
import { droitsActifs } from "@/lib/droits/garde";
import { definitionDroit, type Droit } from "@/lib/droits/catalogue";
import { cheminMasque } from "@/lib/navigation";
import {
  listerActifs,
  listerEcheances,
  resumeParc,
} from "@/modules/actifs/requetes";
import { etatMissions } from "@/modules/missions/requetes";
import { etatDepenses } from "@/modules/projets/requetes";
import { LIBELLE_PRIORITE, joursAvantEcheance } from "@/modules/taches/calcul";
import { tachesEnRetard } from "@/modules/taches/requetes";
import { NATURES_BON, type NatureBon } from "@/modules/tresorerie/calcul";
import { etatTresorerie, planDeTresorerie } from "@/modules/tresorerie/requetes";
import { etatAchats } from "@/modules/achats/requetes";
import { etatPaie } from "@/modules/paie/requetes";
import { etatMarches } from "@/modules/marches/creation";
import { etatLicences } from "@/modules/parc-informatique/requetes";
import { etatDossiers } from "@/modules/personnes/dossier";
import { etatPresences } from "@/modules/presences/requetes";
import { etatFiscalite } from "@/modules/fiscalite/requetes";
import { etatFacturation } from "@/modules/facturation/requetes";
import { soldesParCompte } from "@/modules/comptabilite/requetes";
import { soldesParAuxiliaire } from "@/modules/tiers/requetes";
import {
  alertesReapprovisionnement,
  joursRestants,
  resumeStock,
} from "@/modules/stock/requetes";
import {
  alertes,
  ORDRE_GRAVITE,
  tresorerie,
  type Gravite,
} from "@/lib/tableau-de-bord";

export const metadata: Metadata = { title: "Tableau de bord" };

const TITRES_VALIDATION = new Map(CATEGORIES_VALIDATION.map((c) => [c.cle, c.titre]));

const LIBELLE: Record<Gravite, string> = {
  critique: "Critique",
  attention: "À traiter",
  information: "Pour information",
};

/**
 * Tableau de bord.
 *
 * Des cartes blanches très arrondies sur un fond gris bleuté, en grille :
 * où est l'argent et ce qu'on peut faire tout de suite, ce que le mois a
 * produit, ce qui attend une décision, puis les tendances et les alertes.
 * Chaque carte suit le droit de l'écran d'où viennent ses chiffres.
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

export default async function PageTableauDeBord() {
  const session = await exigerEntreprise();

  const droits = await droitsActifs();
  // Les tâches de l'équipe ne se lisent qu'avec le droit d'attribuer ; sans
  // celui de consulter, aucune tâche du tout.
  const voitSesTaches = moduleOuvert("taches") && droits.has("taches.consulter");
  const voitLEquipe = voitSesTaches && droits.has("taches.attribuer");
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const voitLaTresorerieInterne = moduleOuvert("tresorerie") && droits.has("tresorerie.consulter");

  const [
    facturation,
    resume,
    aCommander,
    soldesComptes,
    auxiliaires,
    parc,
    echeances,
    missions,
    depenses,
    retards,
    caisses,
    plan,
    achats,
    paie,
    fiscalite,
    dossiers,
    licences,
    marches,
    presencesEtat,
  ] = await Promise.all([
    etatFacturation(session.organizationId),
    resumeStock(session.organizationId),
    alertesReapprovisionnement(session.organizationId),
    soldesParCompte(session.organizationId),
    soldesParAuxiliaire(session.organizationId),
    listerActifs(session.organizationId),
    listerEcheances(session.organizationId),
    etatMissions(session.organizationId),
    etatDepenses(session.organizationId),
    voitSesTaches
      ? tachesEnRetard(session.organizationId, session.userId, voitLEquipe, aujourdhui)
      : Promise.resolve({ liste: [], miennes: 0, autres: 0 }),
    voitLaTresorerieInterne ? etatTresorerie(session.organizationId) : Promise.resolve(null),
    voitLaTresorerieInterne ? planDeTresorerie(session.organizationId, aujourdhui) : Promise.resolve(null),
    moduleOuvert("achats") && droits.has("achats.consulter") ? etatAchats(session.organizationId) : Promise.resolve(undefined),
    droits.has("personnes.paie.payer") || droits.has("personnes.paie.valider") ? etatPaie(session.organizationId, aujourdhui) : Promise.resolve(undefined),
    droits.has("comptabilite.fiscalite.declarer") ? etatFiscalite(session.organizationId, aujourdhui) : Promise.resolve(undefined),
    moduleOuvert("personnes") && droits.has("personnes.dossier.consulter") ? etatDossiers(session.organizationId, aujourdhui) : Promise.resolve(null),
    moduleOuvert("parc_informatique") && droits.has("parc_informatique.consulter") ? etatLicences(session.organizationId) : Promise.resolve(null),
    moduleOuvert("marches") && droits.has("marches.consulter") ? etatMarches(session.organizationId) : Promise.resolve(null),
    moduleOuvert("presences") && droits.has("conges.valider") ? etatPresences(session.organizationId, aujourdhui) : Promise.resolve(null),
  ]);

  const toutesLesAlertes = alertes(facturation, {
    ruptures: resume.ruptures,
    aCommanderVite: aCommander.filter(
      (alerte) => joursRestants(alerte) <= DELAI_REACTION_JOURS,
    ).length,
    valeur: resume.valeur,
  }, {
    echeancesDepassees: echeances.filter((e) => e.gravite === "depassee").length,
    indisponibles: resumeParc(parc).indisponibles,
  }, missions, depenses, {
    miennesEnRetard: retards.miennes,
    equipeEnRetard: retards.autres,
  }, caisses
    ? { ...caisses, premierDecouvert: plan && plan.comptes > 0 ? plan.premierDecouvert : null }
    : undefined, achats, paie, fiscalite);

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
      detail: `${presencesEtat.presentsAujourdhui} présent${presencesEtat.presentsAujourdhui > 1 ? "s" : ""} aujourd'hui sur ${presencesEtat.salaries} collaborateur${presencesEtat.salaries > 1 ? "s" : ""}`,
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
  toutesLesAlertes.sort((a, b) => ORDRE_GRAVITE[a.gravite] - ORDRE_GRAVITE[b.gravite]);

  // Une alerte encore calculée sur un jeu d'essai ne sort pas d'ici. Elle
  // enverrait l'exploitant relancer une facture qui n'existe pas. Et une
  // alerte ne s'affiche qu'à qui peut ouvrir l'écran vers lequel elle mène.
  const voitLaTresorerie = droits.has("comptabilite.ecriture.consulter");
  const liste = (
    apercuActif()
      ? toutesLesAlertes
      : toutesLesAlertes.filter((alerte) => alerte.source === "base")
  ).filter((alerte) => {
    const droit = droitRequis(alerte.href);
    // Une alerte qui mène à un écran masqué au compte ne s'affiche pas non plus.
    return (droit === null || droits.has(droit)) && !cheminMasque(alerte.href, session.entreesMasquees);
  });

  // Les créances sont la somme des encours non lettrés, tous clients
  // confondus : ce que l'entreprise a facturé et n'a pas encore reçu.
  const creances = [...auxiliaires.values()].reduce(
    (somme, solde) => somme + solde.encoursClient,
    0,
  );

  const activite = { creances, valeurStock: resume.valeur };
  const soldes = tresorerie(soldesComptes);

  // Graphiques : chaque série suit le droit de l'écran d'où elle vient.
  const voitLesVentes = moduleOuvert(definitionDroit("commercial.piece.consulter").moduleKey) && droits.has("commercial.piece.consulter");
  const voitLaCaisse = voitLaTresorerieInterne;
  const categoriesAValider = categoriesVisibles(droits, (d) => moduleOuvert(definitionDroit(d).moduleKey));
  const [series, etatsValidation] = await Promise.all([
    seriesTableauDeBord(session.organizationId, aujourdhui, { ventes: voitLesVentes, caisse: voitLaCaisse }),
    categoriesAValider.length > 0 ? etatValidations(session.organizationId, categoriesAValider, 0) : Promise.resolve(null),
  ]);
  const validations = etatsValidation ? recapituler(etatsValidation) : null;
  const [operations, aEncaisser] = await Promise.all([
    voitLesVentes || voitLaCaisse ? dernieresOperations(session.organizationId, { ventes: voitLesVentes, caisse: voitLaCaisse }) : Promise.resolve([]),
    voitLesVentes ? echeancesClients(session.organizationId) : Promise.resolve([]),
  ]);
  const dateDuJour = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Abidjan" }).format(new Date());
  // Raccourcis de la carte du solde : seulement ce que la session peut ouvrir.
  const actionsRapides = [
    { href: "/commercial/factures", libelle: "Facture", icone: "M7 3h7l5 5v13H7zM14 3v5h5M12 11v6M9 14h6", droit: "commercial.piece.gerer" as Droit },
    { href: "/tresorerie/caisse", libelle: "Bon de caisse", icone: "M3 7h18v10H3zM12 12h.01M7 12h.01", droit: "tresorerie.bon.demander" as Droit },
    { href: "/validations", libelle: "Valider", icone: "M9 3h6v3H9zM6 5h12v16H6zM9 13l2 2 4-4", droit: null },
    { href: "/rapports", libelle: "Rapports", icone: "M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-6", droit: "rapports.consulter" as Droit },
  ]
    .filter((a) => (a.droit === null ? categoriesAValider.length > 0 : droits.has(a.droit) && moduleOuvert(definitionDroit(a.droit).moduleKey)))
    .filter((a) => !cheminMasque(a.href, session.entreesMasquees));
  const etiquettes = series.mois.map(libelleMois);
  const variationFacture = variation(series.factureHt);

  const critiques = liste.filter((a) => a.gravite === "critique");
  const total = soldes.reduce((somme, s) => somme + s.montant, 0);

  return (
    // Fond gris bleuté sur toute la zone, cartes blanches très arrondies posées dessus.
    <div className="-m-4 min-h-full bg-[var(--surface-creuse)] p-4 lg:-mx-8 lg:-my-6 lg:px-8 lg:py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bonjour {session.nom}</h1>
          <p className="mt-0.5 text-sm text-[var(--encre-douce)]">
            {dateDuJour} ·{" "}
            {critiques.length > 0
              ? `${critiques.length} point${critiques.length > 1 ? "s" : ""} critique${critiques.length > 1 ? "s" : ""} à traiter`
              : "Rien de critique aujourd'hui"}
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {/* ------------------------------------------- solde disponible */}
        {voitLaTresorerie ? (
          <section className={CARTE}>
            <div className="flex items-start justify-between gap-3">
              <p className="flex items-center gap-2 text-sm text-[var(--encre-douce)]">
                <IconeLigne d="M3 7h18v12H3zM3 7l2-3h14l2 3M16 13h2" />
                Solde disponible
              </p>
              <Link href="/tresorerie" aria-label="Ouvrir la trésorerie" className="flex size-9 items-center justify-center rounded-xl bg-nuit text-white hover:bg-nuit-profond">
                <IconeLigne d="M7 17 17 7M9 7h8v8" />
              </Link>
            </div>
            <p className="chiffres mt-3 text-4xl font-bold tracking-tight">
              {fmt(total)} <span className="text-xl font-semibold text-[var(--encre-douce)]">FCFA</span>
            </p>
            <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--encre-faible)]">
              {soldes.map((s) => (
                <span key={s.libelle} title={s.detail}>
                  {s.libelle} <span className="chiffres font-semibold text-[var(--encre-douce)]">{fmtCompact(s.montant)}</span>
                </span>
              ))}
            </p>
            {actionsRapides.length > 0 && (
              <>
                <p className="mt-5 text-sm font-semibold">Actions rapides</p>
                <ul className="mt-3 grid grid-cols-4 gap-2">
                  {actionsRapides.map((a) => (
                    <li key={a.href}>
                      <Link href={a.href} className="group flex flex-col items-center gap-1.5 rounded-xl py-1 text-center text-[11px] text-[var(--encre-douce)] hover:text-[var(--encre)]">
                        <span className="flex size-10 items-center justify-center rounded-xl text-[var(--encre)] transition group-hover:bg-[var(--surface-creuse)]">
                          <IconeLigne d={a.icone} className="size-5" />
                        </span>
                        {a.libelle}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        ) : (
          <section className={CARTE}>
            <p className="text-sm text-[var(--encre-douce)]">Votre journée</p>
            <p className="chiffres mt-3 text-4xl font-bold">{fmtEntier(retards.miennes)}</p>
            <p className="mt-1 text-sm text-[var(--encre-faible)]">tâche{retards.miennes > 1 ? "s" : ""} en retard pour vous</p>
            <Link href="/taches" className="mt-5 inline-block text-sm font-semibold text-marque-600 hover:underline">
              Mes tâches →
            </Link>
          </section>
        )}

        {/* --------------------------------- facturé / encaissé + barres */}
        {voitLesVentes && (
          <div className="flex flex-col gap-4">
            <section className={`${CARTE} grid grid-cols-2 divide-x divide-[var(--filet)] !p-0`}>
              {[
                { libelle: "Facturé ce mois", valeurs: series.factureHt, icone: "M7 3h7l5 5v13H7zM14 3v5h5" },
                { libelle: "Encaissé ce mois", valeurs: series.encaisse, icone: "M3 7h18v10H3zM12 12h.01M7 12h.01M17 12h.01" },
              ].map((b) => {
                const v = variation(b.valeurs);
                return (
                  <div key={b.libelle} className="p-5">
                    <p className="flex items-center gap-2 text-sm text-[var(--encre-douce)]">
                      <IconeLigne d={b.icone} />
                      {b.libelle}
                    </p>
                    <p className="chiffres mt-2 text-2xl font-bold">{fmtCompact(b.valeurs[b.valeurs.length - 1] ?? 0)}</p>
                    <p className={`mt-1 text-xs font-semibold ${v === null ? "text-[var(--encre-faible)]" : v >= 0 ? "text-valide-600" : "text-danger-600"}`}>
                      {v === null ? "FCFA" : `${v >= 0 ? "+" : "−"}${Math.abs(v)} % sur le mois dernier`}
                    </p>
                  </div>
                );
              })}
            </section>
            <section className={`${CARTE} flex items-center gap-4`}>
              <div className="w-28 shrink-0">
                <p className="flex items-center gap-2 text-sm text-[var(--encre-douce)]">
                  <IconeLigne d="m3 17 6-6 4 4 8-8" />
                  Encaissé
                </p>
                <p className="chiffres mt-2 text-2xl font-bold">{fmtCompact(series.encaisse.reduce((s, v) => s + v, 0))}</p>
                <p className="text-xs text-[var(--encre-faible)]">sur six mois</p>
              </div>
              <div className="min-w-0 flex-1">
                <Barres titre="Encaissé par mois" etiquettes={etiquettes} valeurs={series.encaisse} />
              </div>
            </section>
          </div>
        )}

        {/* ------------------------------------------------ validations */}
        {validations && etatsValidation && (
          <section className={`${CARTE} flex flex-col`}>
            <p className="flex items-center gap-2 text-sm font-semibold">
              <IconeLigne d="M9 3h6v3H9zM6 5h12v16H6zM9 13l2 2 4-4" />
              Validations
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { libelle: "En attente", valeur: validations.enAttente, couleur: "bg-alerte-50 text-alerte-600" },
                { libelle: "Validées", valeur: validations.valideesDuMois, couleur: "bg-valide-50 text-valide-600" },
                { libelle: "Rejetées", valeur: validations.rejeteesDuMois, couleur: "bg-danger-50 text-danger-600" },
              ].map((c) => (
                <div key={c.libelle} className={`rounded-2xl px-3 py-2.5 ${c.couleur}`}>
                  <p className="chiffres text-xl font-bold">{fmtEntier(c.valeur)}</p>
                  <p className="text-[11px] font-medium">{c.libelle}</p>
                </div>
              ))}
            </div>
            <ul className="mt-4 flex-1 space-y-2">
              {ordonner(etatsValidation)
                .filter((e) => e.enAttente > 0)
                .slice(0, 3)
                .map((e) => (
                  <li key={e.cle} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--surface-creuse)] px-4 py-2.5 text-sm">
                    <span className="min-w-0 truncate">{TITRES_VALIDATION.get(e.cle)}</span>
                    <span className="chiffres font-bold">{fmtEntier(e.enAttente)}</span>
                  </li>
                ))}
              {validations.enAttente === 0 && <li className="rounded-2xl bg-[var(--surface-creuse)] px-4 py-3 text-sm text-[var(--encre-douce)]">Rien n&apos;attend votre décision.</li>}
            </ul>
            <Link href="/validations" className="mt-4 flex h-12 items-center justify-center gap-2 rounded-full bg-nuit text-sm font-semibold text-white hover:bg-nuit-profond">
              Ouvrir les validations
              <IconeLigne d="M5 12h14M13 6l6 6-6 6" />
            </Link>
          </section>
        )}

        {/* ------------------------------------------ dernières opérations */}
        {(voitLesVentes || voitLaCaisse) && (
          <section className={CARTE}>
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <IconeLigne d="M4 6h16M4 12h16M4 18h10" />
                Dernières opérations
              </p>
              <Link href={voitLaCaisse ? "/tresorerie/mouvements" : "/commercial/factures"} className="text-xs font-semibold text-marque-600 hover:underline">
                Tout voir
              </Link>
            </div>
            {operations.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--encre-faible)]">Aucune opération pour l&apos;instant.</p>
            ) : (
              <ul className="space-y-1">
                {operations.map((o) => (
                  <li key={`${o.sens}-${o.id}`} className="flex items-center gap-3 py-2">
                    <Avatar texte={o.libelle} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{o.libelle}</span>
                      <span className="block truncate text-[11px] text-[var(--encre-faible)]">
                        {fmtDateIso(o.date)} · {o.detail}
                      </span>
                    </span>
                    <span className={`chiffres shrink-0 text-sm font-semibold ${o.sens === "entree" ? "text-valide-600" : ""}`}>
                      {o.sens === "entree" ? "+" : "−"}
                      {fmt(o.montant)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* --------------------------------------------- échéances clients */}
        {voitLesVentes && (
          <section className={CARTE}>
            <div className="mb-3 flex items-center justify-between">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <IconeLigne d="M4 5h16v16H4zM4 10h16M9 3v4M15 3v4" />
                Encaissements à venir
              </p>
              <Link href="/commercial/factures" className="text-xs font-semibold text-marque-600 hover:underline">
                Tout voir
              </Link>
            </div>
            {aEncaisser.length === 0 ? (
              <p className="py-6 text-center text-sm text-[var(--encre-faible)]">Aucune facture en attente de règlement.</p>
            ) : (
              <ul className="space-y-1">
                {aEncaisser.map((e) => {
                  const jours = Math.round((Date.parse(e.echeance) - Date.parse(aujourdhui)) / 86_400_000);
                  return (
                    <li key={e.id} className="flex items-center gap-3 py-2">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-creuse)] text-[var(--encre-douce)]">
                        <IconeLigne d="M7 3h7l5 5v13H7zM14 3v5h5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{e.client}</span>
                        <span className="block truncate text-[11px] text-[var(--encre-faible)]">{e.numero}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="chiffres block text-sm font-semibold">{fmt(e.reste)}</span>
                        <span className={`block text-[11px] ${jours < 0 ? "font-semibold text-danger-600" : "text-[var(--encre-faible)]"}`}>
                          {jours < 0 ? `En retard de ${-jours} j` : jours === 0 ? "Aujourd'hui" : jours === 1 ? "Demain" : `Dans ${jours} j`}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* ----------------------------------------------- sorties par nature */}
        {voitLaCaisse && (
          <section className={CARTE}>
            <p className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <IconeLigne d="M12 3a9 9 0 1 0 9 9h-9z M14 3.3A9 9 0 0 1 20.7 10H14z" />
              Sorties de caisse par nature
            </p>
            <Anneau
              titre="Bons de caisse décaissés par nature sur six mois"
              parts={series.depensesParNature.map((d) => ({ libelle: NATURES_BON[d.nature as NatureBon]?.libelle ?? d.nature, valeur: d.total }))}
            />
          </section>
        )}

        {/* ------------------------------------------- facturé / encaissé */}
        {voitLesVentes && (
          <section className={`${CARTE} lg:col-span-2`}>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <IconeLigne d="m3 17 6-6 4 4 8-8M15 7h6v6" />
                Facturé et encaissé, six derniers mois
              </p>
              {variationFacture !== null && (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${variationFacture >= 0 ? "bg-valide-50 text-valide-600" : "bg-danger-50 text-danger-600"}`}>
                  Facturé {variationFacture >= 0 ? "+" : "−"}
                  {Math.abs(variationFacture)} %
                </span>
              )}
            </div>
            <Courbes
              titre="Facturé hors taxes et encaissé par mois"
              etiquettes={etiquettes}
              series={[
                { nom: "Facturé HT", valeurs: series.factureHt },
                { nom: "Encaissé", valeurs: series.encaisse },
              ]}
            />
          </section>
        )}

        {/* ---------------------------------------------- activité */}
        {voitLaTresorerie && (
          <section className={CARTE}>
            <p className="mb-4 flex items-center gap-2 text-sm font-semibold">
              <IconeLigne d="M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-6" />
              Activité
            </p>
            <dl className="space-y-3">
              <div className="rounded-2xl bg-[var(--surface-creuse)] px-4 py-3">
                <dt className="text-xs text-[var(--encre-faible)]">Créances clients · facturé, pas encore encaissé</dt>
                <dd className="chiffres mt-1 text-xl font-bold">{fmt(activite.creances)} <span className="text-sm font-medium text-[var(--encre-faible)]">FCFA</span></dd>
              </div>
              <div className="rounded-2xl bg-[var(--surface-creuse)] px-4 py-3">
                <dt className="text-xs text-[var(--encre-faible)]">Valeur du stock · au coût moyen pondéré</dt>
                <dd className="chiffres mt-1 text-xl font-bold">{fmt(activite.valeurStock)} <span className="text-sm font-medium text-[var(--encre-faible)]">FCFA</span></dd>
              </div>
            </dl>
          </section>
        )}

        {/* -------------------------------- ce qui demande une décision */}
        <section className={`${CARTE} lg:col-span-2 xl:col-span-3`}>
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <IconeLigne d="M12 3 2 20h20zM12 10v4M12 17h.01" />
            Ce qui demande une décision
          </p>
          {liste.length === 0 ? (
            <p className="py-4 text-center text-sm text-[var(--encre-douce)]">Rien à signaler. Tout est à jour.</p>
          ) : (
            <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {liste.map((alerte) => (
                <li key={alerte.id}>
                  <Link href={alerte.href} className="flex h-full items-start gap-3 rounded-2xl bg-[var(--surface-creuse)] px-4 py-3 hover:brightness-[0.98]">
                    <span
                      className={`chiffres flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-sm font-bold ${
                        alerte.gravite === "critique" ? "bg-danger-50 text-danger-600" : alerte.gravite === "attention" ? "bg-alerte-50 text-alerte-600" : "bg-[var(--surface)] text-[var(--encre-douce)]"
                      }`}
                    >
                      {alerte.nombre !== undefined ? fmtEntier(alerte.nombre) : "!"}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--encre-faible)]">
                        {LIBELLE[alerte.gravite]} · {alerte.module}
                      </span>
                      <span className="block text-sm font-semibold">{alerte.titre}</span>
                      <span className="block text-xs text-[var(--encre-douce)]">{alerte.detail}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ------------------------------------------ tâches en retard */}
        {retards.liste.length > 0 && (
          <section className={`${CARTE} lg:col-span-2 xl:col-span-3`}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <IconeLigne d="M12 7v5l3 3M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />
                Tâches en retard
              </p>
              <Link href={voitLEquipe ? "/taches?vue=toutes" : "/taches"} className="text-xs font-semibold text-marque-600 hover:underline">
                Toutes les tâches
              </Link>
            </div>
            <ul className="divide-y divide-[var(--filet)]">
              {retards.liste.slice(0, 6).map((t) => {
                const jours = -(joursAvantEcheance(t.echeance, "a_faire", aujourdhui) ?? 0);
                return (
                  <li key={t.id}>
                    <Link href={t.mienne ? "/taches" : "/taches?vue=toutes"} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{t.titre}</span>
                        <span className="chiffres block text-xs text-[var(--encre-faible)]">
                          {t.numero} · {t.mienne ? "pour vous" : `pour ${t.assignee}`}
                        </span>
                      </span>
                      {t.priorite !== "normale" && (
                        <Pastille ton={t.priorite === "urgente" ? "danger" : t.priorite === "haute" ? "alerte" : "neutre"}>{LIBELLE_PRIORITE[t.priorite]}</Pastille>
                      )}
                      <Pastille ton="danger">
                        {jours} jour{jours > 1 ? "s" : ""} de retard
                      </Pastille>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** Les cartes du tableau de bord : blanches, très arrondies, ombre douce. */
const CARTE = "rounded-3xl bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgb(15_34_54/0.04),0_8px_24px_rgb(15_34_54/0.06)]";

/** Icône au trait, 24 × 24, dans la couleur du texte. */
function IconeLigne({ d, className = "size-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** Pastille ronde aux initiales du tiers. */
function Avatar({ texte }: { texte: string }) {
  const initiales =
    texte
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((m) => m[0]?.toUpperCase())
      .join("") || "?";
  return <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-creuse)] text-xs font-bold text-[var(--encre-douce)]">{initiales}</span>;
}
