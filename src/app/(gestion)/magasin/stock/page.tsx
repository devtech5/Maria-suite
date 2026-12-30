import type { Metadata } from "next";

import { Filtres } from "@/components/magasin/filtres";
import { ReglageArticle } from "@/components/magasin/gestes-sites";
import { BoutonsBon, TON_STOCK } from "@/components/magasin/listes";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { formaterQuantite } from "@/lib/quantite";
import { accesMagasin } from "@/modules/magasin/acces";
import { LIBELLE_ETAT_STOCK } from "@/modules/magasin/regles";
import { nomComplet, stockDe } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Stock des chantiers" };

/** Entré, sorti, reste, site par site. Aucun prix. */
export default async function PageStockMagasin({ searchParams }: { searchParams: Promise<{ site?: string; type?: string; etat?: string }> }) {
  const f = await searchParams;
  const a = await accesMagasin();
  const sites = a.sites.filter((s) => (f.site ? s.id === f.site : s.actif));
  const lignes = (await stockDe(a.org, sites)).filter((l) => (f.type ? l.materiel === (f.type === "materiel") : true) && (f.etat === "surveiller" ? l.etat !== "ok" : true));
  return (
    <>
      <EnTetePage titre="Stock des chantiers" sousTitre="Ce que les bons acceptés ont fait entrer et sortir" actions={a.sites.some((s) => s.actif) ? <BoutonsBon site={f.site} /> : undefined} />
      <Filtres
        filtres={[
          { nom: "site", libelle: "Tous les sites", options: a.sites.map((s) => ({ valeur: s.id, libelle: nomComplet(s) })) },
          { nom: "type", libelle: "Matériel et matériaux", options: [{ valeur: "materiau", libelle: "Matériaux" }, { valeur: "materiel", libelle: "Matériel" }] },
          { nom: "etat", libelle: "Tout le stock", options: [{ valeur: "surveiller", libelle: "À surveiller" }] },
        ]}
      />
      {lignes.length === 0 ? (
        <EtatVide titre="Rien en stock" message="Un article apparaît ici dès que son premier bon d'entrée est accepté." />
      ) : (
        <div className="space-y-6">
          {sites.map((s) => {
            const siennes = lignes.filter((l) => l.siteId === s.id);
            if (siennes.length === 0) return null;
            return (
              <section key={s.id}>
                <h2 className="mb-2 text-sm font-bold">{nomComplet(s)}</h2>
                <Tableau>
                  <thead>
                    <tr>
                      <Th>Article</Th>
                      <Th>Nature</Th>
                      <Th aligne="droite">Entré</Th>
                      <Th aligne="droite">Sorti</Th>
                      <Th aligne="droite">Reste</Th>
                      <Th>État</Th>
                      <Th aligne="droite">Alerte</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {siennes.map((l) => (
                      <tr key={l.id}>
                        <Td>
                          <span className="font-medium">{l.designation}</span>
                          <span className="block text-xs text-[var(--encre-faible)]">{[l.reference, l.conditionnement].filter(Boolean).join(" · ")}</span>
                          {/* Au téléphone, les colonnes suivantes sortent de l'écran. */}
                          <span className="chiffres block font-semibold sm:hidden">
                            Reste {formaterQuantite(l.reste, l.unite)}
                            {l.etat !== "ok" && <span className="font-medium text-alerte-600"> · {LIBELLE_ETAT_STOCK[l.etat]}</span>}
                          </span>
                        </Td>
                        <Td>{l.materiel ? "Matériel" : "Matériau"}</Td>
                        <Td aligne="droite" chiffres>{formaterQuantite(l.entre, l.unite)}</Td>
                        <Td aligne="droite" chiffres>{formaterQuantite(l.sorti, l.unite)}</Td>
                        <Td aligne="droite" chiffres fort>{formaterQuantite(l.reste, l.unite)}</Td>
                        <Td>
                          <Pastille ton={TON_STOCK[l.etat]}>{LIBELLE_ETAT_STOCK[l.etat]}</Pastille>
                        </Td>
                        <Td aligne="droite">
                          <ReglageArticle article={{ id: l.id, designation: l.designation, unite: l.unite, materiel: l.materiel, seuil: l.seuil }} />
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Tableau>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
