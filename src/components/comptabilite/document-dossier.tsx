import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { Droit } from "@/lib/droits/catalogue";
import type { IdentiteEntreprise } from "@/lib/identite";
import { fmt, fmtDateIso } from "@/lib/format";
import { formaterValeur, totaux, type ResultatRapport, type TypeColonne } from "@/lib/rapports/types";
import type { DossierMensuel } from "@/modules/comptabilite/dossier";
import { NUMERO_NOTE, SECTIONS_DOSSIER, TITRE_NOTE, chiffresCles, sectionOuverte } from "@/modules/comptabilite/dossier-regles";
import { libelleMois } from "@/modules/paie/calcul";

const A_DROITE: readonly TypeColonne[] = ["montant", "entier", "quantite", "taux_bp"];
const CELLULE = "border border-black/30 px-[1.4mm] py-[1mm] align-top";

function Etat({ resultat }: { resultat: ResultatRapport }) {
  if (resultat.lignes.length === 0) return <p className="text-[9pt] text-black/60">Rien à signaler sur ce mois.</p>;
  const sommes = totaux(resultat);
  const cote = (type: TypeColonne) => (A_DROITE.includes(type) ? "text-right tabular-nums whitespace-nowrap" : "text-left");
  // Un état large se lit encore sur la feuille couchée, en plus petit.
  const corps = resultat.colonnes.length > 9 ? "text-[6.6pt]" : "text-[8pt]";
  return (
    <>
      <table className={`w-full border-collapse ${corps}`}>
        <thead>
          <tr className="bg-black/[0.05]">
            {resultat.colonnes.map((c) => (
              <th key={c.cle} className={`${CELLULE} ${A_DROITE.includes(c.type) ? "text-right" : "text-left"} font-semibold`}>
                {c.libelle}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {resultat.lignes.map((l, i) => (
            <tr key={i} className="[break-inside:avoid]">
              {resultat.colonnes.map((c) => (
                <td key={c.cle} className={`${CELLULE} ${cote(c.type)}`}>
                  {formaterValeur(l[c.cle] ?? null, c.type)}
                </td>
              ))}
            </tr>
          ))}
          {Object.keys(sommes).length > 0 && (
            <tr className="bg-black/[0.05] font-bold [break-inside:avoid]">
              {resultat.colonnes.map((c, i) => (
                <td key={c.cle} className={`${CELLULE} ${cote(c.type)}`}>
                  {c.cle in sommes ? formaterValeur(sommes[c.cle], c.type) : i === 0 ? "Total" : ""}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
      {resultat.note && <p className="mt-[1mm] text-[7pt] italic text-black/60">{resultat.note}</p>}
    </>
  );
}

/** Le dossier mensuel sur papier à en-tête, couché : neuf pièces et les visas. */
export function DocumentDossier({ identite, dossier, droits }: { identite: IdentiteEntreprise; dossier: DossierMensuel; droits: ReadonlySet<Droit> }) {
  const etats = new Map(dossier.contenu.map((e) => [e.cle, e]));
  const titre = "mb-[1.5mm] mt-[5mm] text-[10pt] font-bold uppercase tracking-wide [break-after:avoid]";
  const couleur = { color: identite.couleur };
  return (
    <FeuilleA4 paysage entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Dossier financier mensuel</p>
        <p className="text-[10pt] font-semibold">{libelleMois(dossier.mois)}</p>
        <p className="text-[9pt]">
          {dossier.transmisLe
            ? `Transmis à la direction le ${fmtDateIso(dossier.transmisLe.toISOString().slice(0, 10))}${dossier.transmisPar ? ` par ${dossier.transmisPar}` : ""}`
            : "Projet, non transmis"}
        </p>
      </TitreDocument>

      <table className="mt-[4mm] w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          <tr>
            {chiffresCles(dossier.contenu).map((c) => (
              <td key={c.libelle} className={CELLULE}>
                <span className="block text-[7.5pt] text-black/60">{c.libelle}</span>
                <span className="font-bold tabular-nums">{fmt(c.montant)} F</span>
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      {SECTIONS_DOSSIER.map((s) => (
        <section key={s.numero}>
          <p className={titre} style={couleur}>
            {s.numero}. {s.titre}
          </p>
          {s.rapports.map((cle) => {
            const etat = etats.get(cle);
            return (
              <div key={cle} className="mb-[2mm]">
                {s.rapports.length > 1 && <p className="mb-[1mm] text-[8.5pt] font-semibold">{etat?.titre}</p>}
                {!sectionOuverte(s, droits) ? (
                  <p className="text-[9pt] text-black/60">État non ouvert à la personne qui imprime.</p>
                ) : etat?.resultat ? (
                  <Etat resultat={etat.resultat} />
                ) : (
                  <p className="text-[9pt]">Cet état n&apos;a pas pu être calculé.</p>
                )}
              </div>
            );
          })}
        </section>
      ))}

      <p className={titre} style={couleur}>
        {NUMERO_NOTE}. {TITRE_NOTE}
      </p>
      <p className="whitespace-pre-line text-[9.5pt] leading-relaxed">{dossier.note || "Pas encore rédigée."}</p>

      <div className="mt-[8mm] grid grid-cols-2 gap-[10mm] text-[9pt] [break-inside:avoid]">
        {["Le service comptable", "La direction"].map((v) => (
          <div key={v} className="h-[26mm] border border-black/40 p-[2mm] font-semibold">
            {v}
            <span className="block text-[7.5pt] font-medium text-black/60">Date et signature</span>
          </div>
        ))}
      </div>
    </FeuilleA4>
  );
}
