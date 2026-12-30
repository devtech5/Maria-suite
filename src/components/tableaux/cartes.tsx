import "server-only";

import type { ReactNode } from "react";

import { libelleEcheance, LIBELLE_ECHEANCE } from "@/components/actifs/liste-echeances";
import { STATUT_ACTIF } from "@/components/actifs/statut";
import { CourbeChiffreAffaires, Evolutions, ProjetsEnCours, Tendance } from "@/components/bilan/blocs";
import { Anneau, Barres, Courbes } from "@/components/ui/graphiques";
import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmt, fmtCompact, fmtDateIso, fmtEntier } from "@/lib/format";
import { formaterQuantite } from "@/lib/quantite";
import { libelleMois } from "@/lib/series-mensuelles";
import { dernieresOperations } from "@/lib/series-tableau-de-bord";
import { avancement as versObjectif, delaiOffreVise, LIBELLE_OBJECTIF, tauxTransformationVise } from "@/modules/activite-commerciale/regles";
import { LIBELLE_AVANCEMENT, avancement } from "@/modules/besoins/regles";
import { TYPES_NOTE } from "@/modules/calculs/notes";
import { LIBELLE_ETAT_CHANTIER } from "@/modules/comptabilite/chantiers-regles";
import { listerCampagnes } from "@/modules/communication/campagnes";
import { ecartJours, delaiEnMots, etatEcheance, lundiDe, SEMAINE_COMPTABLE, TACHE_MENSUELLE, TACHE_QUOTIDIENNE } from "@/modules/comptabilite/programme-regles";
import { programmeDu } from "@/modules/comptabilite/programme";
import { enRetard as pliEnRetard, LIBELLE_STATUT as STATUT_PLI } from "@/modules/courrier/regles";
import { ETAPES_OUVERTES, LIBELLE_ETAPE, type Etape } from "@/modules/crm/regles";
import { suivisAFaire } from "@/modules/crm/requetes";
import { aSignerPar } from "@/modules/documents/signatures/donnees";
import { cheminMasque } from "@/lib/navigation";
import { fichesASigner } from "@/modules/documents/visas/attente";
import { LIBELLE_ETAT_STOCK, LIBELLE_STATUT as STATUT_BON_MAGASIN, NATURES } from "@/modules/magasin/regles";
import { ETATS_CONVENTION, STATUTS_SOUMISSION } from "@/modules/marches/calcul";
import { listerConventions, listerSoumissions } from "@/modules/marches/creation";
import { LIBELLE_STATUT as STATUT_MISSION } from "@/modules/missions/suivi";
import { CATEGORIES_EQUIPEMENT } from "@/modules/parc-informatique/calcul";
import { ajouterJours, heureLocale, jourLocal, jourSemaine } from "@/modules/presences/calcul";
import { absencesAVenir } from "@/modules/presences/requetes";
import { anniversairesPour } from "@/modules/personnes/anniversaires-annonces";
import { GENRES, type GenreEvenement } from "@/modules/planning/agenda-regles";
import { GROUPES, type GroupeDisponibilite } from "@/modules/planning/commun-regles";
import { dureeLisible, indicateursRh } from "@/modules/personnes/tableau-rh";
import { LIBELLE_STATUT_PROJET } from "@/modules/projets/calcul";
import { LIBELLE_STATUT_VISITE } from "@/modules/projets/visites-regles";
import { depotsValorises, joursRestants, quantiteSuggeree } from "@/modules/stock/requetes";
import { bilanPlans } from "@/modules/tableaux/architecture";
import { part, type CleCarte } from "@/modules/tableaux/composition";
import * as d from "@/modules/tableaux/donnees";
import { etudeJours, integration, journeeCommerciale } from "@/modules/tableaux/objectifs";
import { LIBELLE_STATUT as STATUT_TRANSMISSION } from "@/modules/transmissions/regles";
import { NATURES_BON, type NatureBon } from "@/modules/tresorerie/calcul";
import { CATEGORIES_VALIDATION, ordonner, recapituler } from "@/modules/validations/regles";

import { Chiffres, Contenu, Jauge, Lignes, Vide, type Ton } from "./socle";
import { deLaDirection, symboleDevise } from "@/lib/reglages";

/**
 * Les cartes des tableaux de bord, une par clé de `CARTES`. Chacune lit ses
 * chiffres, puis rend un titre, un lien vers son écran et un graphique ou
 * une liste courte. Elle n'est appelée que si le compte peut lire cet écran.
 */

const s = (n: number) => (n > 1 ? "s" : "");
const VERT = "#00b894";
const ORANGE = "#f47230";
const ROUGE = "#d0453f";
const GRIS = "var(--color-ardoise-200)";
const BLEU = "#257de0";

const JOURS_COURTS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
/** « lun. 28 » */
const jourCourt = (iso: string) => `${JOURS_COURTS[jourSemaine(iso) - 1]} ${Number(iso.slice(8, 10))}`;
const quand = (iso: string, jour: string): string => {
  const j = ecartJours(jour, iso);
  return j < 0 ? `En retard de ${-j} j` : j === 0 ? "Aujourd'hui" : j === 1 ? "Demain" : `Dans ${j} j`;
};
const tonDate = (iso: string, jour: string): TonPastille => (iso < jour ? "danger" : ecartJours(jour, iso) <= 7 ? "alerte" : "neutre");
const quantite = (milliemes: number) => fmtEntier(Math.round(milliemes / 1000));

async function presenceSemaine() {
  const { parJour } = await d.presence();
  return parJour.filter((j) => j.presents + j.absents > 0).slice(-7);
}

