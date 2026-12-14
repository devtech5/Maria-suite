import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PapierEnTete, TitreDocument, PiedDocument } from "@/components/impression/entete-document";
import { ApercuA4, FeuilleA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CLASSE_CHAMP, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmt } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { montantEnLettres } from "@/lib/lettres";
import { clePoste } from "@/modules/personnes/postes";
import { titulairesDesPostes } from "@/modules/personnes/referentiel-postes";
import { LIBELLE_NATURE_COMPTE } from "@/modules/tresorerie/calcul";
import { tableauDeCaisse } from "@/modules/tresorerie/mouvements";
import { listerComptes } from "@/modules/tresorerie/requetes";
import { releveCompte } from "@/modules/tresorerie/requetes-mouvements";

import { libelleChamp } from "../../champs";
import { OngletsCaisse, voitTableauCaisse } from "../onglets-caisse";

export const metadata: Metadata = { title: "Tableau de caisse" };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Abidjan vit à UTC toute l'année : la date affichée est celle du bureau. */
const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const JOUR_LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

const POSTE_COMPTABLE = "Comptable";
const POSTE_PDG = "PDG";

/** Le solde en lettres ; un solde négatif (caisse à découvert) se lit « moins … ». */
function enLettres(montant: number): string {
  const texte = montantEnLettres(Math.abs(montant));
  return montant < 0 ? `moins ${texte.charAt(0).toLowerCase()}${texte.slice(1)}` : texte;
}

/** Ce qui reste à porter à la main dans la case : le nom quand le logiciel ne le connaît pas. */
function mentionVisa(nomConnu: boolean, cachet: boolean): string {
  if (nomConnu) return cachet ? "Signature et cachet" : "Signature";
  return cachet ? "Nom, signature et cachet" : "Nom et signature";
}

/**
 * Tableau de caisse : tout ce qui est entré et sorti d'une caisse (ou d'un
 * portefeuille mobile money) sur une période, jour par jour — report de la
 * veille, opérations avec leur pièce, totaux du jour et solde du soir — puis
 * les totaux de la période et le solde final, en chiffres et en lettres.
 *
 * Lu dans les écritures, comme le relevé des Mouvements : bons décaissés,
 * avances, régularisations, mouvements, virements et arrêtés y figurent
 * d'eux-mêmes. Affiché DANS l'application, sur une feuille A4 qui s'imprime
 * sans le menu, avec les visas du caissier, de la comptable et de la PDG.
 *
 * Ouvert à qui consulte la trésorerie ou tient une caisse.
 */
