import type { Metadata } from "next";
import Link from "next/link";

import { Portrait } from "@/components/personnes/photo";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { reglages } from "@/lib/reglages";
import { construireArbre, enRetrait, profondeur, separerIsoles, type Noeud } from "@/modules/personnes/organigramme";
import { personnesOrganigramme } from "@/modules/personnes/organigramme-donnees";

export const metadata: Metadata = { title: "Organigramme" };

type Personne = Awaited<ReturnType<typeof personnesOrganigramme>>[number];

/**
 * Le dessin de l'arbre : chaque collaborateur sous son supérieur direct,
 * reliés par des traits. Feuilles CSS locales plutôt que des dizaines de
 * classes de pseudo-éléments.
 */
const STYLE = `
.organigramme ul { display: flex; justify-content: center; padding-top: 20px; position: relative; }
.organigramme li { display: flex; flex-direction: column; align-items: center; position: relative; padding: 20px 6px 0; }
.organigramme li::before, .organigramme li::after { content: ""; position: absolute; top: 0; right: 50%; width: 50%; height: 20px; border-top: 1.5px solid var(--filet-fort, #cbd5e1); }
.organigramme li::after { right: auto; left: 50%; border-left: 1.5px solid var(--filet-fort, #cbd5e1); }
.organigramme li:only-child::before, .organigramme li:only-child::after { border-top: 0; }
.organigramme li:only-child { padding-top: 20px; }
.organigramme li:first-child::before, .organigramme li:last-child::after { border: 0 none; }
.organigramme li:last-child::before { border-right: 1.5px solid var(--filet-fort, #cbd5e1); border-radius: 0 6px 0 0; }
.organigramme li:first-child::after { border-radius: 6px 0 0 0; }
.organigramme ul ul::before { content: ""; position: absolute; top: 0; left: 50%; height: 20px; border-left: 1.5px solid var(--filet-fort, #cbd5e1); }
.organigramme > ul { padding-top: 0; }
.organigramme > ul > li { padding-top: 0; }
.organigramme > ul > li:nth-child(n)::before, .organigramme > ul > li:nth-child(n)::after { border: 0 none; }
.organigramme { --case: 12rem; }
.organigramme li > a { min-height: var(--case); }
/* Un rang plus bas : une case, plus les deux traits de 20 px qui la relient à la suivante. */
.organigramme li > .rang { height: calc(var(--case) + 40px); border-left: 1.5px solid var(--filet-fort, #cbd5e1); }
.organigramme li:last-child > .rang { transform: translateX(-0.75px); }
@media print { .organigramme { zoom: 0.58; } }
`;

function Carte({ noeud }: { noeud: Noeud<Personne> }) {
  const p = noeud.personne;
  return (
    <Link
      href={`/rh/salaries/${p.id}`}
      className="flex w-44 flex-col items-center gap-1.5 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-3 py-3 text-center transition hover:-translate-y-px hover:border-marque-300 hover:shadow-sm print:break-inside-avoid"
    >
      <Portrait photo={p.photo} nom={p.nom} />
      <span className="text-sm font-semibold leading-tight">{p.nom}</span>
      <span className="text-xs leading-tight text-[var(--encre-douce)]">{p.poste}</span>
      {p.service && <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--encre-faible)]">{p.service}</span>}
      {noeud.equipe > 0 && <span className="chiffres text-[11px] font-semibold text-marque-600">{noeud.equipe} sous sa responsabilité</span>}
    </Link>
  );
}

/** `sous` : les subordonnés d'une même personne ; ceux qui n'encadrent pas descendent d'un rang. */
function Branche({ noeuds, sous = false }: { noeuds: Noeud<Personne>[]; sous?: boolean }) {
  const bas = sous ? enRetrait(noeuds) : new Set<string>();
  return (
    <ul>
      {noeuds.map((n) => (
        <li key={n.personne.id}>
          {bas.has(n.personne.id) && <span aria-hidden className="rang" />}
          <Carte noeud={n} />
          {n.enfants.length > 0 && <Branche noeuds={n.enfants} sous />}
        </li>
      ))}
    </ul>
  );
}

