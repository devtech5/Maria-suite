import type { Metadata } from "next";
import Link from "next/link";

import { Anneau } from "@/components/ui/graphiques";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { definitionDroit } from "@/lib/droits/catalogue";
import { droitsActifs } from "@/lib/droits/garde";
import { fmt, fmtDateIso, fmtEntier } from "@/lib/format";
import { moduleOuvert } from "@/lib/modules/garde";
import { symboleCourt } from "@/lib/reglages";
import { equipeDe } from "@/modules/personnes/equipe";
import { CATEGORIES_VALIDATION, categoriesVisibles, ordonner, recapituler } from "@/modules/validations/regles";
import { etatValidations } from "@/modules/validations/requetes";

export const metadata: Metadata = { title: "Validations" };

/** Couleurs d'état, toujours accompagnées de leur libellé. */
const ATTENTE = "#f2a600";
const VALIDEE = "#008a17";
const REJETEE = "#d64545";

/**
 * Validations : tout ce qui attend une décision, en grille, avec le
 * récapitulatif chiffré en tête. La décision se prend dans le module
 * (« Ouvrir »), où vivent ses contrôles.
 */
export default async function PageValidations() {
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  // Un supérieur décide des congés et permissions de son équipe sans le droit général.
  const siens = droits.has("conges.valider") ? null : (await equipeDe(session.organizationId, session.userId)).fiches;
  const deLEquipe = siens && siens.size > 0;
  const categories = categoriesVisibles(deLEquipe ? [...droits, "conges.valider"] : droits, (d) => moduleOuvert(definitionDroit(d).moduleKey));
  const etats = ordonner(await etatValidations(session.organizationId, categories, 4, deLEquipe ? new Map([["conges", siens], ["permissions", siens]]) : undefined));
  const recap = recapituler(etats);
  const parCle = new Map(CATEGORIES_VALIDATION.map((c) => [c.cle, c]));

  if (categories.length === 0) {
    return (
      <>
        <EnTetePage titre="Validations" />
        <p className="rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--encre-douce)]">
          Aucune validation ne relève de votre rôle. Vos propres demandes se suivent dans leur module.
        </p>
      </>
    );
  }

  const indicateurs = [
    { libelle: "En attente", valeur: recap.enAttente, couleur: ATTENTE, detail: recap.categoriesEnAttente > 0 ? `dans ${recap.categoriesEnAttente} catégorie${recap.categoriesEnAttente > 1 ? "s" : ""}` : "Rien n'attend" },
    { libelle: "Validées ce mois-ci", valeur: recap.valideesDuMois, couleur: VALIDEE, detail: "Approuvées, émises ou envoyées" },
    { libelle: "Rejetées ce mois-ci", valeur: recap.rejeteesDuMois, couleur: REJETEE, detail: "Refusées ou annulées" },
    { libelle: "Taux de validation", valeur: null, couleur: null, detail: "Part des décisions du mois", texte: recap.tauxValidation === null ? "—" : `${recap.tauxValidation} %` },
  ];

  return (
    <>
      <EnTetePage
        titre="Validations"
        sousTitre={recap.enAttente === 0 ? "Aucune demande en attente de votre décision." : `${fmtEntier(recap.enAttente)} demande${recap.enAttente > 1 ? "s" : ""} en attente de votre décision.`}
      />

      {/* ---------------------------------------------------- récapitulatif */}
      <section className="mb-6 grid gap-3 lg:grid-cols-[1fr_minmax(18rem,26rem)]">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {indicateurs.map((i) => (
            <div key={i.libelle} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
              <p className="flex items-center gap-2 text-sm text-[var(--encre-douce)]">
                {i.couleur && <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: i.couleur }} />}
                {i.libelle}
              </p>
              <p className="chiffres mt-2 text-3xl font-bold tracking-tight">{i.texte ?? fmtEntier(i.valeur ?? 0)}</p>
              <p className="mt-1 text-xs text-[var(--encre-faible)]">{i.detail}</p>
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold">Répartition</h2>
          <Anneau
            titre="Demandes en attente, validées et rejetées ce mois-ci"
            unite="demandes"
            couleurs={[ATTENTE, VALIDEE, REJETEE]}
            parts={[
              { libelle: "En attente", valeur: recap.enAttente },
              { libelle: "Validées", valeur: recap.valideesDuMois },
              { libelle: "Rejetées", valeur: recap.rejeteesDuMois },
            ]}
          />
        </div>
      </section>

      {/* ------------------------------------------------------------ grille */}
      <section className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
        {etats.map((e) => {
          const c = parCle.get(e.cle);
          if (!c) return null;
          const decisions = e.valideesDuMois + e.rejeteesDuMois;
          return (
            <article key={e.cle} className="flex flex-col rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
              <header className="flex items-start justify-between gap-3 p-4 pb-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold">{c.titre}</h2>
                  <p className="mt-0.5 text-xs text-[var(--encre-douce)]">{c.description}</p>
                </div>
                <span
                  className={`chiffres flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-sm font-bold ${
                    e.enAttente > 0 ? "bg-alerte-50 text-alerte-600" : "bg-[var(--surface-creuse)] text-[var(--encre-faible)]"
                  }`}
                  title={`${e.enAttente} en attente`}
                >
                  {fmtEntier(e.enAttente)}
                </span>
              </header>

              {/* Barre de proportion : en attente, validées, rejetées. */}
              <div className="px-4">
                <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-[var(--surface-creuse)]" aria-hidden>
                  {e.enAttente > 0 && <span style={{ flex: e.enAttente, background: ATTENTE }} />}
                  {e.valideesDuMois > 0 && <span style={{ flex: e.valideesDuMois, background: VALIDEE }} />}
                  {e.rejeteesDuMois > 0 && <span style={{ flex: e.rejeteesDuMois, background: REJETEE }} />}
                </div>
                <p className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-[var(--encre-faible)]">
                  <span>{fmtEntier(e.enAttente)} en attente</span>
                  <span>{fmtEntier(e.valideesDuMois)} validée{e.valideesDuMois > 1 ? "s" : ""} ce mois</span>
                  {c.rejetees.length > 0 && <span>{fmtEntier(e.rejeteesDuMois)} rejetée{e.rejeteesDuMois > 1 ? "s" : ""}</span>}
                  {decisions === 0 && e.enAttente === 0 && <span>· aucune activité ce mois</span>}
                </p>
              </div>

              <ul className="mt-3 flex-1 divide-y divide-[var(--filet)] border-t border-[var(--filet)]">
                {e.dernieres.length === 0 ? (
                  <li className="px-4 py-3 text-sm text-[var(--encre-faible)]">Rien en attente.</li>
                ) : (
                  e.dernieres.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm">{d.libelle || "—"}</span>
                        <span className="chiffres block text-[11px] text-[var(--encre-faible)]">
                          {d.numero} · {fmtDateIso(d.creeLe)}
                        </span>
                      </span>
                      {d.montant !== null && <span className="chiffres shrink-0 text-sm font-semibold">{fmt(d.montant)} {symboleCourt()}</span>}
                    </li>
                  ))
                )}
              </ul>

              <footer className="flex items-center justify-between border-t border-[var(--filet)] px-4 py-2.5 text-xs">
                <span className="text-[var(--encre-faible)]">{e.enAttente > e.dernieres.length ? `Et ${fmtEntier(e.enAttente - e.dernieres.length)} de plus` : ""}</span>
                <Link href={c.href} className="font-semibold text-marque-600 hover:underline">
                  {e.enAttente > 0 ? "Décider dans le module →" : "Voir le module →"}
                </Link>
              </footer>
            </article>
          );
        })}
      </section>
    </>
  );
}
