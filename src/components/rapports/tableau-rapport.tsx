import { Tableau, Td, Th } from "@/components/ui/primitives";
import { formaterValeur, totaux, type ResultatRapport, type TypeColonne } from "@/lib/rapports/types";

const A_DROITE: readonly TypeColonne[] = ["montant", "entier", "quantite", "taux_bp"];

/** Un rapport en tableau, ses totaux en pied, sa note de lecture dessous. */
export function TableauRapport({ resultat, avecNote = true }: { resultat: ResultatRapport; avecNote?: boolean }) {
  const sommes = totaux(resultat);
  const vide = resultat.lignes.length === 0;
  return (
    <>
      {vide ? (
        <p className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--encre-faible)]">Rien à signaler sur ce mois.</p>
      ) : (
        <Tableau>
          <thead>
            <tr>
              {resultat.colonnes.map((c) => (
                <Th key={c.cle} aligne={A_DROITE.includes(c.type) ? "droite" : "gauche"}>
                  {c.libelle}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {resultat.lignes.map((l, i) => (
              <tr key={i}>
                {resultat.colonnes.map((c) => (
                  <Td key={c.cle} aligne={A_DROITE.includes(c.type) ? "droite" : "gauche"} chiffres={c.type !== "texte"}>
                    {formaterValeur(l[c.cle] ?? null, c.type)}
                  </Td>
                ))}
              </tr>
            ))}
            {Object.keys(sommes).length > 0 && (
              <tr className="bg-[var(--surface-creuse)]">
                {resultat.colonnes.map((c, i) => (
                  <Td key={c.cle} aligne={A_DROITE.includes(c.type) ? "droite" : "gauche"} chiffres={c.type !== "texte"} fort>
                    {c.cle in sommes ? formaterValeur(sommes[c.cle], c.type) : i === 0 ? `Total · ${resultat.lignes.length} ligne${resultat.lignes.length > 1 ? "s" : ""}` : ""}
                  </Td>
                ))}
              </tr>
            )}
          </tbody>
        </Tableau>
      )}
      {avecNote && resultat.note && <p className="mt-1.5 text-xs text-[var(--encre-faible)]">{resultat.note}</p>}
    </>
  );
}