/**
 * Organigramme graphique : l'arbre des collaborateurs en poste, tiré du
 * supérieur hiérarchique renseigné sur chaque fiche. Filtre par service.
 * Qui n'encadre personne se dessine sous la ligne des responsables.
 * Vue entière : l'organe au-dessus du dirigeant (Entreprise › Application) en
 * tête, et ceux qui restent à rattacher rangés à part.
 * Ouvert à qui consulte le Personnel (le layout le vérifie) : nom, poste,
 * service et photo, rien de personnel.
 */
export default async function PageOrganigramme({ searchParams }: PageProps<"/rh/organigramme">) {
  const session = await exigerEntreprise();
  const { service } = await searchParams;
  const choisi = typeof service === "string" && service ? service : null;
  const personnes = await personnesOrganigramme(session.organizationId);
  const services = [...new Set(personnes.map((p) => p.service).filter((s): s is string => Boolean(s)))].sort((a, b) => a.localeCompare(b, "fr"));
  const retenues = choisi ? personnes.filter((p) => p.service === choisi) : personnes;
  const arbre = construireArbre(retenues);
  const { tetes, isoles } = choisi ? { tetes: arbre, isoles: [] } : separerIsoles(arbre);
  const organe = choisi ? "" : reglages().organe;
  const sansSuperieur = personnes.filter((p) => !p.superieurId).length;

  return (
    <>
      <EnTetePage
        titre="Organigramme"
        sousTitre={personnes.length === 0 ? "Aucun collaborateur en poste" : `${retenues.length} collaborateurs · ${profondeur(arbre)} niveaux hiérarchiques`}
        actions={<BoutonImprimer />}
      />

      {services.length > 1 && (
        <nav aria-label="Filtrer par service" className="mb-4 flex flex-wrap gap-2 print:hidden">
          <Link href="/rh/organigramme" className={`rounded-full border px-3 py-1 text-sm ${!choisi ? "border-nuit bg-nuit text-white" : "border-[var(--filet)] hover:border-marque-300"}`}>
            Toute l&apos;entreprise
          </Link>
          {services.map((s) => (
            <Link
              key={s}
              href={`/rh/organigramme?service=${encodeURIComponent(s)}`}
              className={`rounded-full border px-3 py-1 text-sm ${choisi === s ? "border-nuit bg-nuit text-white" : "border-[var(--filet)] hover:border-marque-300"}`}
            >
              {s}
            </Link>
          ))}
        </nav>
      )}

      {personnes.length > 1 && sansSuperieur > 1 && (
        <p className="mb-4 rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--encre-douce)] print:hidden">
          <span className="chiffres font-semibold text-alerte-600">{sansSuperieur}</span> collaborateurs n&apos;ont pas de supérieur hiérarchique renseigné : ils s&apos;affichent en tête ou « À rattacher ». Renseignez-le sur leur fiche (section « État professionnel ») pour compléter l&apos;arbre.
        </p>
      )}

      {arbre.length === 0 ? (
        <EtatVide titre="Organigramme vide" message="L'organigramme se dessine à partir des collaborateurs en poste et de leur supérieur hiérarchique." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--filet)] bg-[var(--fond)] p-4 sm:p-6 print:overflow-visible print:border-0 print:p-0">
          <style>{STYLE}</style>
          <div className="organigramme w-max min-w-full">
            {organe ? (
              <ul>
                <li>
                  <p translate="no" className="rounded-2xl bg-nuit px-6 py-3 text-center text-sm font-semibold text-white print:border print:border-[var(--filet-fort,#cbd5e1)]">
                    {organe}
                  </p>
                  <Branche noeuds={tetes} />
                </li>
              </ul>
            ) : (
              <Branche noeuds={tetes} />
            )}
          </div>
        </div>
      )}

      {isoles.length > 0 && (
        <section aria-labelledby="a-rattacher" className="mt-6 print:hidden">
          <h2 id="a-rattacher" className="mb-3 text-sm font-semibold">
            À rattacher
          </h2>
          <div className="flex flex-wrap gap-3">
            {isoles.map((n) => (
              <Carte key={n.personne.id} noeud={n} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