export const CARTES_RENDUES: Record<CleCarte, () => Promise<ReactNode>> = {
  // ------------------------------------------------------------- bilan
  bilan_chiffre_affaires: async () => {
    const b = await d.bilan();
    return (
      <Contenu titre="Chiffre d'affaires, mois par mois" sousTitre={`Exercice ${b.periode.exercice}, hors taxes`} href="/bilan" lien="Bilan">
        <CourbeChiffreAffaires bilan={b} />
      </Contenu>
    );
  },
  bilan_tendance: async () => (
    <Contenu titre="Tendance générale" href="/bilan" lien="Bilan">
      <Tendance bilan={await d.bilan()} empile />
    </Contenu>
  ),
  bilan_ameliore: async () => (
    <Contenu titre="Ce qui s'améliore" href="/bilan" lien="Bilan">
      <Evolutions chiffres={(await d.bilan()).chiffres} sens="mieux" />
    </Contenu>
  ),
  bilan_recule: async () => (
    <Contenu titre="Ce qui recule" href="/bilan" lien="Bilan">
      <Evolutions chiffres={(await d.bilan()).chiffres} sens="moins_bien" />
    </Contenu>
  ),
  bilan_projets: async () => (
    <Contenu titre="Projets en cours" href="/bilan" lien="Bilan">
      <ProjetsEnCours projets={(await d.bilan()).enCours} max={5} />
    </Contenu>
  ),
  // ------------------------------------------------------------ finance
  flux: async () => {
    const f = await d.fluxMensuels();
    const entrees = f.entrees.at(-1) ?? 0;
    const sorties = f.sorties.at(-1) ?? 0;
    return (
      <Contenu titre="Entrées et sorties d'argent" sousTitre="Six derniers mois, d'après les écritures" href="/tresorerie" lien="Trésorerie">
        <Chiffres
          liste={[
            { libelle: "Entré ce mois", valeur: `${fmtCompact(entrees)} ${symboleDevise()}` },
            { libelle: "Sorti ce mois", valeur: `${fmtCompact(sorties)} ${symboleDevise()}` },
            { libelle: "Solde du mois", valeur: `${fmtCompact(entrees - sorties)} ${symboleDevise()}`, ton: entrees >= sorties ? "valide" : "danger" },
          ]}
        />
        <Courbes titre="Entrées et sorties d'argent par mois" etiquettes={f.mois.map(libelleMois)} series={[{ nom: "Entrées", valeurs: f.entrees }, { nom: "Sorties", valeurs: f.sorties }]} />
      </Contenu>
    );
  },
  echeances_fiscales: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.fiscales()];
    const TON = { retard: "danger", proche: "alerte", a_venir: "neutre" } as const;
    return (
      <Contenu titre="Déclarations et échéances fiscales" href="/comptabilite/fiscalite" lien="Fiscalité">
        <Lignes
          vide="Aucune échéance à venir."
          lignes={liste.slice(0, 5).map((e) => ({
            id: e.cle,
            titre: e.libelle,
            detail: `${e.organisme ? `${e.organisme} · ` : ""}${fmtDateIso(e.echeance)}${e.estime ? " · estimé" : ""}`,
            valeur: e.montant === null ? undefined : fmt(e.montant),
            pastille: { ton: TON[etatEcheance(e.echeance, jour)], texte: delaiEnMots(e.echeance, jour) },
            href: e.lien,
          }))}
        />
      </Contenu>
    );
  },
  paie: async () => {
    const liste = await d.periodes();
    const p = liste[0];
    if (!p) return <Contenu titre="Salaires et paie" href="/paie" lien="Paie"><Vide>Aucune paie préparée.</Vide></Contenu>;
    const recents = liste.slice(0, 6).reverse();
    return (
      <Contenu titre="Salaires et paie" sousTitre={`Paie de ${libelleMois(p.mois)} ${p.mois.slice(0, 4)}, ${p.statut === "preparation" ? "en préparation" : "validée"}`} href="/paie" lien="Paie">
        <Chiffres liste={[{ libelle: "Net à payer", valeur: `${fmtCompact(p.totalNet)} ${symboleDevise()}` }, { libelle: "Coût total", valeur: `${fmtCompact(p.totalBrut + p.totalPatronal)} ${symboleDevise()}` }]} />
        <ul className="mb-3">
          <Jauge libelle="Salaires payés" valeur={`${p.payes} / ${p.bulletins}`} taux={part(p.payes, p.bulletins) ?? 0} ton={p.payes === p.bulletins && p.bulletins > 0 ? "valide" : "alerte"} />
        </ul>
        <div className="mb-3 flex flex-wrap gap-2">
          <Pastille ton={p.cnpsVerseeLe ? "valide" : "alerte"}>{p.cnpsVerseeLe ? "CNPS versée" : "CNPS à verser"}</Pastille>
          <Pastille ton={p.impotVerseLe ? "valide" : "alerte"}>{p.impotVerseLe ? "Impôt versé" : "Impôt à verser"}</Pastille>
        </div>
        <Barres titre="Coût des salaires par mois" etiquettes={recents.map((r) => libelleMois(r.mois))} valeurs={recents.map((r) => r.totalBrut + r.totalPatronal)} hauteur={120} />
      </Contenu>
    );
  },
  pieces_justificatives: async () => {
    const [j, sans] = [await d.justificatifs(), await d.bonsSansPreuve()];
    return (
      <Contenu titre="Pièces justificatives" sousTitre="Bons de caisse décaissés cette année" href="/tresorerie/caisse" lien="Bons de caisse">
        <Anneau titre="Bons décaissés avec et sans pièce" unite="bons" couleurs={j.avec > 0 ? [VERT, ORANGE] : [ORANGE]} parts={[{ libelle: "Avec pièce", valeur: j.avec }, { libelle: "Pièce attendue", valeur: j.sans }]} />
        {sans.length > 0 && (
          <div className="mt-3">
            <Lignes vide="" lignes={sans.map((b) => ({ id: b.id, titre: b.beneficiaire, detail: `${b.numero} · ${fmtDateIso(b.jour)}`, valeur: fmt(b.montant), href: `/tresorerie/caisse/bons/${b.id}` }))} />
          </div>
        )}
      </Contenu>
    );
  },
  budgets: async () => {
    const b = await d.budgets();
    return (
      <Contenu titre={`Budgets ${b.exercice} par département`} href="/budgets" lien="Budgets">
        {b.lignes.length === 0 ? (
          <Vide>{b.enCours > 0 ? `${b.enCours} budget${s(b.enCours)} en cours de validation.` : "Aucun budget validé cette année."}</Vide>
        ) : (
          <ul className="space-y-4">
            {b.lignes.slice(0, 6).map((l) => (
              <Jauge key={l.id} libelle={l.departement} valeur={`${l.taux} %`} detail={`${fmtCompact(l.depense)} sur ${fmtCompact(l.prevu)} ${symboleDevise()}`} taux={l.taux} ton={l.taux > 100 ? "danger" : l.taux >= 80 ? "alerte" : "neutre"} />
            ))}
          </ul>
        )}
      </Contenu>
    );
  },
  anciennete: async () => {
    const a = await d.anciennete();
    const TRANCHES = ["À échoir", "1 à 30 jours de retard", "31 à 90 jours", "Plus de 90 jours"];
    const bloc = (titre: string, valeurs: number[]) => {
      const total = valeurs.reduce((x, y) => x + y, 0);
      return (
        <div>
          <p className="mb-2 flex justify-between gap-3 text-sm font-medium">
            {titre} <span className="chiffres font-bold">{fmtCompact(total)} {symboleDevise()}</span>
          </p>
          <ul className="space-y-1.5 text-xs">
            {TRANCHES.map((t, i) => (
              <li key={t} className="flex justify-between gap-3">
                <span className="text-[var(--encre-douce)]">{t}</span>
                <span className={`chiffres font-semibold ${i > 1 && valeurs[i] > 0 ? "text-danger-600" : ""}`}>
                  {fmtCompact(valeurs[i])} <span className="font-normal text-[var(--encre-faible)]">{part(valeurs[i], total) ?? 0} %</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      );
    };
    return (
      <Contenu titre="Ce qu'on nous doit, ce qu'on doit" href="/comptabilite" lien="Comptabilité">
        <div className="space-y-5">
          {bloc("Clients", a.clients)}
          {bloc("Fournisseurs", a.fournisseurs)}
        </div>
      </Contenu>
    );
  },
  depenses_nature: async () => {
    const { depensesParNature } = await d.series();
    return (
      <Contenu titre="Dépenses de caisse par nature" sousTitre="Six derniers mois" href="/tresorerie" lien="Trésorerie">
        <Anneau titre="Bons de caisse décaissés par nature sur six mois" parts={depensesParNature.map((x) => ({ libelle: NATURES_BON[x.nature as NatureBon]?.libelle ?? x.nature, valeur: x.total }))} />
      </Contenu>
    );
  },
  programme: async () => {
    const { org, jour } = await d.contexte();
    const faites = await programmeDu(org, jour);
    const taches = [TACHE_QUOTIDIENNE, ...SEMAINE_COMPTABLE, TACHE_MENSUELLE];
    const n = taches.filter((t) => faites.has(t.cle)).length;
    const rang = ecartJours(lundiDe(jour), jour) + 1;
    return (
      <Contenu titre="Programme de la semaine" href="/comptabilite" lien="Comptabilité">
        <ul className="mb-3">
          <Jauge libelle="Fait" valeur={`${n} / ${taches.length}`} taux={part(n, taches.length) ?? 0} ton={n === taches.length ? "valide" : "neutre"} />
        </ul>
        <Lignes
          vide=""
          lignes={taches.map((t) => {
            const fait = faites.has(t.cle);
            const passe = "rang" in t && (t as { rang: number }).rang < rang;
            return { id: t.cle, titre: t.libelle, pastille: fait ? { ton: "valide", texte: "Fait" } : passe ? { ton: "alerte", texte: "À faire" } : { ton: "neutre", texte: "Prévu" }, href: t.liens[0]?.href };
          })}
        />
      </Contenu>
    );
  },
  operations: async () => {
    const { org, a } = await d.contexte();
    const liste = await dernieresOperations(org, { ventes: a("commercial.piece.consulter"), caisse: true }, 6);
    return (
      <Contenu titre="Dernières opérations" href="/tresorerie/mouvements">
        {liste.length === 0 ? (
          <Vide>Aucune opération pour l&apos;instant.</Vide>
        ) : (
          <ul className="divide-y divide-[var(--filet)]">
            {liste.map((o) => (
              <li key={`${o.sens}-${o.id}`} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{o.libelle}</span>
                  <span className="block truncate text-[11px] text-[var(--encre-faible)]">{fmtDateIso(o.date)} · {o.detail}</span>
                </span>
                <span className={`chiffres shrink-0 text-sm font-semibold ${o.sens === "entree" ? "text-valide-600" : ""}`}>
                  {o.sens === "entree" ? "+" : "−"}{fmt(o.montant)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Contenu>
    );
  },

  // ----------------------------------------------------------- commerce
  facture_encaisse: async () => {
    const x = await d.series();
    const f = x.factureHt.reduce((a, b) => a + b, 0);
    const e = x.encaisse.reduce((a, b) => a + b, 0);
    return (
      <Contenu titre="Facturé et encaissé" sousTitre="Six derniers mois" href="/commercial/factures" lien="Factures">
        <Chiffres liste={[{ libelle: "Facturé hors taxes", valeur: `${fmtCompact(f)} ${symboleDevise()}` }, { libelle: "Encaissé", valeur: `${fmtCompact(e)} ${symboleDevise()}` }]} />
        <Courbes titre="Facturé hors taxes et encaissé par mois" etiquettes={x.mois.map(libelleMois)} series={[{ nom: "Facturé HT", valeurs: x.factureHt }, { nom: "Encaissé", valeurs: x.encaisse }]} />
      </Contenu>
    );
  },
  semaine_commerciale: async () => {
    const [{ jour }, x] = [await d.contexte(), await d.semaineCommerciale()];
    const journee = journeeCommerciale(jour);
    const etape = !x.equipe && x.debutIntegration ? integration(x.debutIntegration, jour) : null;
    return (
      <Contenu titre={x.equipe ? "La semaine de l'équipe commerciale" : "Ma semaine commerciale"} sousTitre={`Depuis le ${fmtDateIso(x.debut)}, objectifs ${x.fixes ? "fixés par la Gérance" : "de la feuille de route"}`} href="/commercial/activite" lien="Activité">
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {x.activite.map((a) => {
            const taux = versObjectif(a.fait, a.objectif);
            return (
              <ul key={a.cle}>
                <Jauge
                  libelle={LIBELLE_OBJECTIF[a.cle]}
                  valeur={a.objectif > 0 ? `${fmtEntier(a.fait)} / ${fmtEntier(a.objectif)}` : fmtEntier(a.fait)}
                  detail={taux === null ? "Aucun objectif cette semaine" : `${taux} % de l'objectif`}
                  taux={taux ?? 0}
                  ton={taux !== null && taux >= 100 ? "valide" : "neutre"}
                />
              </ul>
            );
          })}
        </div>
        {journee && (
          <p className="mt-5 rounded-2xl bg-[var(--surface-creuse)] px-4 py-3 text-sm">
            <span className="font-semibold">Aujourd&apos;hui : {journee.titre.toLowerCase().replace("crm", "CRM")}.</span> <span className="text-[var(--encre-douce)]">{journee.actions}</span>
          </p>
        )}
        {etape && (
          <p className="mt-2 rounded-2xl bg-[var(--surface-creuse)] px-4 py-3 text-sm">
            <span className="font-semibold">Jour {etape.rang} sur 90, {etape.titre.toLowerCase()}.</span> <span className="text-[var(--encre-douce)]">{etape.objectif}</span>
          </p>
        )}
      </Contenu>
    );
  },
  performance_commerciale: async () => {
    const x = await d.semaineCommerciale();
    const tauxCa = part(x.ca, x.objectif);
    const lignes: { libelle: string; valeur: string; detail: string; taux: number; ton: Ton }[] = [
      { libelle: "Devis transformés", valeur: x.transformation === null ? "Aucun devis" : `${x.transformation} %`, detail: `Objectif ${tauxTransformationVise()} %, sur 90 jours`, taux: x.transformation ?? 0, ton: x.transformation === null ? "neutre" : x.transformation >= tauxTransformationVise() ? "valide" : "alerte" },
      { libelle: "Devis relancés sous 5 jours ouvrés", valeur: x.relances === null ? "À jour" : `${x.relances} %`, detail: x.relances === null ? "Aucun devis en attente de relance" : `Objectif 100 %, sur ${x.aRelancer} devis sans réponse`, taux: x.relances ?? 100, ton: x.relances === null || x.relances === 100 ? "valide" : "alerte" },
      { libelle: "Délai de remise d'offre", valeur: x.delaiHeures === null ? "Non mesuré" : `${fmtEntier(x.delaiHeures)} h`, detail: `Objectif ${delaiOffreVise()} h au plus, sur 90 jours`, taux: x.delaiHeures === null ? 0 : x.delaiHeures <= delaiOffreVise() ? 100 : (part(delaiOffreVise(), x.delaiHeures) ?? 0), ton: x.delaiHeures === null ? "neutre" : x.delaiHeures <= delaiOffreVise() ? "valide" : "danger" },
      { libelle: "Chiffre d'affaires du mois", valeur: `${fmtCompact(x.ca)} ${symboleDevise()}`, detail: tauxCa === null ? "Aucun objectif fixé" : `${tauxCa} % de l'objectif`, taux: tauxCa ?? 0, ton: tauxCa !== null && tauxCa >= 80 ? "valide" : "neutre" },
      { libelle: "Marge brute", valeur: x.tauxMarge === null ? "Aucune vente" : `${x.tauxMarge} %`, detail: "Sur les ventes du mois", taux: x.tauxMarge ?? 0, ton: "neutre" },
    ];
    return (
      <Contenu titre="Performance commerciale" href="/commercial/affaires" lien="Affaires">
        <ul className="space-y-3.5">
          {lignes.map((l) => (
            <Jauge key={l.libelle} {...l} />
          ))}
        </ul>
      </Contenu>
    );
  },
  affaires: async () => {
    const { bilan, ouvertes, pondere } = await d.affaires();
    const max = Math.max(1, ...ETAPES_OUVERTES.map((e) => bilan.parEtape[e].montant));
    return (
      <Contenu titre="Affaires par étape" href="/commercial/affaires" lien="Affaires">
        <Chiffres liste={[{ libelle: "En cours", valeur: `${fmtCompact(bilan.ouvert.montant)} ${symboleDevise()}` }, { libelle: "Pondéré", valeur: `${fmtCompact(pondere)} ${symboleDevise()}` }, { libelle: "Gagné cette année", valeur: `${fmtCompact(bilan.gagneAnnee.montant)} ${symboleDevise()}`, ton: "valide" }]} />
        <ul className="space-y-3.5">
          {ETAPES_OUVERTES.map((e) => (
            <Jauge key={e} libelle={`${LIBELLE_ETAPE[e]} · ${bilan.parEtape[e].nombre}`} valeur={fmtCompact(bilan.parEtape[e].montant)} taux={(bilan.parEtape[e].montant * 100) / max} />
          ))}
        </ul>
        {ouvertes.length > 0 && (
          <div className="mt-3 border-t border-[var(--filet)] pt-1">
            <Lignes vide="" lignes={ouvertes.slice(0, 3).map((x) => ({ id: x.id, titre: x.titre, detail: `${x.client ?? x.prospect ?? ""} · ${LIBELLE_ETAPE[x.etape as Etape]}`, valeur: fmtCompact(x.montant), href: "/commercial/affaires" }))} />
          </div>
        )}
      </Contenu>
    );
  },
  relances: async () => {
    const { org, jour, userId, a } = await d.contexte();
    const [{ superviser }, suivis, { ouvertes }] = await Promise.all([d.monEquipe(), suivisAFaire(org, ajouterJours(jour, 7)), d.affaires()]);
    const devis = a("commercial.piece.consulter") ? (await d.pieces()).filter((p) => p.nature === "devis" && p.aRelancer) : [];
    const lignes = [
      ...suivis.filter((x) => superviser || x.responsableUserId === userId).map((x) => ({ id: x.id, titre: x.client, detail: x.objet, jour: x.dateEchange, href: "/commercial" })),
      ...ouvertes.filter((x) => x.dateCloturePrevue && x.dateCloturePrevue < jour).map((x) => ({ id: x.id, titre: x.client ?? x.prospect ?? x.titre, detail: `Signature prévue · ${x.titre}`, jour: x.dateCloturePrevue!, href: "/commercial/affaires" })),
    ].sort((x, y) => x.jour.localeCompare(y.jour));
    return (
      <Contenu titre="À relancer" sousTitre={devis.length > 0 ? `${devis.length} devis sans réponse` : undefined} href="/commercial/affaires" lien="Affaires">
        <Lignes
          vide="Aucun suivi en attente cette semaine."
          lignes={[
            ...lignes.slice(0, 5).map((l) => ({ id: l.id, titre: l.titre, detail: l.detail, pastille: { ton: tonDate(l.jour, jour), texte: quand(l.jour, jour) }, href: l.href })),
            ...devis.slice(0, 3).map((p) => ({ id: p.id, titre: p.clientNom, detail: `Devis ${p.numero ?? ""} du ${fmtDateIso(p.datePiece)}`, valeur: fmtCompact(p.totalTtc), href: "/commercial/factures" })),
          ].slice(0, 6)}
        />
      </Contenu>
    );
  },
  devis: async () => {
    const liste = (await d.pieces()).filter((p) => p.nature === "devis" && p.statut !== "brouillon" && p.statut !== "annulee");
    const n = (f: (p: (typeof liste)[number]) => boolean) => liste.filter(f).length;
    const parts = [
      { libelle: "En attente", valeur: n((p) => p.statut === "emise" && !p.aRelancer), couleur: BLEU },
      { libelle: "À relancer", valeur: n((p) => p.statut === "emise" && p.aRelancer), couleur: ORANGE },
      { libelle: "Acceptés", valeur: n((p) => p.statut === "acceptee" || p.statut === "convertie"), couleur: VERT },
      { libelle: "Refusés", valeur: n((p) => p.statut === "refusee"), couleur: ROUGE },
    ].filter((p) => p.valeur > 0);
    return (
      <Contenu titre="Devis par statut" href="/commercial/factures" lien="Devis">
        <Anneau titre="Devis par statut" unite="devis" couleurs={parts.map((p) => p.couleur)} parts={parts} />
      </Contenu>
    );
  },
  projets_clients: async () => {
    const [{ a }, liste] = [await d.contexte(), await d.projetsClients()];
    return (
      <Contenu titre="Projets de mes clients" sousTitre="Avancement relevé sur les chantiers" href={a("projet.consulter") ? "/projets" : undefined} lien="Projets">
        {liste.length === 0 ? (
          <Vide>Aucun projet en cours chez vos clients.</Vide>
        ) : (
          <ul className="space-y-4">
            {liste.map((p) => (
              <Jauge key={p.id} libelle={p.nom} valeur={p.avancement === null ? LIBELLE_STATUT_PROJET[p.statut as keyof typeof LIBELLE_STATUT_PROJET] : `${p.avancement} %`} detail={`${p.client}${p.fin ? ` · fin prévue le ${fmtDateIso(p.fin)}` : ""}`} taux={p.avancement ?? 0} />
            ))}
          </ul>
        )}
      </Contenu>
    );
  },
  prospection: async () => {
    const x = await d.prospection();
    if (!x) return <Contenu titre="Prospection" href="/commercial/prospection"><Vide>Aucun plan de prospection à votre nom.</Vide></Contenu>;
    const b = x.bilan;
    const actions = b.actionsPrevues + b.actionsRealisees;
    return (
      <Contenu titre="Prospection" sousTitre={`${x.plans} plan${s(x.plans)} ouvert${s(x.plans)}`} href="/commercial/prospection">
        <Chiffres liste={[{ libelle: "Prospects", valeur: fmtEntier(b.prospects) }, { libelle: "Devenus clients", valeur: fmtEntier(b.convertis), ton: "valide" }, { libelle: "Potentiel ouvert", valeur: fmtCompact(b.potentielOuvert) }]} />
        <ul className="space-y-4">
          <Jauge libelle="Taux de conversion" valeur={`${b.tauxConversion} %`} taux={b.tauxConversion} />
          <Jauge libelle="Actions réalisées" valeur={`${b.actionsRealisees} / ${actions}`} taux={part(b.actionsRealisees, actions) ?? 0} detail={b.actionsEnRetard > 0 ? `${b.actionsEnRetard} en retard` : undefined} ton={b.actionsEnRetard > 0 ? "alerte" : "valide"} />
        </ul>
      </Contenu>
    );
  },
  meilleurs_clients: async () => {
    const { jour } = await d.contexte();
    const parClient = new Map<string, { nom: string; total: number }>();
    let total = 0;
    for (const p of await d.pieces()) {
      if (p.nature !== "facture" || p.statut !== "emise" || p.datePiece.slice(0, 4) !== jour.slice(0, 4)) continue;
      const c = parClient.get(p.clientId) ?? { nom: p.clientNom, total: 0 };
      c.total += p.totalHt;
      total += p.totalHt;
      parClient.set(p.clientId, c);
    }
    const liste = [...parClient.entries()].sort((x, y) => y[1].total - x[1].total).slice(0, 5);
    return (
      <Contenu titre="Meilleurs clients" sousTitre="Facturé hors taxes cette année" href="/commercial" lien="Clients">
        {liste.length === 0 ? (
          <Vide>Aucune facture émise cette année.</Vide>
        ) : (
          <ul className="space-y-4">
            {liste.map(([id, c]) => (
              <Jauge key={id} libelle={c.nom} valeur={`${fmtCompact(c.total)} · ${part(c.total, total) ?? 0} %`} taux={part(c.total, total) ?? 0} />
            ))}
          </ul>
        )}
      </Contenu>
    );
  },
  encaissements: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.aEncaisser()];
    return (
      <Contenu titre="Encaissements à venir" href="/commercial/factures" lien="Factures">
        <Lignes vide="Aucune facture en attente de règlement." lignes={liste.map((e) => ({ id: e.id, titre: e.client, detail: e.numero, valeur: fmt(e.reste), pastille: { ton: tonDate(e.echeance, jour), texte: quand(e.echeance, jour) }, href: "/commercial/factures" }))} />
      </Contenu>
    );
  },

  // ------------------------------------------------- présences et accueil
  equipe_jour: async () => {
    const { aujourdhui: j } = await d.presence();
    const parts = [
      { libelle: "À l'heure", valeur: j.presents - j.retards, couleur: VERT },
      { libelle: "En retard", valeur: j.retards, couleur: ORANGE },
      { libelle: "Absents", valeur: j.absents, couleur: ROUGE },
      { libelle: "Congé ou permission", valeur: j.conges + j.permissions, couleur: BLEU },
      { libelle: "Pas encore arrivés", valeur: j.attendus, couleur: GRIS },
    ].filter((p) => p.valeur > 0);
    return (
      <Contenu titre="L'équipe aujourd'hui" href="/presences" lien="Présences">
        <Anneau titre="Présence de l'équipe aujourd'hui" unite="personnes" couleurs={parts.map((p) => p.couleur)} parts={parts} />
      </Contenu>
    );
  },
  presence_jours: async () => {
    const jours = await presenceSemaine();
    const presents = jours.reduce((t, j) => t + j.presents, 0);
    const attendus = presents + jours.reduce((t, j) => t + j.absents, 0);
    return (
      <Contenu titre="Présents par jour" sousTitre="Sept derniers jours travaillés" href="/presences/registre" lien="Registre">
        {jours.length === 0 ? (
          <Vide>Aucun pointage sur la période.</Vide>
        ) : (
          <>
            <Chiffres liste={[{ libelle: "Taux de présence", valeur: `${part(presents, attendus) ?? 0} %` }, { libelle: "Retards", valeur: fmtEntier(jours.reduce((t, j) => t + j.retards, 0)) }]} />
            <Barres titre="Présents par jour" etiquettes={jours.map((j) => jourCourt(j.jour))} valeurs={jours.map((j) => j.presents)} unite="personnes" />
          </>
        )}
      </Contenu>
    );
  },
  retards_mois: async () => {
    const { retardsMois } = await d.presence();
    return (
      <Contenu titre="Retards du mois" href="/presences/registre" lien="Registre">
        <Lignes vide="Aucun retard ce mois-ci." lignes={retardsMois.slice(0, 5).map((r) => ({ id: r.id, titre: r.nom, detail: `${r.minutes} minutes au total`, valeur: `${r.nombre} retard${s(r.nombre)}` }))} />
      </Contenu>
    );
  },
  demandes: async () => {
    const liste = await d.demandesEnAttente();
    return (
      <Contenu titre="Demandes à décider" sousTitre={liste.length > 0 ? `${liste.length} en attente` : undefined} href="/presences/conges" lien="Congés">
        <Lignes vide="Aucune demande en attente." lignes={liste.slice(0, 5).map((x) => ({ id: x.id, titre: x.nom, detail: `${x.libelle} · ${x.debut === x.fin ? fmtDateIso(x.debut) : `du ${fmtDateIso(x.debut)} au ${fmtDateIso(x.fin)}`}`, pastille: { ton: "alerte", texte: "À décider" }, href: x.href }))} />
      </Contenu>
    );
  },
  absences: async () => {
    const { org, jour } = await d.contexte();
    const liste = await absencesAVenir(org, jour);
    return (
      <Contenu titre="Congés en cours et à venir" href="/presences/conges" lien="Congés">
        <Lignes vide="Personne n'est en congé." lignes={liste.slice(0, 5).map((c) => ({ id: c.id, titre: c.nom, detail: `Du ${fmtDateIso(c.debut)} au ${fmtDateIso(c.fin)}`, pastille: c.debut <= jour ? { ton: "marque", texte: "En cours" } : { ton: "neutre", texte: quand(c.debut, jour) } }))} />
      </Contenu>
    );
  },
  visites: async () => {
    const v = await d.visites();
    const lignes = [
      ...v.presentes.map((x) => ({ id: x.id, titre: x.nom, detail: `${x.societe ? `${x.societe} · ` : ""}pour ${x.visiteNom ?? x.visiteLibelle ?? "l'accueil"}`, valeur: x.arriveeLe ? heureLocale(x.arriveeLe, v.fuseau) : undefined, pastille: { ton: "valide" as const, texte: "Sur place" }, href: `/visiteurs/${x.id}` })),
      ...v.duJour.map((x) => ({ id: x.id, titre: x.nom, detail: `pour ${x.visiteNom ?? x.visiteLibelle ?? "l'accueil"}`, valeur: x.attenduLe ? heureLocale(x.attenduLe, v.fuseau) : undefined, pastille: { ton: "neutre" as const, texte: "Attendu" }, href: `/visiteurs/${x.id}` })),
    ];
    return (
      <Contenu titre="Visiteurs du jour" href="/visiteurs" lien="Visiteurs">
        <Lignes vide="Aucun visiteur sur place ni attendu." lignes={lignes.slice(0, 6)} />
      </Contenu>
    );
  },
  visiteurs_jours: async () => {
    const v = await d.visites();
    return (
      <Contenu titre="Visiteurs par jour" sousTitre="Sept derniers jours" href="/visiteurs/registre" lien="Registre">
        <Chiffres liste={[{ libelle: "Sur la semaine", valeur: fmtEntier(v.parJour.reduce((t, j) => t + j.nombre, 0)) }, { libelle: "Attendus", valeur: fmtEntier(v.attendues.length) }]} />
        <Barres titre="Visiteurs par jour" etiquettes={v.parJour.map((j) => jourCourt(j.jour))} valeurs={v.parJour.map((j) => j.nombre)} unite="visiteurs" />
      </Contenu>
    );
  },
  courrier: async () => {
    const [{ jour }, plis] = [await d.contexte(), await d.courrier()];
    const tries = [...plis].sort((x, y) => Number(pliEnRetard(y, jour)) - Number(pliEnRetard(x, jour)) || (x.delaiReponse ?? "9999").localeCompare(y.delaiReponse ?? "9999"));
    return (
      <Contenu titre="Courrier à traiter" sousTitre={`${plis.filter((p) => p.sens === "arrivee").length} arrivés, ${plis.filter((p) => p.sens === "depart").length} à expédier`} href="/courrier" lien="Courrier">
        <Lignes
          vide="Tout le courrier est traité."
          lignes={tries.slice(0, 5).map((p) => ({ id: p.id, titre: p.objet, detail: `${p.numero} · ${p.correspondant}`, pastille: pliEnRetard(p, jour) ? { ton: "danger", texte: "En retard" } : { ton: p.statut === "enregistre" ? "alerte" : "neutre", texte: STATUT_PLI[p.statut] }, href: `/courrier/${p.id}` }))}
        />
      </Contenu>
    );
  },

  // ----------------------------------------------------------- personnel
  effectif_service: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.salaries()];
    const r = indicateursRh(liste, jour);
    return (
      <Contenu titre="Effectif par service" href="/rh/tableau-de-bord" lien="Tableau RH">
        <Chiffres liste={[{ libelle: "Femmes", valeur: `${part(r.femmes, r.effectif) ?? 0} %` }, { libelle: "Hommes", valeur: `${part(r.hommes, r.effectif) ?? 0} %` }, { libelle: "Arrivées cette année", valeur: fmtEntier(r.embauchesAnnee) }]} />
        <Anneau titre="Effectif par service" unite="personnes" parts={r.parService} />
      </Contenu>
    );
  },
  contrats: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.salaries()];
    const r = indicateursRh(liste, jour);
    return (
      <Contenu titre="Contrats de travail" href="/rh/contrats" lien="Contrats">
        <Anneau titre="Collaborateurs par type de contrat" unite="contrats" parts={[{ libelle: "CDI", valeur: r.parContrat.cdi }, { libelle: "CDD", valeur: r.parContrat.cdd }, { libelle: "Essai", valeur: r.parContrat.essai }, { libelle: "Stage", valeur: r.parContrat.stage }]} />
        {r.sansCnps > 0 && <p className="mt-3 text-xs font-medium text-alerte-600">{r.sansCnps} collaborateur{s(r.sansCnps)} sans numéro CNPS</p>}
      </Contenu>
    );
  },
  echeances_rh: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.salaries()];
    const lignes = liste
      .flatMap((e) => [
        ...(e.fin && ecartJours(jour, e.fin) <= 60 ? [{ id: `${e.id}-fin`, nom: e.nom, quoi: "Fin de contrat", jour: e.fin, href: `/rh/salaries/${e.id}` }] : []),
        ...(e.finPeriodeEssai && e.finPeriodeEssai >= jour && ecartJours(jour, e.finPeriodeEssai) <= 30 ? [{ id: `${e.id}-essai`, nom: e.nom, quoi: "Fin d'essai", jour: e.finPeriodeEssai, href: `/rh/salaries/${e.id}` }] : []),
      ])
      .sort((x, y) => x.jour.localeCompare(y.jour));
    return (
      <Contenu titre="Échéances du personnel" href="/rh" lien="Personnel">
        <Lignes vide="Aucun contrat ni essai à échéance." lignes={lignes.slice(0, 5).map((l) => ({ id: l.id, titre: l.nom, detail: `${l.quoi} · ${fmtDateIso(l.jour)}`, pastille: { ton: tonDate(l.jour, jour), texte: quand(l.jour, jour) }, href: l.href }))} />
      </Contenu>
    );
  },
  rapports: async () => {
    const r = await d.rapportsDuJour();
    return (
      <Contenu titre="Rapports journaliers remis" sousTitre="Sept derniers jours" href="/taches/rapports" lien="Rapports">
        <Barres titre="Rapports journaliers remis par jour" etiquettes={r.parJour.map((j) => jourCourt(j.jour))} valeurs={r.parJour.map((j) => j.nombre)} unite="rapports" />
        {r.manquants.length > 0 && (
          <p className="mt-3 text-xs text-[var(--encre-douce)]">
            <span className="font-semibold">Attendus aujourd&apos;hui :</span> {r.manquants.slice(0, 4).map((m) => m.nom).join(", ")}
            {r.manquants.length > 4 ? ` et ${r.manquants.length - 4} autre${s(r.manquants.length - 4)}` : ""}
          </p>
        )}
      </Contenu>
    );
  },

  // ------------------------------------------------------------- terrain
  projets: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.projets()];
    const actifs = liste.filter((p) => p.statut === "en_cours").sort((x, y) => (y.suivi.taux ?? -1) - (x.suivi.taux ?? -1));
    return (
      <Contenu titre="Budget des projets en cours" sousTitre="Part du budget déjà engagée" href="/projets" lien="Projets">
        {actifs.length === 0 ? (
          <Vide>Aucun projet en cours.</Vide>
        ) : (
          <ul className="space-y-4">
            {actifs.slice(0, 5).map((p) => {
              const taux = p.suivi.taux;
              return (
                <Jauge
                  key={p.id}
                  libelle={p.nom}
                  valeur={taux === null ? "Sans budget" : `${taux} %`}
                  detail={`${fmtCompact(p.suivi.engage)}${p.budget ? ` sur ${fmtCompact(p.budget)}` : ""} ${symboleDevise()}${p.fin ? ` · ${p.fin < jour ? "fin dépassée" : "fin"} le ${fmtDateIso(p.fin)}` : ""}`}
                  taux={taux ?? 0}
                  ton={taux === null ? "neutre" : taux > 100 ? "danger" : taux >= 80 ? "alerte" : "neutre"}
                  href={`/projets/${p.id}`}
                />
              );
            })}
          </ul>
        )}
      </Contenu>
    );
  },
  suivi_chantiers: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.suiviChantiers()];
    return (
      <Contenu titre="Suivi des travaux" sousTitre="Avancement et dernière fiche de chaque chantier" href="/projets/suivi" lien="Fiches">
        {liste.length === 0 ? (
          <Vide>Aucun chantier en cours.</Vide>
        ) : (
          <ul className="space-y-4">
            {liste.slice(0, 5).map((c) => (
              <Jauge
                key={c.id}
                libelle={c.nom}
                valeur={c.avancement === null ? "Non relevé" : `${c.avancement} %`}
                detail={c.dernier === null ? "Aucune fiche remplie" : c.aJour ? `Fiche du jour remplie · ${c.effectif} personne${s(c.effectif)}` : `Dernière fiche il y a ${ecartJours(c.dernier, jour)} j`}
                taux={c.avancement ?? 0}
                ton={c.aJour ? "valide" : "alerte"}
                href={`/projets/${c.id}`}
              />
            ))}
          </ul>
        )}
      </Contenu>
    );
  },
  etudes: async () => {
    const liste = await d.etudes();
    return (
      <Contenu titre="Études et préparation" sousTitre={`Plans, métré et DQE : ${etudeJours()} jours au plus`} href="/projets" lien="Projets">
        {liste.length === 0 ? (
          <Vide>Aucun projet en préparation.</Vide>
        ) : (
          <ul className="space-y-4">
            {liste.slice(0, 5).map((e) => (
              <Jauge
                key={e.id}
                libelle={e.nom}
                valeur={`${e.jours} j / ${etudeJours()}`}
                detail={`${e.dqe ? "DQE saisi" : "DQE à faire"} · ${e.planifie ? "dates fixées" : "dates à planifier"}`}
                taux={part(e.jours, etudeJours()) ?? 0}
                ton={e.jours > etudeJours() ? "danger" : e.dqe && e.planifie ? "valide" : "neutre"}
                href={`/projets/${e.id}`}
              />
            ))}
          </ul>
        )}
      </Contenu>
    );
  },
  finitions: async () => {
    const lots = await d.finitions();
    return (
      <Contenu titre="Lots de finition" sousTitre="Avancement sur les chantiers en cours" href="/projets" lien="Projets">
        {lots.length === 0 ? (
          <Vide>Aucun lot de finition au planning ni en réunion de chantier.</Vide>
        ) : (
          <ul className="space-y-4">
            {lots.map((l) => (
              <Jauge key={l.lot} libelle={l.libelle} valeur={`${l.taux} %`} detail={l.projets.slice(0, 3).map((p) => `${p.nom} ${p.taux} %`).join(" · ")} taux={l.taux} ton={l.taux === 100 ? "valide" : "neutre"} />
            ))}
          </ul>
        )}
      </Contenu>
    );
  },
  plans: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.plans()];
    const b = bilanPlans(liste);
    const ouverts = liste
      .filter((t) => t.statut !== "traitee")
      .sort((x, y) => (x.dateLimite ?? "9999").localeCompare(y.dateLimite ?? "9999") || x.createdAt.getTime() - y.createdAt.getTime());
    return (
      <Contenu titre="Plans transmis et avis" sousTitre="Pièces envoyées pour avis, visa ou signature" href="/transmissions" lien="Transmissions">
        {b.total === 0 ? (
          <Vide>Aucun plan transmis pour avis.</Vide>
        ) : (
          <>
            <Chiffres
              liste={[
                { libelle: "En attente", valeur: String(b.enAttente), ton: b.enAttente > 0 ? "alerte" : "neutre" },
                { libelle: "Favorables", valeur: String(b.favorables), ton: "valide" },
                { libelle: "Avec observations", valeur: String(b.observations) },
                { libelle: "Refusés", valeur: String(b.refuses), ton: b.refuses > 0 ? "danger" : "neutre" },
              ]}
            />
            <Lignes
              vide="Tous les avis sont rendus."
              lignes={ouverts.slice(0, 4).map((t) => ({
                id: t.id,
                titre: t.objet,
                detail: [t.tiersNom ?? t.entreprise ?? t.destinataireNom ?? t.destinataireService, `${t.pieces.length} pièce${s(t.pieces.length)}`].filter(Boolean).join(" · "),
                pastille:
                  t.statut === "a_transmettre"
                    ? { ton: t.dateLimite ? tonDate(t.dateLimite, jour) : "neutre", texte: t.dateLimite ? `À envoyer : ${quand(t.dateLimite, jour).toLowerCase()}` : "À transmettre" }
                    : t.transmiseLe
                      ? { ton: ecartJours(jourLocal(t.transmiseLe), jour) > 7 ? "alerte" : "neutre", texte: `Envoyé il y a ${ecartJours(jourLocal(t.transmiseLe), jour)} j` }
                      : { ton: "neutre", texte: STATUT_TRANSMISSION[t.statut] },
                href: `/transmissions/${t.id}`,
              }))}
            />
          </>
        )}
      </Contenu>
    );
  },
  rapports_chantier: async () => {
    const [{ jour }, q, chantiers] = [await d.contexte(), await d.qualiteChantiers(), await d.suiviChantiers()];
    const jours = Array.from({ length: 6 }, (_, i) => ajouterJours(q.debut, i));
    return (
      <Contenu titre="Rapports de chantier de la semaine" sousTitre="Une fiche ou un journal par jour et par chantier" href="/projets/suivi" lien="Remplir">
        {chantiers.length === 0 ? (
          <Vide>Aucun chantier en cours.</Vide>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] text-[var(--encre-faible)]">
                <th scope="col" className="pb-2 text-left font-medium">Chantier</th>
                {jours.map((j) => (
                  <th key={j} scope="col" className="w-9 pb-2 text-center font-medium">{JOURS_COURTS[jourSemaine(j) - 1].slice(0, 3)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chantiers.slice(0, 6).map((c) => (
                <tr key={c.id} className="border-t border-[var(--filet)]">
                  <th scope="row" className="max-w-0 truncate py-2.5 pr-3 text-left font-medium">{c.nom}</th>
                  {jours.map((j) => {
                    const rendu = q.rendus.has(`${c.id}|${j}`);
                    const texte = rendu ? "rendu" : j > jour ? "à venir" : j === jour ? "à rendre" : "manquant";
                    return (
                      <td key={j} className="text-center">
                        <span className="sr-only">{texte}</span>
                        <span aria-hidden title={texte} className={`font-bold ${rendu ? "text-valide-600" : j < jour ? "text-danger-600" : "text-[var(--encre-faible)]"}`}>{rendu ? "✓" : j < jour ? "✕" : "·"}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Contenu>
    );
  },
  securite_chantier: async () => {
    const q = await d.qualiteChantiers();
    return (
      <Contenu titre="Sécurité et prévention" sousTitre="Trente derniers jours de chantier" href="/projets/journal" lien="Journal">
        <ul className="space-y-4">
          <Jauge libelle="Équipements de protection conformes" valeur={q.epi === null ? "Non contrôlés" : `${q.epi} %`} taux={q.epi ?? 0} ton={q.epi === null ? "neutre" : q.epi >= 100 ? "valide" : q.epi >= 80 ? "alerte" : "danger"} />
          <Jauge libelle="Journées contrôlées" valeur={`${q.controlees} / ${q.pages}`} taux={part(q.controlees, q.pages) ?? 0} />
        </ul>
        <div className="mt-4">
          <Chiffres liste={[{ libelle: "Incidents notés", valeur: fmtEntier(q.incidents), ton: q.incidents > 0 ? "danger" : "valide" }, { libelle: "Arrêts pour intempéries", valeur: fmtEntier(q.arrets) }]} />
        </div>
      </Contenu>
    );
  },
  receptions: async () => {
    const [{ jour }, projets, suivi] = [await d.contexte(), await d.projets(), await d.suiviChantiers()];
    const av = new Map(suivi.map((c) => [c.id, c.avancement]));
    const liste = projets.filter((p) => p.statut === "en_cours" && p.fin).sort((x, y) => x.fin!.localeCompare(y.fin!));
    return (
      <Contenu titre="Réceptions à préparer" sousTitre="Chantiers par date de fin prévue" href="/projets" lien="Projets">
        <Lignes
          vide="Aucun chantier n'a de date de fin."
          lignes={liste.slice(0, 5).map((p) => {
            const a = av.get(p.id);
            return { id: p.id, titre: p.nom, detail: a == null ? "Avancement non relevé" : `${a} % réalisé`, pastille: { ton: tonDate(p.fin!, jour), texte: quand(p.fin!, jour) }, href: `/projets/${p.id}` };
          })}
        />
      </Contenu>
    );
  },
  statut_projets: async () => {
    const liste = await d.projets();
    const parts = (Object.keys(LIBELLE_STATUT_PROJET) as (keyof typeof LIBELLE_STATUT_PROJET)[]).map((x) => ({ libelle: LIBELLE_STATUT_PROJET[x], valeur: liste.filter((p) => p.statut === x).length }));
    return (
      <Contenu titre="Projets par statut" href="/projets" lien="Projets">
        <Anneau titre="Projets par statut" unite="projets" parts={parts} />
      </Contenu>
    );
  },
  missions: async () => {
    const liste = (await d.missions()).filter((m) => m.statut === "en_cours" || m.statut === "planifiee").sort((x, y) => Number(y.enRetard) - Number(x.enRetard));
    return (
      <Contenu titre="Missions en cours" href="/missions" lien="Missions">
        <Lignes vide="Aucune mission ouverte." lignes={liste.slice(0, 5).map((m) => ({ id: m.id, titre: m.titre, detail: `${m.executant ?? "Non attribuée"} · ${m.etapesFaites} étape${s(m.etapesFaites)} sur ${m.etapes}`, pastille: m.enRetard ? { ton: "danger", texte: "En retard" } : { ton: "neutre", texte: STATUT_MISSION[m.statut] }, href: `/missions/${m.id}` }))} />
      </Contenu>
    );
  },

  // --------------------------------------------------------------- stock
  reapprovisionnement: async () => {
    const liste = [...(await d.aCommander())].sort((x, y) => joursRestants(x) - joursRestants(y));
    return (
      <Contenu titre="À réapprovisionner" sousTitre={liste.length > 0 ? `${liste.length} article${s(liste.length)} sous le seuil` : undefined} href="/stock/reapprovisionnement" lien="Commander">
        <Lignes
          vide="Aucun article sous son seuil."
          lignes={liste.slice(0, 6).map((a) => {
            const j = joursRestants(a);
            return { id: a.articleId, titre: a.designation, detail: `Reste ${quantite(a.quantite)}, commander ${quantite(quantiteSuggeree(a))}`, pastille: a.quantite <= 0 ? { ton: "danger", texte: "Rupture" } : { ton: "alerte", texte: Number.isFinite(j) && j < 999 ? `${Math.floor(j)} j de stock` : "Sous le seuil" } };
          })}
        />
      </Contenu>
    );
  },
  mouvements_stock: async () => {
    const m = await d.mouvementsStock();
    return (
      <Contenu titre="Mouvements de stock" sousTitre="Entrées et sorties saisies, six derniers mois" href="/stock/mouvements" lien="Mouvements">
        <Courbes titre="Mouvements de stock par mois" unite="mouvements" etiquettes={m.mois.map(libelleMois)} series={[{ nom: "Entrées", valeurs: m.entrees }, { nom: "Sorties", valeurs: m.sorties }]} />
      </Contenu>
    );
  },
  depots: async () => {
    const liste = await depotsValorises((await d.contexte()).org);
    return (
      <Contenu titre="Valeur par dépôt" href="/stock" lien="Stock">
        <Anneau titre="Valeur du stock par dépôt" parts={liste.map((x) => ({ libelle: x.nom, valeur: x.valeur })).sort((x, y) => y.valeur - x.valeur)} />
      </Contenu>
    );
  },
  commandes: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.commandes()];
    return (
      <Contenu titre="Commandes à recevoir" href="/achats" lien="Achats">
        <Lignes
          vide="Aucune commande en attente de livraison."
          lignes={[...liste].sort((x, y) => (x.livraisonPrevue ?? "9999").localeCompare(y.livraisonPrevue ?? "9999")).slice(0, 5).map((c) => ({
            id: c.id,
            titre: c.fournisseur,
            detail: `${c.numero}${c.statut === "partielle" ? " · reçue en partie" : ""}`,
            valeur: fmtCompact(c.totalTtc),
            pastille: c.livraisonPrevue ? { ton: tonDate(c.livraisonPrevue, jour), texte: quand(c.livraisonPrevue, jour) } : undefined,
          }))}
        />
      </Contenu>
    );
  },

  // ------------------------------------------- directions et bureau d'études
  chantiers_marge: async () => {
    const m = await d.margesChantiers();
    const TON = { deficitaire: "danger", a_surveiller: "alerte", rentable: "valide", sans_chiffre: "neutre" } as const;
    return (
      <Contenu titre="Marge des chantiers ouverts" sousTitre="Travaux exécutés moins coût réel, hors taxes" href="/comptabilite/chantiers" lien="Rentabilité">
        <Chiffres liste={[{ libelle: "Exécuté", valeur: `${fmtCompact(m.chiffre)} ${symboleDevise()}` }, { libelle: "Marge", valeur: `${fmtCompact(m.marge)} ${symboleDevise()}`, ton: m.marge < 0 ? "danger" : "neutre" }, { libelle: "Taux", valeur: m.tauxBp === null ? "Aucun" : `${Math.trunc(m.tauxBp / 100)} %` }]} />
        <Lignes
          vide="Aucun chantier ouvert."
          lignes={[...m.liste]
            .sort((x, y) => x.rentabilite.margeReelle - y.rentabilite.margeReelle)
            .slice(0, 5)
            .map((c) => ({
              id: c.id,
              titre: c.nom,
              detail: c.rentabilite.consommationBp === null ? "Aucun budget fixé" : `${Math.trunc(c.rentabilite.consommationBp / 100)} % du coût prévu dépensé`,
              valeur: fmtCompact(c.rentabilite.margeReelle),
              pastille: { ton: TON[c.rentabilite.etat], texte: LIBELLE_ETAT_CHANTIER[c.rentabilite.etat] },
              href: `/comptabilite/chantiers/${c.id}`,
            }))}
        />
      </Contenu>
    );
  },
  equipe_commerciale: async () => {
    const { debut, lignes } = await d.semaineParCommercial();
    return (
      <Contenu titre="Chaque commercial cette semaine" sousTitre={`Objectifs atteints depuis le ${fmtDateIso(debut)}`} href="/commercial/activite" lien="Activité">
        {lignes.length === 0 ? (
          <Vide>Aucun commercial n&apos;a de compte.</Vide>
        ) : (
          <ul className="space-y-4">
            {lignes.slice(0, 6).map((l) => (
              <Jauge key={l.id} libelle={l.nom} valeur={l.taux === null ? "Sans objectif" : `${l.taux} %`} detail={`${l.chiffres.visitesChantier} visite${s(l.chiffres.visitesChantier)}, ${l.chiffres.rendezVous} rendez-vous, ${l.chiffres.appels} appel${s(l.chiffres.appels)}`} taux={l.taux ?? 0} ton={l.taux === null ? "neutre" : l.taux >= 80 ? "valide" : "alerte"} />
            ))}
          </ul>
        )}
      </Contenu>
    );
  },
  visites_chantier: async () => {
    const v = await d.visitesChantier();
    const TON = { brouillon: "neutre", transmis: "alerte", a_corriger: "danger", valide: "valide" } as const;
    return (
      <Contenu titre="Rapports de visite" sousTitre={v.aRelire > 0 ? `${v.aRelire} ${v.relecteur ? "à relire" : "en relecture"}` : undefined} href="/projets/visites" lien="Visites">
        <Lignes vide="Aucune visite enregistrée." lignes={v.liste.slice(0, 5).map((x) => ({ id: x.id, titre: x.site, detail: [x.numero, fmtDateIso(x.jour), x.redacteur].filter(Boolean).join(" · "), pastille: { ton: TON[x.statut], texte: LIBELLE_STATUT_VISITE[x.statut] }, href: `/projets/visites/${x.id}` }))} />
      </Contenu>
    );
  },
  notes_calcul: async () => {
    const notes = await d.notesCalcul();
    return (
      <Contenu titre="Dernières notes de calcul" href="/calculs" lien="Calculer">
        <Lignes vide="Aucune note enregistrée sur un projet." lignes={notes.slice(0, 5).map((n) => ({ id: n.id, titre: n.libelle, detail: `${n.numero} · ${TYPES_NOTE[n.type]} · ${n.projetNom}`, href: `/calculs/notes/${n.id}` }))} />
      </Contenu>
    );
  },
  profil_effectif: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.salaries()];
    const r = indicateursRh(liste, jour);
    return (
      <Contenu titre="Ancienneté de l'équipe" sousTitre={r.effectif > 0 ? `En moyenne ${dureeLisible(r.ancienneteMoyenneMois)}` : undefined} href="/rh/tableau-de-bord" lien="Tableau RH">
        <ul className="space-y-3.5">
          {r.anciennete.map((t) => (
            <Jauge key={t.libelle} libelle={t.libelle} valeur={fmtEntier(t.valeur)} taux={part(t.valeur, r.effectif) ?? 0} />
          ))}
        </ul>
      </Contenu>
    );
  },
  agenda_jour: async () => {
    const x = await d.agendaDirection();
    return (
      <Contenu titre={`Agenda ${deLaDirection()}`} sousTitre={x.replacer.length > 0 ? `${x.replacer.length} rendez-vous à replacer` : "Aujourd'hui et les sept jours qui viennent"} href="/planning/agenda" lien="Agenda">
        <Lignes
          vide="Aucun rendez-vous dans les sept jours."
          lignes={x.aVenir.slice(0, 6).map((e) => ({
            id: e.id,
            titre: e.titre,
            detail: [GENRES[e.genre as GenreEvenement], e.lieu].filter(Boolean).join(" · "),
            valeur: `${e.heure} à ${e.heureFin}`,
            pastille: e.urgent ? { ton: "danger" as const, texte: "Imprévu" } : { ton: e.jour <= x.jour ? ("marque" as const) : ("neutre" as const), texte: e.jour <= x.jour ? "Aujourd'hui" : jourCourt(e.jour) },
          }))}
        />
      </Contenu>
    );
  },
  suivi_direction: async () => {
    const [{ jour }, x] = [await d.contexte(), await d.suiviDirection()];
    const ouvertes = x.actions.filter((l) => l.statut !== "realisee").sort((a, b) => (a.echeance ?? "9999").localeCompare(b.echeance ?? "9999"));
    return (
      <Contenu titre="Plan d'action de la semaine" href="/planning/agenda/suivi" lien="Suivi">
        <Chiffres liste={[{ libelle: "Actions ouvertes", valeur: fmtEntier(ouvertes.length) }, { libelle: "En retard", valeur: fmtEntier(x.enRetard), ton: x.enRetard > 0 ? "danger" : "valide" }, { libelle: "Décisions à appliquer", valeur: fmtEntier(x.decisionsEnAttente) }]} />
        <Lignes vide="Aucune action en cours." lignes={ouvertes.slice(0, 5).map((l) => ({ id: l.id, titre: l.libelle, detail: l.responsable ?? "Sans responsable", pastille: l.echeance ? { ton: tonDate(l.echeance, jour), texte: quand(l.echeance, jour) } : undefined }))} />
      </Contenu>
    );
  },
  equipe_maintenant: async () => {
    const equipe = await d.equipeMaintenant();
    const n = (g: GroupeDisponibilite) => equipe.filter((m) => m.groupe === g).length;
    const parts = [
      { libelle: GROUPES.disponible, valeur: n("disponible"), couleur: VERT },
      { libelle: GROUPES.occupe, valeur: n("occupe"), couleur: ORANGE },
      { libelle: GROUPES.dehors, valeur: n("dehors"), couleur: BLEU },
      { libelle: GROUPES.absent, valeur: n("absent"), couleur: ROUGE },
      { libelle: GROUPES.hors, valeur: n("hors"), couleur: GRIS },
    ].filter((p) => p.valeur > 0);
    const ailleurs = equipe.filter((m) => m.groupe === "dehors" || m.groupe === "absent" || m.groupe === "occupe");
    return (
      <Contenu titre="L'équipe en ce moment" href="/planning" lien="Planning">
        <Anneau titre="Collaborateurs par disponibilité" unite="personnes" couleurs={parts.map((p) => p.couleur)} parts={parts} />
        {ailleurs.length > 0 && (
          <div className="mt-3">
            <Lignes vide="" lignes={ailleurs.slice(0, 4).map((m) => ({ id: m.id, titre: m.nom, detail: m.poste ?? undefined, pastille: { ton: m.groupe === "absent" ? "danger" : m.groupe === "dehors" ? "marque" : "alerte", texte: m.libelle } }))} />
          </div>
        )}
      </Contenu>
    );
  },
  comptes: async () => {
    const c = await d.comptes();
    return (
      <Contenu titre="Comptes de l'application" sousTitre={c.fermes > 0 ? `${c.fermes} compte${s(c.fermes)} fermé${s(c.fermes)}` : undefined} href="/membres" lien="Utilisateurs">
        <ul className="space-y-4">
          <Jauge libelle="Utilisés depuis sept jours" valeur={`${c.vus} / ${c.actifs}`} taux={part(c.vus, c.actifs) ?? 0} ton={c.vus === c.actifs ? "valide" : "neutre"} />
          <Jauge libelle="Avec double vérification" valeur={`${c.proteges} / ${c.actifs}`} taux={part(c.proteges, c.actifs) ?? 0} ton={c.proteges === c.actifs ? "valide" : "alerte"} />
        </ul>
        <div className="mt-3">
          <Lignes vide="Tous les comptes ont servi cette semaine." lignes={c.dormants.slice(0, 4).map((x) => ({ id: x.id, titre: x.nom, detail: x.role ?? undefined, pastille: { ton: "neutre", texte: x.vu ? `Vu le ${fmtDateIso(jourLocal(x.vu))}` : "Jamais connecté" } }))} />
        </div>
      </Contenu>
    );
  },

  // -------------------------------------------------------------- moyens
  carburant: async () => {
    const c = await d.carburantMensuel();
    return (
      <Contenu titre="Carburant" sousTitre="Dépense par mois" href="/parc-auto/carburant" lien="Pleins">
        <Chiffres liste={[{ libelle: "Sur six mois", valeur: `${fmtCompact(c.montants.reduce((a, b) => a + b, 0))} ${symboleDevise()}` }]} />
        <Barres titre="Dépense de carburant par mois" etiquettes={c.mois.map(libelleMois)} valeurs={c.montants} />
      </Contenu>
    );
  },
  echeances_parc: async () => {
    const liste = (await d.echeancesMateriel()).filter((e) => e.gravite !== "a_venir");
    return (
      <Contenu titre="Entretiens et échéances" href="/actifs" lien="Matériels">
        <Lignes vide="Aucune échéance proche." lignes={liste.slice(0, 5).map((e) => ({ id: e.id, titre: e.actifDesignation, detail: `${e.actifCode} · ${e.libelle ?? LIBELLE_ECHEANCE[e.nature]}`, pastille: { ton: e.gravite === "depassee" ? "danger" : "alerte", texte: libelleEcheance(e) } }))} />
      </Contenu>
    );
  },
  echeances_vehicules: async () => {
    const liste = (await d.vehicules()).filter((v) => v.prochaine).sort((x, y) => x.prochaine!.rang - y.prochaine!.rang);
    return (
      <Contenu titre="Prochaines échéances des véhicules" href="/parc-auto" lien="Parc auto">
        <Lignes vide="Aucune échéance enregistrée." lignes={liste.slice(0, 5).map((v) => ({ id: v.id, titre: v.designation, detail: `${v.code} · ${v.prochaine!.libelle ?? LIBELLE_ECHEANCE[v.prochaine!.nature]}`, pastille: { ton: v.prochaine!.gravite === "depassee" ? "danger" : v.prochaine!.gravite === "proche" ? "alerte" : "neutre", texte: libelleEcheance(v.prochaine!) }, href: `/parc-auto/${v.id}` }))} />
      </Contenu>
    );
  },
  fournitures: async () => {
    const liste = await d.fournitures();
    const manque = liste.filter((f) => f.etat !== "suffisant");
    return (
      <Contenu titre="Fournitures à racheter" href="/moyens-generaux" lien="Fournitures">
        <Lignes vide="Toutes les fournitures sont au-dessus du seuil." lignes={manque.slice(0, 5).map((f) => ({ id: f.id, titre: f.designation, detail: `Seuil ${quantite(f.seuil)}`, pastille: { ton: f.etat === "rupture" ? "danger" : "alerte", texte: f.etat === "rupture" ? "Rupture" : `Reste ${quantite(f.stock)}` } }))} />
      </Contenu>
    );
  },

  // -------------------------------------------------------- informatique
  equipements: async () => {
    const liste = await d.equipements();
    const parCategorie = new Map<string, number>();
    for (const e of liste) {
      const nom = CATEGORIES_EQUIPEMENT[e.fiche?.categorie ?? "autre"];
      parCategorie.set(nom, (parCategorie.get(nom) ?? 0) + 1);
    }
    return (
      <Contenu titre="Parc par type de matériel" href="/parc-informatique" lien="Parc">
        <Anneau titre="Équipements par catégorie" unite="équipements" parts={[...parCategorie].map(([libelle, valeur]) => ({ libelle, valeur })).sort((x, y) => y.valeur - x.valeur)} />
      </Contenu>
    );
  },
  parc_etat: async () => {
    const liste = await d.equipements();
    const panne = liste.filter((e) => e.statut !== "actif");
    const attribues = liste.filter((e) => e.affecteA).length;
    return (
      <Contenu titre="État et attribution" href="/parc-informatique" lien="Parc">
        <ul className="space-y-4">
          <Jauge libelle="En service" valeur={`${liste.length - panne.length} / ${liste.length}`} taux={part(liste.length - panne.length, liste.length) ?? 0} ton={panne.length > 0 ? "alerte" : "valide"} />
          <Jauge libelle="Attribués à quelqu'un" valeur={`${attribues} / ${liste.length}`} taux={part(attribues, liste.length) ?? 0} />
        </ul>
        <div className="mt-3">
          <Lignes vide="Aucun équipement en panne." lignes={panne.slice(0, 4).map((e) => ({ id: e.id, titre: e.designation, detail: `${e.code}${e.affecteA ? ` · ${e.affecteA}` : ""}`, pastille: { ton: STATUT_ACTIF[e.statut].ton, texte: STATUT_ACTIF[e.statut].libelle }, href: `/parc-informatique/${e.id}` }))} />
        </div>
      </Contenu>
    );
  },
  garanties: async () => {
    const liste = await d.equipements();
    const suivies = liste.filter((e) => e.garantie).sort((x, y) => (x.garantie!.echeanceLe ?? "9999").localeCompare(y.garantie!.echeanceLe ?? "9999"));
    const sans = liste.length - suivies.length;
    return (
      <Contenu titre="Garanties" sousTitre={sans > 0 ? `${sans} équipement${s(sans)} sans date de garantie` : undefined} href="/parc-informatique" lien="Parc">
        <Lignes vide="Aucune garantie enregistrée." lignes={suivies.slice(0, 5).map((e) => ({ id: e.id, titre: e.designation, detail: `${e.code}${e.garantie!.echeanceLe ? ` · ${fmtDateIso(e.garantie!.echeanceLe)}` : ""}`, pastille: { ton: e.garantie!.gravite === "depassee" ? "danger" : e.garantie!.gravite === "proche" ? "alerte" : "neutre", texte: libelleEcheance(e.garantie!) }, href: `/parc-informatique/${e.id}` }))} />
      </Contenu>
    );
  },
  licences: async () => {
    const liste = [...(await d.licences())].sort((x, y) => y.utilises / y.postes - x.utilises / x.postes);
    return (
      <Contenu titre="Utilisation des licences" sousTitre="Postes installés sur postes achetés" href="/parc-informatique/licences" lien="Licences">
        {liste.length === 0 ? (
          <Vide>Aucune licence enregistrée.</Vide>
        ) : (
          <ul className="space-y-4">
            {liste.slice(0, 6).map((l) => {
              const taux = part(l.utilises, l.postes) ?? 0;
              return <Jauge key={l.id} libelle={l.logiciel} valeur={`${l.utilises} / ${l.postes}`} detail={l.utilises > l.postes ? `${l.utilises - l.postes} poste${s(l.utilises - l.postes)} au-delà de la licence` : l.utilises < l.postes ? `${l.postes - l.utilises} poste${s(l.postes - l.utilises)} libre${s(l.postes - l.utilises)}` : "Tous les postes sont utilisés"} taux={taux} ton={taux > 100 ? "danger" : taux === 100 ? "alerte" : "neutre"} />;
            })}
          </ul>
        )}
      </Contenu>
    );
  },
  abonnements: async () => {
    const [{ jour }, toutes] = [await d.contexte(), await d.licences()];
    const liste = toutes.filter((l) => l.type === "abonnement").sort((x, y) => (x.expireLe ?? "9999").localeCompare(y.expireLe ?? "9999"));
    return (
      <Contenu titre="Packs et abonnements à renouveler" sousTitre={`${fmt(liste.reduce((t, l) => t + l.cout, 0))} ${symboleDevise()} au total`} href="/parc-informatique/licences" lien="Licences">
        <Lignes vide="Aucun abonnement enregistré." lignes={liste.slice(0, 6).map((l) => ({ id: l.id, titre: l.logiciel, detail: `${l.fournisseurNom ?? l.editeur ?? "Fournisseur non précisé"}${l.expireLe ? ` · ${fmtDateIso(l.expireLe)}` : ""}`, valeur: fmtCompact(l.cout), pastille: l.expireLe ? { ton: l.expireLe < jour ? "danger" : l.etat === "expire_bientot" ? "alerte" : "neutre", texte: l.expireLe < jour ? "Expiré" : quand(l.expireLe, jour) } : { ton: "neutre", texte: "Sans terme" } }))} />
      </Contenu>
    );
  },

  // ----------------------------------------------------- travail de chacun
  validations: async () => {
    const etats = await d.validations();
    const r = recapituler(etats);
    const titres = new Map(CATEGORIES_VALIDATION.map((c) => [c.cle as string, c.titre]));
    return (
      <Contenu titre="Validations" href="/validations" lien="Ouvrir">
        <Chiffres liste={[{ libelle: "En attente", valeur: fmtEntier(r.enAttente), ton: r.enAttente > 0 ? "alerte" : "valide" }, { libelle: "Validées ce mois", valeur: fmtEntier(r.valideesDuMois) }, { libelle: "Taux de validation", valeur: r.tauxValidation === null ? "Aucun" : `${r.tauxValidation} %` }]} />
        <Lignes vide="Rien n'attend votre décision." lignes={ordonner(etats).filter((e) => e.enAttente > 0).slice(0, 5).map((e) => ({ id: e.cle, titre: titres.get(e.cle) ?? e.cle, valeur: fmtEntier(e.enAttente), href: "/validations" }))} />
      </Contenu>
    );
  },
  taches_equipe: async () => {
    const [{ jour }, t, retards] = [await d.contexte(), await d.tachesEquipe(), await d.retardsEquipe()];
    const parts = [
      { libelle: "Terminées", valeur: t.terminees, couleur: VERT },
      { libelle: "En cours", valeur: t.enCours, couleur: BLEU },
      { libelle: "À faire", valeur: t.aFaire, couleur: GRIS },
    ].filter((p) => p.valeur > 0);
    return (
      <Contenu titre="Tâches de l'équipe" sousTitre={retards.liste.length > 0 ? `${retards.liste.length} en retard` : undefined} href="/taches?vue=toutes" lien="Tâches">
        <Anneau titre="Tâches de l'équipe par statut" unite="tâches" couleurs={parts.map((p) => p.couleur)} parts={parts} />
        {retards.liste.length > 0 && (
          <div className="mt-3">
            <Lignes vide="" lignes={retards.liste.slice(0, 3).map((x) => ({ id: x.id, titre: x.titre, detail: x.mienne ? "Pour vous" : `Pour ${x.assignee}`, pastille: { ton: "danger", texte: quand(x.echeance, jour) }, href: x.mienne ? "/taches" : "/taches?vue=toutes" }))} />
          </div>
        )}
      </Contenu>
    );
  },
  mes_taches: async () => {
    const [{ jour }, t] = [await d.contexte(), await d.mesTaches()];
    return (
      <Contenu titre="Mes tâches" sousTitre={t.enRetard > 0 ? `${t.enRetard} en retard` : undefined} href="/taches" lien="Tâches">
        <Lignes vide="Aucune tâche à faire." lignes={t.ouvertes.slice(0, 5).map((x) => ({ id: x.id, titre: x.titre, detail: `${x.numero} · ${x.statut === "en_cours" ? "en cours" : "à faire"}`, pastille: x.echeance ? { ton: tonDate(x.echeance, jour), texte: quand(x.echeance, jour) } : undefined, href: "/taches" }))} />
      </Contenu>
    );
  },
  reunions: async () => {
    const liste = await d.reunions();
    return (
      <Contenu titre="Mes réunions" href="/meeting" lien="Réunions">
        <Lignes vide="Aucune réunion à venir." lignes={liste.slice(0, 5).map((r) => ({ id: r.id, titre: r.titre, detail: `${fmtDateIso(jourLocal(r.debutPrevu))} à ${heureLocale(r.debutPrevu)} · ${r.organisateur}`, pastille: r.statut === "en_cours" ? { ton: "valide", texte: "En cours" } : undefined, href: `/meeting/${r.id}` }))} />
      </Contenu>
    );
  },
  mes_rapports: async () => {
    const jours = await d.maSemaine();
    const remis = jours.filter((j) => j.rapport && j.rapport !== "brouillon").length;
    const TEXTE = { brouillon: ["alerte", "Brouillon"], soumis: ["marque", "Remis"], valide: ["valide", "Validé"], a_reprendre: ["danger", "À reprendre"] } as const;
    return (
      <Contenu titre="Mes rapports journaliers" href="/taches/rapport" lien="Mon rapport">
        <ul className="mb-2">
          <Jauge libelle="Remis sur sept jours ouvrés" valeur={`${remis} / ${jours.length}`} taux={part(remis, jours.length) ?? 0} ton={remis === jours.length ? "valide" : "alerte"} />
        </ul>
        <Lignes vide="" lignes={[...jours].reverse().slice(0, 4).map((j) => ({ id: j.jour, titre: fmtDateIso(j.jour), detail: j.minutes > 0 ? `${Math.floor(j.minutes / 60)} h ${String(j.minutes % 60).padStart(2, "0")} de travail` : undefined, pastille: j.rapport ? { ton: TEXTE[j.rapport][0], texte: TEXTE[j.rapport][1] } : { ton: "neutre", texte: "Non remis" } }))} />
      </Contenu>
    );
  },
  ma_presence: async () => {
    const jours = await d.maSemaine();
    const venus = jours.filter((j) => j.arrivee);
    const heure = venus.filter((j) => j.retard === 0).length;
    return (
      <Contenu titre="Ma présence" sousTitre="Sept derniers jours ouvrés" href="/presences" lien="Présences">
        <ul className="mb-2">
          <Jauge libelle="Arrivées à l'heure" valeur={venus.length === 0 ? "Aucun pointage" : `${heure} / ${venus.length}`} taux={part(heure, venus.length) ?? 0} ton={venus.length > 0 && heure === venus.length ? "valide" : "alerte"} />
        </ul>
        <Lignes vide="Aucun pointage à votre nom." lignes={[...venus].reverse().slice(0, 4).map((j) => ({ id: j.jour, titre: fmtDateIso(j.jour), valeur: j.arrivee!, pastille: j.retard > 0 ? { ton: "alerte", texte: `${j.retard} min de retard` } : { ton: "valide", texte: "À l'heure" } }))} />
      </Contenu>
    );
  },
  mes_bons: async () => {
    const liste = await d.mesDerniersBons();
    const TON = { demande: ["alerte", "À approuver"], approuve: ["marque", "Approuvé"], decaisse: ["valide", "Décaissé"], rejete: ["danger", "Rejeté"], annule: ["neutre", "Annulé"] } as const;
    return (
      <Contenu titre="Mes bons de caisse" href="/tresorerie/caisse" lien="Demander">
        <Lignes vide="Aucun bon demandé." lignes={liste.map((b) => ({ id: b.id, titre: b.motif, detail: b.numero, valeur: fmt(b.montant), pastille: { ton: TON[b.statut][0], texte: TON[b.statut][1] }, href: `/tresorerie/caisse/bons/${b.id}` }))} />
      </Contenu>
    );
  },
  anniversaires: async () => {
    const { org, a } = await d.contexte();
    const { prochains } = await anniversairesPour(org, { direction: a("personnes.salarie.gerer"), horizon: 31 });
    return (
      <Contenu titre="Prochains anniversaires" href="/anniversaires">
        <Lignes vide="Aucun anniversaire dans le mois." lignes={prochains.slice(0, 5).map((p) => ({ id: p.id, titre: p.nom, detail: fmtDateIso(p.jour), pastille: { ton: p.dans === 0 ? "valide" : "neutre", texte: p.dans === 0 ? "Aujourd'hui" : p.dans === 1 ? "Demain" : `Dans ${p.dans} j` } }))} />
      </Contenu>
    );
  },
  mes_demandes: async () => {
    const m = await d.monDossier();
    const TON = { demande: ["alerte", "En attente"], approuve: ["valide", "Accordée"], refuse: ["danger", "Refusée"], annule: ["neutre", "Annulée"] } as const;
    return (
      <Contenu titre="Mes congés et permissions" href="/presences/conges" lien="Demander">
        <Lignes vide={m ? "Aucune demande." : "Votre compte n'est pas lié à une fiche du personnel."} lignes={(m?.demandes ?? []).slice(0, 5).map((x) => ({ id: x.id, titre: x.libelle, detail: x.debut === x.fin ? fmtDateIso(x.debut) : `Du ${fmtDateIso(x.debut)} au ${fmtDateIso(x.fin)}`, pastille: { ton: TON[x.statut][0], texte: TON[x.statut][1] }, href: x.href }))} />
      </Contenu>
    );
  },
  a_signer: async () => {
    const { org, userId, session, droits } = await d.contexte();
    const [documents, fiches] = await Promise.all([aSignerPar(org, userId), fichesASigner(org, { userId, nom: session.nom, droits })]);
    return (
      <Contenu titre="À signer" href="/a-signer" lien="Signer">
        <Lignes
          vide="Aucun document n'attend votre signature."
          lignes={[
            ...fiches.filter((f) => !cheminMasque(f.lien, session.entreesMasquees)).map((f) => ({ id: `${f.type}-${f.numero}`, titre: f.titre, detail: f.numero, pastille: { ton: "alerte" as const, texte: "À signer" }, href: f.lien })),
            ...documents.map((x) => ({ id: x.signataireId, titre: x.document, detail: `${x.reference}${x.demandeur ? ` · ${x.demandeur}` : ""}`, pastille: { ton: "alerte" as const, texte: "À signer" }, href: "/a-signer" })),
          ].slice(0, 5)}
        />
      </Contenu>
    );
  },
  besoins: async () => {
    const { miens, file } = await d.besoins();
    const attente = file.filter((b) => b.lignes.some((l) => l.statut === "a_traiter"));
    const recus = attente.length > 0;
    return (
      <Contenu titre={recus ? "Besoins demandés à votre département" : "Mes besoins exprimés"} href="/besoins" lien="Besoins">
        <Lignes vide="Aucun besoin en attente." lignes={(recus ? attente : miens).slice(0, 5).map((b) => ({ id: b.id, titre: b.objet, detail: recus ? `${b.demandeurNom} · ${b.numero}` : b.numero, pastille: recus ? { ton: "alerte", texte: "À traiter" } : { ton: avancement(b.lignes) === "repondu" ? "valide" : "neutre", texte: LIBELLE_AVANCEMENT[avancement(b.lignes)] }, href: `/besoins/${b.id}` }))} />
      </Contenu>
    );
  },
  magasin_sites: async () => {
    const { sites, attente } = await d.magasin();
    return (
      <Contenu titre="Magasins de chantier" href="/magasin" lien="Récapitulatif">
        <Lignes
          vide="Aucun magasin ne vous est confié."
          lignes={sites.slice(0, 6).map((x) => {
            const n = attente.filter((b) => b.siteId === x.id).length;
            return { id: x.id, titre: `${x.projetNom} · ${x.nom}`, detail: x.magasiniers.map((m) => m.nom).join(", ") || "Sans magasinier", pastille: n > 0 ? { ton: "alerte" as const, texte: `${n} à accepter` } : { ton: "valide" as const, texte: "À jour" }, href: `/magasin/stock?site=${x.id}` };
          })}
        />
      </Contenu>
    );
  },
  magasin_bons: async () => {
    const { derniers, noms } = await d.magasin();
    return (
      <Contenu titre="Derniers bons de magasin" href="/magasin/bons" lien="Bons">
        <Lignes vide="Aucun bon pour l'instant." lignes={derniers.map((b) => ({ id: b.id, titre: `${b.numero} · ${NATURES[b.nature].libelle}`, detail: noms.get(b.siteId) ?? "", pastille: { ton: b.statut === "accepte" ? "valide" : b.statut === "a_accepter" ? "alerte" : b.statut === "refuse" ? "danger" : "neutre", texte: STATUT_BON_MAGASIN[b.statut] }, href: `/magasin/bons/${b.id}` }))} />
      </Contenu>
    );
  },
  magasin_prets: async () => {
    const { prets, retards, noms } = await d.magasin();
    const premiers = [...retards, ...prets.filter((p) => !retards.includes(p))].slice(0, 6);
    return (
      <Contenu titre="Matériel prêté, à rendre" href="/magasin/materiel" lien="Matériel prêté">
        <Lignes vide="Tout est rentré." lignes={premiers.map((p) => ({ id: `${p.bonId}:${p.articleId}`, titre: `${p.designation} (${formaterQuantite(p.prete - p.rendu, p.unite)})`, detail: [p.detenteur, noms.get(p.siteId)].filter(Boolean).join(" · "), pastille: retards.includes(p) ? { ton: "danger" as const, texte: "En retard" } : undefined, href: `/magasin/bons/${p.bonId}` }))} />
      </Contenu>
    );
  },
  magasin_alertes: async () => {
    const { alertes, noms } = await d.magasin();
    return (
      <Contenu titre="Stock de chantier à surveiller" href="/magasin/stock?etat=surveiller" lien="Stock">
        <Lignes vide="Rien à signaler." lignes={alertes.slice(0, 6).map((l) => ({ id: `${l.siteId}:${l.id}`, titre: l.designation, detail: noms.get(l.siteId) ?? "", valeur: formaterQuantite(l.reste, l.unite), pastille: { ton: l.etat === "alerte" ? "alerte" : "danger", texte: LIBELLE_ETAT_STOCK[l.etat] }, href: `/magasin/stock?site=${l.siteId}` }))} />
      </Contenu>
    );
  },
  campagnes: async () => {
    const liste = await listerCampagnes((await d.contexte()).org);
    return (
      <Contenu titre="Messages groupés" sousTitre="Part des envois remis" href="/communication" lien="Messages">
        {liste.length === 0 ? (
          <Vide>Aucun message groupé.</Vide>
        ) : (
          <ul className="space-y-4">
            {liste.slice(0, 5).map((c) => {
              const taux = part(c.envoyes, c.destinataires) ?? 0;
              return <Jauge key={c.id} libelle={c.titre} valeur={c.statut === "brouillon" ? "Brouillon" : `${taux} %`} detail={c.statut === "brouillon" ? "Pas encore envoyé" : `${c.envoyes} sur ${c.destinataires}${c.echecs > 0 ? `, ${c.echecs} échec${s(c.echecs)}` : ""}`} taux={c.statut === "brouillon" ? 0 : taux} ton={c.echecs > 0 ? "alerte" : "neutre"} />;
            })}
          </ul>
        )}
      </Contenu>
    );
  },
  marches: async () => {
    const liste = await listerSoumissions((await d.contexte()).org);
    const { jour } = await d.contexte();
    const ouvertes = liste.filter((x) => x.statut === "veille" || x.statut === "en_preparation" || x.statut === "deposee");
    return (
      <Contenu titre="Appels d'offres en cours" href="/marches" lien="Marchés">
        <Lignes
          vide="Aucun appel d'offres en cours."
          lignes={ouvertes.slice(0, 6).map((x) => {
            const limite = x.dateLimite && x.statut !== "deposee" ? jourLocal(x.dateLimite) : null;
            return { id: x.id, titre: x.intitule, detail: `${x.autorite} · ${STATUTS_SOUMISSION[x.statut]}${x.manquantes > 0 ? ` · ${x.manquantes} pièce${s(x.manquantes)} manquante${s(x.manquantes)}` : ""}`, pastille: limite ? { ton: tonDate(limite, jour), texte: quand(limite, jour) } : undefined, href: `/marches/soumissions/${x.id}` };
          })}
        />
      </Contenu>
    );
  },
  conventions: async () => {
    const liste = (await listerConventions((await d.contexte()).org)).filter((c) => c.etat !== "resiliee");
    const TON = { a_venir: "neutre", en_vigueur: "valide", a_renouveler: "alerte", expiree: "danger", resiliee: "neutre" } as const;
    return (
      <Contenu titre="Conventions" href="/marches/conventions" lien="Conventions">
        <Lignes vide="Aucune convention enregistrée." lignes={[...liste].sort((x, y) => (x.finEffective ?? "9999").localeCompare(y.finEffective ?? "9999")).slice(0, 6).map((c) => ({ id: c.id, titre: c.intitule, detail: `${c.partenaire}${c.finEffective ? ` · fin le ${fmtDateIso(c.finEffective)}` : ""}`, pastille: { ton: TON[c.etat], texte: ETATS_CONVENTION[c.etat] }, href: `/marches/conventions/${c.id}` }))} />
      </Contenu>
    );
  },
};
