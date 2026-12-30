import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmt, fmtEntier, fmtPeriode } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import type { Missionnaire, OrdreMission } from "@/modules/ordres-mission/ordres";
import { STATUTS_ORDRE, TRANSPORTS, joursMission, type StatutOrdre } from "@/modules/ordres-mission/regles";

const TON_STATUT: Record<StatutOrdre, TonPastille> = { brouillon: "neutre", soumis: "alerte", revise: "alerte", valide: "marque", regle: "valide", a_corriger: "danger", rejete: "danger", annule: "neutre" };

export function StatutDeLOrdre({ statut }: { statut: StatutOrdre }) {
  return <Pastille ton={TON_STATUT[statut]}>{STATUTS_ORDRE[statut]}</Pastille>;
}

function Ligne({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 px-4 py-2.5 text-sm sm:grid-cols-[12rem_1fr] sm:gap-4">
      <dt className="text-[var(--encre-faible)]">{libelle}</dt>
      <dd className="min-w-0 whitespace-pre-line">{children}</dd>
    </div>
  );
}

/** L'ordre en lecture : la mission, qui part, et ce qu'elle coûte. */
export function DetailOrdre({ ordre: o, missionnaires }: { ordre: OrdreMission; missionnaires: readonly Missionnaire[] }) {
  const jours = joursMission(o.depart, o.retour);
  const cadre = "divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm";
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section>
        <h2 className="mb-2 text-base font-semibold">La mission</h2>
        <dl className={cadre}>
          <Ligne libelle="Objet">
            <span translate="no">{o.objet}</span>
          </Ligne>
          <Ligne libelle="Destination">
            <span translate="no">{o.destination}</span>
          </Ligne>
          <Ligne libelle="Dates">
            <span className="chiffres">{fmtPeriode(o.depart, o.retour)}</span> · {fmtEntier(jours)} {jours > 1 ? "jours" : "jour"}
          </Ligne>
          <Ligne libelle="Transport">
            {TRANSPORTS[o.transport]}
            {o.transportPrecision && <span translate="no"> · {o.transportPrecision}</span>}
          </Ligne>
          {o.hebergement && (
            <Ligne libelle="Hébergement">
              <span translate="no">{o.hebergement}</span>
            </Ligne>
          )}
          {o.instructions && (
            <Ligne libelle="Instructions">
              <span translate="no">{o.instructions}</span>
            </Ligne>
          )}
          <Ligne libelle="Missionnaires">
            {missionnaires.map((m, i) => (
              <span key={m.employeeId} className="block">
                <span translate="no">
                  {m.nom}
                  {m.fonction && `, ${m.fonction}`}
                </span>
                {i === 0 && missionnaires.length > 1 && <span className="text-xs text-[var(--encre-faible)]"> (chef de mission)</span>}
              </span>
            ))}
          </Ligne>
        </dl>
      </section>
      <section>
        <h2 className="mb-2 text-base font-semibold">Ce qu&apos;elle coûte</h2>
        <ul className={cadre}>
          {o.montantJournalier !== null && (
            <Montant titre="Perdiem" detail={`${o.baremeLibelle} : ${fmt(o.montantJournalier)} ${symboleCourt()} × ${jours} j × ${missionnaires.length} pers.`} montant={o.totalPerdiem} />
          )}
          {o.frais.map((f, i) => (
            <Montant key={i} titre={f.libelle} montant={f.montant} />
          ))}
          <li className="flex items-center justify-between gap-4 bg-[var(--surface-creuse)] px-4 py-3 text-sm font-semibold">
            <span>Total</span>
            <span className="chiffres text-base">
              {fmt(o.total)} {symboleCourt()}
            </span>
          </li>
        </ul>
      </section>
    </div>
  );
}

function Montant({ titre, detail, montant }: { titre: string; detail?: string; montant: number }) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
      <span className="min-w-0">
        <span className="block">{titre}</span>
        {detail && <span className="chiffres block text-xs text-[var(--encre-faible)]">{detail}</span>}
      </span>
      <span className="chiffres shrink-0 font-semibold">
        {fmt(montant)} {symboleCourt()}
      </span>
    </li>
  );
}
