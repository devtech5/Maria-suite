import type { Metadata } from "next";
import Link from "next/link";

import { EmploiSorties, TableauCaisse, TableauDepenses, TableauRepartition, TableauSynthese } from "@/components/comptabilite/fiches";
import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, CLASSE_CHAMP_COMPACT, EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtEntier } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { symboleDevise } from "@/lib/reglages";
import { anneesDesFiches, caissesEspeces, depensesDeLaPeriode, operationsDeCaisse } from "@/modules/comptabilite/fiches";
import { bornesFiches, syntheseParMois, totalDepenses, vueFiches, VUES_FICHES, type VueFiches } from "@/modules/comptabilite/fiches-regles";
import { jourLocal } from "@/modules/presences/calcul";
import { libelleMois } from "@/modules/tresorerie/charges";

export const metadata: Metadata = { title: "Dépenses et caisse" };

const LIEN = "h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]";

/**
 * La fiche de dépenses et la fiche de caisse de la comptable, et leur synthèse.
 *
 * Rien ne s'y saisit : tout vient des écritures, donc des bons, dépenses,
 * règlements et mouvements déjà enregistrés. Les tenir à la main obligerait à
 * taper deux fois la même chose, et les deux finiraient par diverger.
 */
export default async function PageFiches({ searchParams }: PageProps<"/comptabilite/fiches">) {
  const session = await exigerEntreprise();
  if (!(await peut("comptabilite.ecriture.consulter"))) return <AccesRefuse droit="comptabilite.ecriture.consulter" />;
  const org = session.organizationId;

  const params = await searchParams;
  const lire = (cle: string) => (typeof params[cle] === "string" ? (params[cle] as string) : "");
  const aujourdhui = jourLocal(new Date());
  const courante = Number(aujourdhui.slice(0, 4));
  const vue = vueFiches(params.vue);

  const [annees, caisses, identite, exporter] = await Promise.all([anneesDesFiches(org, courante), caissesEspeces(org), identiteEntreprise(org), peut("rapports.consulter")]);
  const annee = annees.find((a) => String(a) === lire("annee")) ?? courante;
  const mois = /^([1-9]|1[0-2])$/.test(lire("mois")) ? Number(lire("mois")) : null;
  const caisse = caisses.find((c) => c.id === lire("caisse")) ?? null;
  const { du, au } = bornesFiches(annee, mois);

  const [depenses, fiche] = await Promise.all([depensesDeLaPeriode(org, du, au), operationsDeCaisse(org, caisse ? [caisse] : caisses, du, au)]);

  // L'année en cours s'arrête au mois en cours, sauf écriture déjà datée plus loin.
  const dernier = [...depenses, ...fiche.lignes].reduce((m, l) => (l.date > m ? l.date : m), annee === courante ? aujourdhui : au).slice(5, 7);
  const moisAffiches = mois ? [du.slice(0, 7)] : Array.from({ length: Number(dernier) }, (_, i) => `${annee}-${String(i + 1).padStart(2, "0")}`);
  const tous = syntheseParMois(moisAffiches, fiche.ouverture, depenses, fiche.lignes);
  // La première année d'usage commence à son premier mois rempli, pas par une page de tirets.
  const premier = tous.findIndex((m) => m.depenses || m.entrees || m.sorties || m.solde);
  const synthese = premier > 0 ? tous.slice(premier) : tous;
  const entrees = synthese.reduce((s, m) => s + m.entrees, 0);
  const sorties = synthese.reduce((s, m) => s + m.sorties, 0);
  const aFournir = depenses.filter((d) => d.preuve === false).length;

  const lien = (p: { vue?: VueFiches; mois?: number }) => {
    const q = new URLSearchParams({ vue: p.vue ?? vue, annee: String(annee) });
    const m = p.mois ?? mois;
    if (m) q.set("mois", String(m));
    if (caisse) q.set("caisse", caisse.id);
    return `/comptabilite/fiches?${q}`;
  };
  const periode = mois ? libelleMois(du.slice(0, 7)) : String(annee);
  const rapport = vue === "caisse" ? "fiche-de-caisse" : "fiche-de-depenses";

  return (
    <>
      <style>{`@page { size: A4 landscape; margin: 10mm; } @media print { html, body, body * { background-color: transparent; } #fiche-comptable table { min-width: 0; font-size: 8.5pt; } #fiche-comptable th, #fiche-comptable td { padding: 1.2mm 1.6mm; } }`}</style>
      <div className="print:hidden">
        <EnTetePage
          titre="Dépenses et caisse"
          sousTitre="Vos deux fiches et leur récapitulatif, remplis d'eux-mêmes à partir des opérations enregistrées"
          actions={
            <>
              {exporter && vue !== "synthese" && (
                <a href={`/rapports/${rapport}/csv?du=${du}&au=${au}`} className={LIEN}>
                  Exporter pour Excel
                </a>
              )}
              <BoutonImprimer />
            </>
          }
        />
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <nav aria-label="Fiches" className="inline-flex flex-wrap rounded-lg border border-[var(--filet)] bg-[var(--surface)] p-0.5 text-sm font-semibold">
            {(Object.keys(VUES_FICHES) as VueFiches[]).map((v) => (
              <Link key={v} href={lien({ vue: v })} aria-current={v === vue ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${v === vue ? "bg-marque-600 text-white" : "text-[var(--encre-douce)] hover:text-[var(--encre)]"}`}>
                {VUES_FICHES[v]}
              </Link>
            ))}
          </nav>
          <form method="get" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="vue" value={vue} />
            <select name="annee" defaultValue={annee} aria-label="Année" className={CLASSE_CHAMP_COMPACT}>
              {annees.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <select name="mois" defaultValue={mois ?? ""} aria-label="Mois" className={CLASSE_CHAMP_COMPACT}>
              <option value="">Toute l&apos;année</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {libelleMois(`${annee}-${String(i + 1).padStart(2, "0")}`)}
                </option>
              ))}
            </select>
            {caisses.length > 1 && (
              <select name="caisse" defaultValue={caisse?.id ?? ""} aria-label="Caisse" className={CLASSE_CHAMP_COMPACT}>
                <option value="">Toutes les caisses</option>
                {caisses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </select>
            )}
            <button type="submit" className={LIEN}>
              Afficher
            </button>
          </form>
        </div>
      </div>

      <div id="fiche-comptable">
        <EnTeteImpression identite={identite} />
        <div className="mb-3 hidden items-baseline justify-between print:flex">
          <p className="text-lg font-bold uppercase">
            {vue === "synthese" ? "Synthèse des dépenses et de la caisse" : VUES_FICHES[vue]} {periode}
          </p>
          <p className="text-sm">
            {caisse && vue !== "depenses" && <span translate="no">{caisse.nom} · </span>}Montants en {symboleDevise()}
          </p>
        </div>

        <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4 print:grid-cols-4">
          <CarteIndicateur
            libelle="Dépenses"
            valeur={fmt(totalDepenses(depenses))}
            unite={symboleDevise()}
            ton="marque"
            precision={aFournir > 0 ? `${fmtEntier(aFournir)} pièce${aFournir > 1 ? "s" : ""} à fournir` : "Tous modes de paiement"}
            href={lien({ vue: "depenses" })}
          />
          <CarteIndicateur libelle="Entrées en caisse" valeur={fmt(entrees)} unite={symboleDevise()} ton="valide" precision={periode} href={lien({ vue: "caisse" })} />
          <CarteIndicateur libelle="Sorties de caisse" valeur={fmt(sorties)} unite={symboleDevise()} ton="danger" precision={periode} href={lien({ vue: "caisse" })} />
          <CarteIndicateur libelle="Solde de caisse" valeur={fmt(fiche.ouverture + entrees - sorties)} unite={symboleDevise()} precision={`Départ : ${fmt(fiche.ouverture)}`} href={lien({ vue: "caisse" })} />
        </section>

        {vue === "depenses" && <TableauDepenses lignes={depenses} />}
        {vue === "caisse" && <TableauCaisse ouverture={fiche.ouverture} lignes={fiche.lignes} du={du} plusieurs={caisses.length > 1 && !caisse} />}
        {vue === "synthese" && (
          <>
            <TableauSynthese mois={synthese} lien={(m) => lien({ vue: "depenses", mois: Number(m.slice(5)) })} />
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-3 print:grid-cols-3">
              <TableauRepartition titre="Dépenses par mode de paiement" lignes={depenses} par="mode" />
              <TableauRepartition titre="Dépenses par nature" lignes={depenses} par="famille" />
              <EmploiSorties lignes={fiche.lignes} />
            </div>
          </>
        )}
        <PiedImpression identite={identite} />
      </div>

      <p className="mt-4 text-sm text-[var(--encre-douce)] print:hidden">
        Pour ajouter une ligne :{" "}
        <Link href="/tresorerie/caisse" className="font-semibold text-marque-600 hover:underline">
          bon de caisse
        </Link>
        ,{" "}
        <Link href="/projets/depenses" className="font-semibold text-marque-600 hover:underline">
          dépense
        </Link>{" "}
        ou{" "}
        <Link href="/tresorerie/mouvements" className="font-semibold text-marque-600 hover:underline">
          entrée en caisse
        </Link>
        . Elle apparaît ici dès que l&apos;argent est entré ou sorti.
      </p>
    </>
  );
}
