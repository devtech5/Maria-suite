import Link from "next/link";

import { AnnulerSituation, ConditionsMarche, FacturerSituation, NouvelleSituation } from "@/components/projets/situations";
import { Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso, fmtTauxBp } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { facturesDesSituations } from "@/modules/facturation/situations";
import { conditionsDe, listerSituations, situationDe } from "@/modules/projets/situations";
import { CUMUL_NUL } from "@/modules/projets/situations-regles";
import { nomTaxe } from "@/lib/pays";

/**
 * Situations de travaux d'un projet : les conditions du marché, puis la
 * suite des situations numérotées. Seule la dernière s'annule.
 */
export async function SectionSituations({
  organizationId,
  projetId,
  gerer,
  facturer,
  annule,
}: {
  organizationId: string;
  projetId: string;
  gerer: boolean;
  /** Droit d'établir les pièces commerciales : facture une situation. */
  facturer: boolean;
  annule: boolean;
}) {
  const [etat, situations, factures] = await Promise.all([
    conditionsDe(organizationId, projetId),
    listerSituations(organizationId, projetId),
    facturesDesSituations(organizationId, projetId),
  ]);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const actives = situations.filter((s) => !s.annulee);
  const derniere = actives.at(-1) ?? null;
  const precedent = derniere ? ((await situationDe(organizationId, derniere.id))?.decompte.cumul ?? CUMUL_NUL) : CUMUL_NUL;
  const c = etat.conditions;
  // Rien à montrer à qui ne peut pas agir : pas de marché, pas de section.
  if (!c && situations.length === 0 && !gerer) return null;
  const solde = c !== null && precedent.travauxHt >= c.montantMarcheHt;

  return (
    <section className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Situations de travaux ({actives.length})</h2>
        {gerer && !annule && (
          <div className="flex flex-wrap items-center gap-2">
            {!etat.figees && <ConditionsMarche projetId={projetId} proposees={etat.proposees} existe={c !== null} />}
            {c && !solde && (
              <NouvelleSituation
                projetId={projetId}
                conditions={c}
                precedent={precedent}
                rang={(derniere?.rang ?? 0) + 1}
                aujourdhui={aujourdhui}
              />
            )}
          </div>
        )}
      </div>

      {c ? (
        <p className="mb-2 text-xs text-[var(--encre-faible)]">
          Marché {fmt(c.montantMarcheHt)} {symboleCourt()} HT · retenue de garantie {fmtTauxBp(c.tauxRetenueBp)} · {nomTaxe()} {fmtTauxBp(c.tauxTvaBp)}
          {c.avanceDemarrage > 0 &&
            ` · avance de démarrage ${fmt(c.avanceDemarrage)} ${symboleCourt()} HT, remboursée de ${fmtTauxBp(c.remboursementDebutBp)} à ${fmtTauxBp(c.remboursementFinBp)} du marché`}
          {etat.figees && " · conditions figées"}
        </p>
      ) : (
        <p className="text-sm text-[var(--encre-faible)]">
          Fixez les conditions du marché (montant HT, retenue de garantie, avance, TVA) pour établir les situations de travaux.
        </p>
      )}

      {situations.length > 0 && (
        <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
          {situations.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
              <Link href={`/projets/${projetId}/situations/${s.id}`} className="chiffres w-36 shrink-0 font-semibold text-marque-600 hover:underline">
                {s.numero}
              </Link>
              <span className="w-28 shrink-0">n° {s.rang}</span>
              <span className="w-28 shrink-0 text-[var(--encre-douce)]">au {fmtDateIso(s.arreteeAu)}</span>
              <span className="chiffres min-w-0 flex-1 text-[var(--encre-douce)]">
                cumul {fmt(s.cumulTravauxHt)} {symboleCourt()} HT · {fmtTauxBp(s.avancementBp)}
              </span>
              <span className="chiffres font-semibold">{fmt(s.netAPayer)} {symboleCourt()}</span>
              {!s.annulee && <EtatFacture facture={factures.get(s.id) ?? null} />}
              {!s.annulee && !factures.has(s.id) && facturer && (
                <FacturerSituation situationId={s.id} numero={s.numero} netAPayer={s.netAPayer} aujourdhui={aujourdhui} />
              )}
              {s.annulee ? (
                <Pastille ton="danger">Annulée</Pastille>
              ) : (
                gerer && s.id === derniere?.id && !factures.has(s.id) && <AnnulerSituation projetId={projetId} situationId={s.id} numero={s.numero} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Facture d'une situation et son encaissement : à facturer, à encaisser, en partie réglée, soldée. */
function EtatFacture({ facture }: { facture: { numero: string | null; netAPayer: number; regle: number } | null }) {
  if (!facture) return <Pastille ton="alerte">À facturer</Pastille>;
  const reste = Math.max(0, facture.netAPayer - facture.regle);
  const lien = (
    <Link href={`/commercial/factures?q=${encodeURIComponent(facture.numero ?? "")}`} className="chiffres text-xs font-semibold text-marque-600 hover:underline">
      {facture.numero}
    </Link>
  );
  return (
    <span className="inline-flex items-center gap-2">
      {lien}
      {reste === 0 ? (
        <Pastille ton="valide">Soldée</Pastille>
      ) : facture.regle > 0 ? (
        <Pastille ton="alerte">Reste {fmt(reste)} {symboleCourt()}</Pastille>
      ) : (
        <Pastille ton="marque">À encaisser</Pastille>
      )}
    </span>
  );
}
