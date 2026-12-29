import Link from "next/link";

import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { LIBELLE_AVANCEMENT, LIBELLE_STATUT, avancement, parDepartement, type Avancement, type StatutLigne } from "@/modules/besoins/regles";
import type { BesoinVue } from "@/modules/besoins/requetes";

export const TON_STATUT: Record<StatutLigne, TonPastille> = { a_traiter: "alerte", accepte: "marque", refuse: "danger", fourni: "valide", annule: "neutre" };
export const TON_AVANCEMENT: Record<Avancement, TonPastille> = { en_cours: "alerte", repondu: "valide", annule: "neutre" };

const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Abidjan" });

/** Les formulaires, chacun avec la réponse de chaque département, ligne par ligne. */
export function ListeBesoins({ liste, avecDemandeur = false }: { liste: BesoinVue[]; avecDemandeur?: boolean }) {
  return (
    <div className="space-y-3">
      {liste.map((b) => {
        const etat = avancement(b.lignes);
        return (
          <Link key={b.id} href={`/besoins/${b.id}`} className="block rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm hover:border-marque-400">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--filet)] px-4 py-3">
              <span className="min-w-0">
                <span className="block font-semibold">{b.objet}</span>
                <span className="block text-sm text-[var(--encre-douce)]">
                  <span className="chiffres">{b.numero}</span> · {JOUR.format(b.creeLe)}
                  {avecDemandeur && ` · ${b.demandeurNom}${b.demandeurService ? ` (${b.demandeurService})` : ""}`}
                </span>
              </span>
              <Pastille ton={TON_AVANCEMENT[etat]}>{LIBELLE_AVANCEMENT[etat]}</Pastille>
            </div>
            <div className="divide-y divide-[var(--filet)]">
              {parDepartement(b.lignes).map((g) => (
                <div key={g.serviceId} className="grid gap-x-4 gap-y-1.5 px-4 py-2.5 sm:grid-cols-[14rem_1fr]">
                  <p className="text-sm font-medium text-[var(--encre-douce)]">{g.lignes[0].departement}</p>
                  <ul className="space-y-1.5">
                    {g.lignes.map((l) => (
                      <li key={l.id} className="flex items-start justify-between gap-3 text-sm">
                        <span className="min-w-0">
                          <span className="chiffres font-semibold">{l.quantite} ×</span> {l.designation}
                          {l.statut === "refuse" && l.reponse && <span className="block text-xs text-danger-600">{l.reponse}</span>}
                        </span>
                        <Pastille ton={TON_STATUT[l.statut]}>{LIBELLE_STATUT[l.statut]}</Pastille>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
