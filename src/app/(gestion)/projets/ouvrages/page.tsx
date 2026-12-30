import type { Metadata } from "next";

import { BasculerOuvrage, ChargerDepart, FormulaireOuvrage, type OuvrageAffiche } from "@/components/projets/dqe";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtTauxBp } from "@/lib/format";
import { listerOuvrages } from "@/modules/projets/dqe";
import { CLES_LOTS, LOTS, UNITES, debourseTotal, tauxMargeBp, type Lot, type Unite } from "@/modules/projets/dqe-regles";
import { prixDepartDisponibles } from "@/modules/projets/generateur-regles";

export const metadata: Metadata = { title: "Bibliothèque d'ouvrages" };

/**
 * Bibliothèque d'ouvrages : les prix unitaires réutilisables des DQE, rangés
 * par lot, avec leur déboursé sec et la marge que porte le prix retenu.
 */
export default async function PageOuvrages({ searchParams }: PageProps<"/projets/ouvrages">) {
  const session = await exigerEntreprise();
  const { q, inactifs } = await searchParams;
  const [tous, gerer] = await Promise.all([listerOuvrages(session.organizationId), peut("projet.ouvrages.gerer")]);
  const filtre = typeof q === "string" ? q.trim().toLowerCase() : "";
  const voirInactifs = inactifs === "1";
  const liste: OuvrageAffiche[] = tous
    .filter((o) => voirInactifs || o.actif)
    .filter((o) => !filtre || `${o.code} ${o.designation}`.toLowerCase().includes(filtre))
    .map((o) => ({ ...o, lot: o.lot as Lot, unite: o.unite as Unite }));
  const inactifsNb = tous.filter((o) => !o.actif).length;

  return (
    <>
      <EnTetePage
        titre="Bibliothèque d'ouvrages"
        sousTitre="Les prix unitaires de l'entreprise, avec leur déboursé sec : chaque DQE les reprend en un clic."
        actions={
          gerer ? (
            <>
              {prixDepartDisponibles() && <ChargerDepart />}
              <FormulaireOuvrage />
            </>
          ) : undefined
        }
      />
      <form className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <input
          name="q"
          defaultValue={filtre}
          placeholder="Chercher un code ou une désignation"
          className="h-cible w-72 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-3 text-sm outline-none focus:border-marque-500"
        />
        {inactifsNb > 0 && (
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" name="inactifs" value="1" defaultChecked={voirInactifs} /> Voir les {inactifsNb} désactivés
          </label>
        )}
        <button type="submit" className="h-cible rounded-lg border border-[var(--filet)] px-3 font-semibold hover:bg-[var(--surface-creuse)]">
          Filtrer
        </button>
      </form>

      {liste.length === 0 ? (
        <EtatVide
          titre={tous.length === 0 ? "La bibliothèque est vide" : "Aucun ouvrage ne répond"}
          message={
            tous.length === 0
              ? "Ajoutez vos ouvrages courants — béton armé, maçonnerie d'agglos, enduits, carrelage… — avec leur déboursé sec : vos DQE se composeront en quelques clics."
              : "Changez la recherche ou affichez les ouvrages désactivés."
          }
          actions={gerer && tous.length === 0 ? <FormulaireOuvrage /> : undefined}
        />
      ) : (
        CLES_LOTS.filter((l) => liste.some((o) => o.lot === l)).map((lot) => (
          <section key={lot} className="mb-6">
            <h2 className="mb-2 text-sm font-semibold">{LOTS[lot]}</h2>
            <Tableau>
              <thead>
                <tr>
                  <Th>Code</Th>
                  <Th>Désignation</Th>
                  <Th>Unité</Th>
                  <Th aligne="droite">Déboursé sec</Th>
                  <Th aligne="droite">Coef.</Th>
                  <Th aligne="droite">Prix unitaire HT</Th>
                  <Th aligne="droite">Marge</Th>
                  {gerer && <Th aligne="droite"> </Th>}
                </tr>
              </thead>
              <tbody>
                {liste
                  .filter((o) => o.lot === lot)
                  .map((o) => {
                    const ds = debourseTotal(o);
                    const marge = ds > 0 ? tauxMargeBp(o.prixUnitaire, ds) : null;
                    return (
                      <tr key={o.id} className={o.actif ? "" : "opacity-60"}>
                        <Td chiffres fort>
                          {o.code}
                        </Td>
                        <Td>
                          {o.designation}
                          {!o.actif && (
                            <span className="ml-2">
                              <Pastille>Désactivé</Pastille>
                            </span>
                          )}
                        </Td>
                        <Td>{UNITES[o.unite]}</Td>
                        <Td aligne="droite" chiffres>
                          {ds > 0 ? fmt(ds) : "—"}
                        </Td>
                        <Td aligne="droite" chiffres>
                          {(o.coefficientBp / 10_000).toFixed(2).replace(".", ",")}
                        </Td>
                        <Td aligne="droite" chiffres fort>
                          {fmt(o.prixUnitaire)}
                        </Td>
                        <Td aligne="droite" chiffres>
                          {marge === null ? "—" : <span className={marge < 0 ? "text-danger-600" : ""}>{fmtTauxBp(marge)}</span>}
                        </Td>
                        {gerer && (
                          <Td aligne="droite">
                            <span className="inline-flex items-center gap-1.5">
                              <FormulaireOuvrage ouvrage={o} />
                              <BasculerOuvrage id={o.id} actif={o.actif} />
                            </span>
                          </Td>
                        )}
                      </tr>
                    );
                  })}
              </tbody>
            </Tableau>
          </section>
        ))
      )}
    </>
  );
}
