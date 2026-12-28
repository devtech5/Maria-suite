import Link from "next/link";

import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { aujourdhuiLocal, chantiersAvecFiche } from "@/modules/projets/journal";
import { FICHES, LIBELLE_STATUT_JOURNAL, type ModeleFiche } from "@/modules/projets/journal-regles";

const JOUR = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** Choisir son chantier, puis tenir sa fiche du jour : une fiche existe toujours dans un projet. */
export async function ListeFiches({ modele }: { modele: ModeleFiche }) {
  const { titre, segment } = FICHES[modele];
  const session = await exigerEntreprise();
  const chantiers = await chantiersAvecFiche(session.organizationId, modele);
  const aujourdhui = aujourdhuiLocal();

  return (
    <>
      <EnTetePage titre={titre} sousTitre={modele === "suivi" ? "La fiche journalière de suivi des travaux, chantier par chantier" : "Le journal du jour, chantier par chantier"} />
      {chantiers.length === 0 ? (
        <EtatVide titre="Aucun chantier ouvert" message="Créez un projet : ses fiches s'ouvrent aussitôt." />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {chantiers.map((c) => {
            const duJour = c.dernierJour === aujourdhui;
            return (
              <li key={c.id} className="flex flex-col gap-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
                <div>
                  <p className="text-xs text-[var(--encre-faible)]">{c.code}</p>
                  <h2 className="font-semibold">{c.nom}</h2>
                  <p className="mt-1 text-sm text-[var(--encre-douce)]">
                    {c.dernierJour ? `Dernière fiche : ${duJour ? "aujourd'hui" : JOUR.format(new Date(`${c.dernierJour}T00:00:00Z`))}` : "Aucune fiche pour l'instant"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {c.statutDernier && <Pastille ton={c.statutDernier === "valide" ? "valide" : c.statutDernier === "a_reprendre" ? "alerte" : "neutre"}>{LIBELLE_STATUT_JOURNAL[c.statutDernier]}</Pastille>}
                  {c.aValider > 0 && c.statutDernier !== "soumis" && <Pastille ton="marque">{c.aValider} à valider</Pastille>}
                </div>
                <div className="actions-ligne mt-auto flex flex-wrap gap-2">
                  <Link href={`/projets/${c.id}/${segment}`} className="h-cible inline-flex items-center justify-center rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
                    {duJour ? "Ouvrir la fiche du jour" : "Remplir la fiche du jour"}
                  </Link>
                  <Link href={`/imprimer/${segment}-chantier/${c.id}`} className="h-cible inline-flex items-center justify-center rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                    Fiche vierge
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
