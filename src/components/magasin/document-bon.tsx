import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { GrilleVisas } from "@/components/signatures/grille-visas";
import { fmtDateIso } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import { formaterQuantite } from "@/lib/quantite";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import { LIBELLE_ETAT, LIBELLE_SENS, LIBELLE_STATUT, NATURES, naturesDe, type Sens } from "@/modules/magasin/regles";
import type { BonVu } from "@/modules/magasin/requetes";

const CELLULE = "border border-black/40 px-[2mm] py-[1.4mm] align-top";
const POINTILLES = "……………………………………………";

function Fait({ libelle, valeur }: { libelle: string; valeur: string }) {
  return (
    <p>
      {libelle} : <span className="font-semibold">{valeur}</span>
    </p>
  );
}

/** Le bon sur papier à en-tête. Sans `bon`, une fiche vierge à remplir à la main. */
export function DocumentBon({ identite, sens, bon: b, site, autreSite, cases }: { identite: IdentiteEntreprise; sens: Sens; bon: BonVu | null; site: string; autreSite: string | null; cases: CaseImprimee[] }) {
  const vides = b ? 0 : 12;
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">{LIBELLE_SENS[sens]}</p>
        <p className="text-[9pt]">{b ? `N° ${b.numero} · ${fmtDateIso(b.jour)}` : "N° …………………… · Date : ……… / ……… / …………"}</p>
      </TitreDocument>
      <div className="mt-[5mm] grid grid-cols-2 gap-x-[6mm] gap-y-[1.5mm] text-[9pt]">
        <Fait libelle="Magasin" valeur={b ? site : POINTILLES} />
        {b ? (
          <>
            <Fait libelle="Nature" valeur={NATURES[b.nature].libelle} />
            {autreSite && <Fait libelle={b.nature === "transfert" ? "Vers" : "Venu de"} valeur={autreSite} />}
            {b.tiersNom && b.nature !== "transfert_recu" && <Fait libelle={NATURES[b.nature].tiers ?? "Avec"} valeur={b.tiersNom} />}
            {b.reference && <Fait libelle={b.nature === "livraison" ? "Bordereau" : "Véhicule"} valeur={b.reference} />}
            {b.origineNumero && <Fait libelle={b.nature === "retour" ? "Prêt" : "Envoi"} valeur={b.origineNumero} />}
            {b.retourPrevu && <Fait libelle="Retour prévu" valeur={fmtDateIso(b.retourPrevu)} />}
          </>
        ) : (
          <>
            <Fait libelle={sens === "entree" ? "Fournisseur" : "Remis à"} valeur={POINTILLES} />
            <div className="col-span-2 flex flex-wrap gap-x-[5mm] gap-y-[1mm]">
              {naturesDe(sens).map((n) => (
                <span key={n}>☐ {NATURES[n].libelle}</span>
              ))}
            </div>
          </>
        )}
      </div>
      <table className="mt-[5mm] w-full table-fixed border-collapse text-[9pt]">
        <thead>
          <tr className="font-bold">
            <th className={`${CELLULE} w-[10mm]`}>N°</th>
            <th className={`${CELLULE} text-left`}>Désignation</th>
            <th className={`${CELLULE} w-[26mm]`}>Quantité</th>
            <th className={`${CELLULE} w-[26mm]`}>Acceptée</th>
            <th className={`${CELLULE} w-[48mm] text-left`}>État, observation</th>
          </tr>
        </thead>
        <tbody>
          {b?.lignes.map((l, i) => (
            <tr key={l.id}>
              <td className={`${CELLULE} text-center`}>{i + 1}</td>
              <td className={CELLULE}>
                {l.designation}
                {l.conditionnement && ` (${l.conditionnement})`}
              </td>
              <td className={`${CELLULE} text-right`}>{formaterQuantite(l.quantite, l.unite)}</td>
              <td className={`${CELLULE} text-right font-semibold`}>{l.quantiteAcceptee === null ? "" : formaterQuantite(l.quantiteAcceptee, l.unite)}</td>
              <td className={CELLULE}>{[l.etat && LIBELLE_ETAT[l.etat], l.observation].filter(Boolean).join(" · ")}</td>
            </tr>
          ))}
          {Array.from({ length: vides }, (_, i) => (
            <tr key={i} className="h-[8.5mm]">
              <td className={`${CELLULE} text-center`}>{i + 1}</td>
              {[0, 1, 2, 3].map((c) => (
                <td key={c} className={CELLULE} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {b?.motif && <p className="mt-[4mm] whitespace-pre-line text-[9pt]">Observation : {b.motif}</p>}
      {b && (
        <p className="mt-[4mm] border border-black/40 px-[2mm] py-[2mm] text-[9pt]">
          <span className="font-bold">{LIBELLE_STATUT[b.statut]}</span>
          {b.decideLe && ` par ${b.decidePar ?? "un compte supprimé"} le ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" }).format(b.decideLe)}`}
          {b.decisionNote && ` : ${b.decisionNote}`}
        </p>
      )}
      <GrilleVisas cases={cases} hauteur="26mm" className="mt-[6mm]" />
    </FeuilleA4>
  );
}