export default async function PageTableauCaisse({ searchParams }: PageProps<"/tresorerie/caisse/tableau">) {
  const session = await exigerEntreprise();
  if (!(await voitTableauCaisse())) redirect("/tresorerie/caisse");

  const params = await searchParams;
  const lire = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const auSaisi = lire(params.au);
  const duSaisi = lire(params.du);
  const au = auSaisi && ISO.test(auSaisi) ? auSaisi : aujourdhui;
  const du = duSaisi && ISO.test(duSaisi) && duSaisi <= au ? duSaisi : `${au.slice(0, 7)}-01`;

  const comptes = await listerComptes(session.organizationId);
  const caisses = comptes.filter((c) => c.actif && c.nature !== "banque");

  if (caisses.length === 0) {
    return (
      <>
        <OngletsCaisse actif="/tresorerie/caisse/tableau" />
        <EnTetePage titre="Tableau de caisse" />
        <EtatVide titre="Aucune caisse déclarée" message="Déclarez d'abord une caisse dans l'onglet Comptes de la trésorerie." />
      </>
    );
  }

  const caisse = caisses.find((c) => c.id === lire(params.compte)) ?? caisses[0];
  const [releve, identite, titulaires] = await Promise.all([
    releveCompte(session.organizationId, caisse.id, du, au),
    identiteEntreprise(session.organizationId),
    titulairesDesPostes(session.organizationId, [POSTE_COMPTABLE, POSTE_PDG]),
  ]);
  if (!releve) redirect("/tresorerie/caisse/tableau");
  const jours = tableauDeCaisse(releve.ouverture, releve.lignes);

  const signataires = [
    { qui: "Le caissier", nom: caisse.responsable, cachet: false },
    { qui: "La Comptable", nom: titulaires.get(clePoste(POSTE_COMPTABLE)) ?? null, cachet: false },
    { qui: "La PDG", nom: titulaires.get(clePoste(POSTE_PDG)) ?? null, cachet: true },
  ];
  const cellule = "px-[1.5mm] py-[0.8mm]";
  const nombre = `${cellule} text-right tabular-nums`;

  return (
    <>
      <div className="print:hidden">
        <OngletsCaisse actif="/tresorerie/caisse/tableau" />
        <EnTetePage titre="Tableau de caisse" sousTitre="Entrées, sorties et solde d'une caisse, jour par jour, prêts à imprimer" actions={<BoutonImprimer />} />
        <form method="get" className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-3">
          <label className="block min-w-[14rem]">
            <span className={libelleChamp}>Caisse</span>
            <select name="compte" defaultValue={caisse.id} className={CLASSE_CHAMP}>
              {caisses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom} — {LIBELLE_NATURE_COMPTE[c.nature]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={libelleChamp}>Du</span>
            <input type="date" name="du" defaultValue={du} max={au} className={CLASSE_CHAMP} />
          </label>
          <label className="block">
            <span className={libelleChamp}>Au</span>
            <input type="date" name="au" defaultValue={au} className={CLASSE_CHAMP} />
          </label>
          <button type="submit" className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Afficher
          </button>
        </form>
      </div>

      <ApercuA4>
        <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
          <TitreDocument identite={identite}>
            <p className="text-[15pt] font-bold uppercase tracking-wide">Tableau de caisse</p>
            <p>
              {caisse.nom} · compte {caisse.compte}
            </p>
            <p>
              Du {JOUR.format(date(du))} au {JOUR.format(date(au))}
            </p>
          </TitreDocument>

          <table className="mt-[4mm] w-full border-collapse text-[9pt]">
            <thead className="[display:table-header-group]">
              <tr className="text-left text-[8pt] uppercase text-white" style={{ background: identite.couleur }}>
                <th className={`${cellule} w-[18mm]`}>Date</th>
                <th className={`${cellule} w-[30mm]`}>Pièce</th>
                <th className={cellule}>Libellé</th>
                <th className={`${cellule} w-[24mm] text-right`}>Entrées</th>
                <th className={`${cellule} w-[24mm] text-right`}>Sorties</th>
                <th className={`${cellule} w-[26mm] text-right`}>Solde</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-black/30 bg-[#f3efe6] font-semibold">
                <td colSpan={5} className={cellule}>
                  Solde au {JOUR.format(date(du))}, à l&apos;ouverture
                </td>
                <td className={nombre}>{fmt(releve.ouverture)}</td>
              </tr>
            </tbody>
            {jours.length === 0 && (
              <tbody>
                <tr>
                  <td colSpan={6} className={`${cellule} py-[3mm] text-center italic text-black/60`}>
                    Aucune opération sur la période.
                  </td>
                </tr>
              </tbody>
            )}
            {jours.map((j) => (
              <tbody key={j.date} className="[break-inside:avoid]">
                <tr className="font-bold" style={{ color: identite.couleur }}>
                  <td colSpan={6} className={`${cellule} pt-[2mm] capitalize`}>
                    {JOUR_LONG.format(date(j.date))}
                  </td>
                </tr>
                {j.lignes.map((l, i) => (
                  <tr key={i} className="border-b border-black/10 align-top">
                    <td className={`${cellule} tabular-nums`}>{JOUR.format(date(l.date))}</td>
                    <td className={`${cellule} font-mono text-[8pt]`}>{l.piece}</td>
                    <td className={cellule}>{l.libelle}</td>
                    <td className={nombre}>{l.entree ? fmt(l.entree) : ""}</td>
                    <td className={nombre}>{l.sortie ? fmt(l.sortie) : ""}</td>
                    <td className={nombre}>{fmt(l.solde)}</td>
                  </tr>
                ))}
                <tr className="border-b border-black/30 font-semibold">
                  <td colSpan={3} className={cellule}>
                    Total du jour
                  </td>
                  <td className={nombre}>{fmt(j.entrees)}</td>
                  <td className={nombre}>{fmt(j.sorties)}</td>
                  <td className={nombre}>{fmt(j.solde)}</td>
                </tr>
              </tbody>
            ))}
          </table>

          <div className="mt-[3mm] border-t border-black/40 pt-[1.5mm] [break-inside:avoid]">
            <dl className="ml-auto grid w-[95mm] grid-cols-[1fr_auto] gap-x-[6mm] gap-y-[0.6mm] text-[9.5pt] tabular-nums">
              <dt>Solde à l&apos;ouverture</dt>
              <dd className="text-right">{fmt(releve.ouverture)}</dd>
              <dt>Total des entrées</dt>
              <dd className="text-right">+ {fmt(releve.entrees)}</dd>
              <dt>Total des sorties</dt>
              <dd className="text-right">− {fmt(releve.sorties)}</dd>
            </dl>
            <p className="mt-[1mm] flex justify-end gap-[8mm] text-[12pt] font-bold tabular-nums">
              <span>Solde au {JOUR.format(date(au))}</span>
              <span>{fmt(releve.cloture)} FCFA</span>
            </p>
            <p className="mt-[1mm] text-right text-[9pt] italic">
              Arrêté le présent tableau à la somme de : {enLettres(releve.cloture)}.
            </p>
          </div>

          <section className="mt-[6mm] grid grid-cols-3 gap-[5mm] text-[9pt] [break-inside:avoid]" aria-label="Signatures">
            {signataires.map((s) => (
              <div key={s.qui} className="flex h-[30mm] flex-col border border-black/40 px-[2.5mm] py-[1.5mm]">
                <p className="font-bold">{s.qui}</p>
                {s.nom && <p className="text-[8.5pt]">{s.nom}</p>}
                <p className="text-[8.5pt]">Date : {JOUR.format(date(au))}</p>
                <p className="text-[7.5pt] text-black/60">{mentionVisa(s.nom !== null, s.cachet)}</p>
              </div>
            ))}
          </section>
        </FeuilleA4>
      </ApercuA4>
    </>
  );
}
