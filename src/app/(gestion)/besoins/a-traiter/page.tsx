import type { Metadata } from "next";
import Link from "next/link";

import { LigneATraiter } from "@/components/besoins/gestes-ligne";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesBesoins } from "@/modules/besoins/acces";
import { departementsPossibles, fileDe } from "@/modules/besoins/requetes";

export const metadata: Metadata = { title: "Besoins à traiter" };

const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Abidjan" });

/** La file de mon département : ce qui attend une réponse, puis ce qui reste à remettre. */
export default async function PageATraiter() {
  const a = await accesBesoins();
  const org = a.session.organizationId;
  const [file, departements] = await Promise.all([fileDe(org, a.acteur), departementsPossibles(org)]);
  const mien = a.departements.map((d) => d.libelle).join(", ");
  const parStatut = (statut: "a_traiter" | "accepte") => file.map((b) => ({ ...b, lignes: b.lignes.filter((l) => l.statut === statut) })).filter((b) => b.lignes.length > 0);
  const sections = [
    { titre: "En attente de réponse", liste: parStatut("a_traiter") },
    { titre: "Acceptés, à fournir", liste: parStatut("accepte") },
  ].filter((s) => s.liste.length > 0);

  return (
    <>
      <EnTetePage titre="Besoins à traiter" sousTitre={mien ? `Adressés à : ${mien}` : "Votre fiche au Personnel n'indique aucun département"} />
      {sections.length === 0 && (
        <EtatVide titre="Rien à traiter" message={mien || a.acteur.superviser ? "Les besoins adressés à votre département arriveront ici." : "Demandez aux Ressources humaines de renseigner le service de votre fiche pour recevoir les besoins de votre département."} />
      )}
      {sections.map((s) => (
        <section key={s.titre} className="mb-6">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-[var(--encre-faible)]">{s.titre}</h2>
          <div className="space-y-3">
            {s.liste.map((b) => (
              <article key={b.id} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
                <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-[var(--filet)] px-4 py-3">
                  <p className="min-w-0">
                    <span className="font-semibold">{b.demandeurNom}</span>
                    {b.demandeurService && <span className="text-sm text-[var(--encre-douce)]"> · {b.demandeurService}</span>}
                    <span className="block text-sm text-[var(--encre-douce)]">{b.objet}</span>
                  </p>
                  <Link href={`/besoins/${b.id}`} className="chiffres text-sm font-semibold text-marque-600 hover:underline">
                    {b.numero} · {JOUR.format(b.creeLe)}
                  </Link>
                </header>
                <ul className="divide-y divide-[var(--filet)]">
                  {b.lignes.map((l) => (
                    <LigneATraiter key={l.id} ligne={l} departements={departements} montrerDepartement={!a.acteur.serviceIds.includes(l.serviceId) || a.departements.length > 1} />
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
