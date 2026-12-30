import type { Metadata } from "next";
import Link from "next/link";

import { LIEN_SECONDAIRE } from "@/components/magasin/listes";
import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { formaterQuantite } from "@/lib/quantite";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { accesMagasin } from "@/modules/magasin/acces";
import { pretEnRetard } from "@/modules/magasin/regles";
import { materielDehors, nomComplet } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Matériel prêté" };

/** Qui a quoi, depuis quand, et ce qui devrait déjà être rentré. */
export default async function PageMaterielPrete() {
  const a = await accesMagasin();
  const [aujourdhui, prets] = await Promise.all([aujourdhuiPour(a.org), materielDehors(a.org, a.siteIds)]);
  const bons = [...new Set(prets.map((p) => p.bonId))].map((id) => prets.filter((p) => p.bonId === id));
  const noms = new Map(a.sites.map((s) => [s.id, nomComplet(s)]));
  return (
    <>
      <EnTetePage titre="Matériel prêté" sousTitre="Chaque matériel sorti reste ici jusqu'à son retour accepté" />
      {bons.length === 0 ? (
        <EtatVide titre="Tout est rentré" message="Un matériel sorti « à rendre » s'affiche ici, avec la personne qui le détient." />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {bons.map((lignes) => {
            const b = lignes[0];
            const retard = pretEnRetard(b.retourPrevu, aujourdhui);
            return (
              <li key={b.bonId} className="flex flex-col gap-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold">{b.detenteur}</h2>
                    <p className="text-xs text-[var(--encre-faible)]">
                      {noms.get(b.siteId)} · {b.numero} du {fmtDateIso(b.jour)}
                    </p>
                  </div>
                  <Pastille ton={retard ? "danger" : "neutre"}>{b.retourPrevu ? `${retard ? "Attendu depuis le" : "Retour le"} ${fmtDateIso(b.retourPrevu)}` : "Sans date de retour"}</Pastille>
                </div>
                <ul className="space-y-1 text-sm">
                  {lignes.map((l) => (
                    <li key={l.articleId} className="flex justify-between gap-3">
                      <span className="min-w-0">
                        {l.designation}
                        {l.enAttente > 0 && <span className="block text-xs text-alerte-600">Retour de {formaterQuantite(l.enAttente, l.unite)} à accepter</span>}
                      </span>
                      <span className="chiffres shrink-0 font-semibold">{formaterQuantite(l.prete - l.rendu, l.unite)}</span>
                    </li>
                  ))}
                </ul>
                <div className="actions-ligne mt-auto flex flex-wrap gap-2">
                  {lignes.some((l) => l.reste > 0) && (
                    <Link href={`/magasin/bons/nouveau?sens=entree&pret=${b.bonId}`} className={LIEN_SECONDAIRE}>
                      Enregistrer le retour
                    </Link>
                  )}
                  <Link href={`/magasin/bons/${b.bonId}`} className={LIEN_SECONDAIRE}>
                    Voir le bon
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
