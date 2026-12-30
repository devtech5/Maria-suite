import Link from "next/link";

import { CarteIndicateur } from "@/components/ui/primitives";
import { fmt, fmtTauxBp } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { budgetChantier } from "@/modules/projets/budget";
import { alertesChantier } from "@/modules/projets/budget-regles";
import { prixDepartDisponibles } from "@/modules/projets/generateur-regles";

/**
 * Tableau de bord du chantier, en tête de la fiche : marché et avancement,
 * trésorerie du chantier (encaissé − payé), budget du DQE consommé, et les
 * alertes qui demandent une décision. Sans DQE ni situation, il dit
 * comment le remplir.
 */
export async function SectionTableauChantier({
  organizationId,
  projetId,
  encaisseTtc,
  payeTtc,
  engageTtc,
  budgetProjet,
  factureHt,
}: {
  organizationId: string;
  projetId: string;
  encaisseTtc: number;
  payeTtc: number;
  engageTtc: number;
  budgetProjet: number | null;
  factureHt: number;
}) {
  const b = await budgetChantier(organizationId, projetId);
  if (b.dqe.postes.length === 0 && b.situation === null) {
    return (
      <section className="mb-6 rounded-xl border border-dashed border-[var(--filet)] p-4">
        <h2 className="text-sm font-semibold">Tableau de bord du chantier</h2>
        <p className="mt-1 text-sm text-[var(--encre-douce)]">
          Il se remplit dès que le chantier a un DQE : budget par poste, reste à dépenser, trésorerie et alertes.
        </p>
        <p className="mt-3 flex flex-wrap gap-4 text-sm">
          {prixDepartDisponibles() && (
            <Link href={`/projets/generateur?projet=${projetId}`} className="font-semibold text-marque-600 hover:underline">
              Générer un DQE de départ →
            </Link>
          )}
          <Link href={`/projets/${projetId}/dqe`} className="font-semibold text-marque-600 hover:underline">
            Saisir le DQE →
          </Link>
        </p>
      </section>
    );
  }
  const tresorerie = encaisseTtc - payeTtc;
  const alertes = alertesChantier(
    {
      marcheHt: b.marcheHt,
      avancementBp: b.situation?.avancementBp ?? null,
      situeHt: b.situation?.cumulHt ?? 0,
      factureHt,
      encaisseTtc,
      payeTtc,
      budgetProjet,
      engageTtc,
    },
    b.suivi,
  );
  const t = b.suivi.totaux;
  return (
    <section className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Tableau de bord du chantier</h2>
        <span className="flex gap-3 text-sm">
          <Link href={`/projets/${projetId}/budget`} className="font-semibold text-marque-600 hover:underline">
            Budget par poste →
          </Link>
          <Link href={`/projets/${projetId}/dqe`} className="font-semibold text-marque-600 hover:underline">
            DQE →
          </Link>
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CarteIndicateur
          libelle="Marché HT"
          valeur={b.marcheHt === null ? "—" : fmt(b.marcheHt)}
          unite={b.marcheHt === null ? undefined : symboleCourt()}
          precision={b.situation ? `Situé ${fmt(b.situation.cumulHt)} ${symboleCourt()} (${b.situation.numero})` : "Aucune situation établie"}
        />
        <CarteIndicateur
          libelle="Marché situé"
          valeur={b.situation ? fmtTauxBp(b.situation.avancementBp) : "—"}
          precision={t.consommationBp === null ? "Budget DQE non chiffré" : `Budget consommé ${fmtTauxBp(t.consommationBp)}`}
          ton={t.consommationBp !== null && b.situation && t.consommationBp - b.situation.avancementBp > 1_500 ? "alerte" : "neutre"}
        />
        <CarteIndicateur
          libelle="Trésorerie du chantier"
          valeur={`${tresorerie < 0 ? "− " : ""}${fmt(Math.abs(tresorerie))}`}
          unite={symboleCourt()}
          ton={tresorerie < 0 ? "danger" : "valide"}
          precision={`Encaissé ${fmt(encaisseTtc)} − payé ${fmt(payeTtc)} (TTC)`}
        />
        <CarteIndicateur
          libelle="Reste à dépenser (DQE)"
          valeur={t.budget > 0 ? fmt(t.reste) : "—"}
          unite={t.budget > 0 ? `${symboleCourt()} HT` : undefined}
          ton={t.reste < 0 ? "danger" : "neutre"}
          precision={t.budget > 0 ? `sur ${fmt(t.budget)} ${symboleCourt()} de déboursé` : "Saisissez le déboursé des postes"}
        />
      </div>
      {alertes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {alertes.map((a) => (
            <li
              key={a.texte}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${a.ton === "danger" ? "bg-danger-50 text-danger-600" : "bg-alerte-50 text-alerte-600"}`}
            >
              {a.texte}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
