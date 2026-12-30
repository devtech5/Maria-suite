import type { Metadata } from "next";
import Link from "next/link";

import { AjouterObligation, GestesObligation, TacheComptable } from "@/components/comptabilite/programme";
import { EnTetePage, EtatVide, Pastille, type TonPastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { echeancesFiscales, programmeDu } from "@/modules/comptabilite/programme";
import {
  PERIODICITES,
  PRIORITES_TRIMESTRE,
  SEMAINE_COMPTABLE,
  TACHE_MENSUELLE,
  TACHE_QUOTIDIENNE,
  decaler,
  delaiEnMots,
  etatEcheance,
  lundiDe,
  trimestreDe,
  type EtatEcheance,
} from "@/modules/comptabilite/programme-regles";

export const metadata: Metadata = { title: "Programme comptable" };

const TON: Record<EtatEcheance, TonPastille> = { retard: "danger", proche: "alerte", a_venir: "neutre" };
const LISTE = "divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm";

/** La semaine du comptable et tout ce qui reste à déclarer ou à payer. */
export default async function PageProgramme() {
  const session = await exigerEntreprise();
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const [echeances, faites, droits] = await Promise.all([echeancesFiscales(session.organizationId, aujourdhui), programmeDu(session.organizationId, aujourdhui), droitsActifs()]);
  const gerer = droits.has("comptabilite.ecriture.enregistrer");
  const declarer = droits.has("comptabilite.fiscalite.declarer");
  const lundi = lundiDe(aujourdhui);
  const trimestre = trimestreDe(aujourdhui);
  const etat = (cle: string) => ({ fait: faites.has(cle), par: faites.get(cle) ?? null, gerer });

  return (
    <>
      <EnTetePage titre="Programme comptable" sousTitre={`Trimestre ${trimestre} · ${PRIORITES_TRIMESTRE[trimestre - 1]}`} />

      <section className="mb-7">
        <h2 className="mb-2 text-base font-semibold">
          Semaine du {fmtDateIso(lundi)} au {fmtDateIso(decaler(lundi, 4))}
        </h2>
        <ul className={LISTE}>
          <TacheComptable tache={TACHE_QUOTIDIENNE} quand="Chaque jour" actuel={false} {...etat(TACHE_QUOTIDIENNE.cle)} />
          {SEMAINE_COMPTABLE.map((t) => (
            <TacheComptable key={t.cle} tache={t} quand={t.jour} actuel={decaler(lundi, t.rang - 1) === aujourdhui} {...etat(t.cle)} />
          ))}
          <TacheComptable tache={TACHE_MENSUELLE} quand="Fin de mois" actuel={false} {...etat(TACHE_MENSUELLE.cle)} />
        </ul>
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Échéances fiscales et sociales</h2>
            <p className="mt-0.5 text-sm text-[var(--encre-douce)]">La cloche prévient sept jours avant, puis en cas de retard.</p>
          </div>
          {declarer && <AjouterObligation aujourdhui={aujourdhui} />}
        </div>
        {echeances.length === 0 ? (
          <EtatVide titre="Rien à déclarer ni à payer" message="La TVA, la CNPS et les impôts apparaissent ici dès qu'ils sont dus. Ajoutez les autres obligations : patente, DISA, déclaration de résultat." />
        ) : (
          <ul className={LISTE}>
            {echeances.map((e) => (
              <li key={e.cle} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-semibold">{e.libelle}</p>
                  <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
                    {[e.organisme, `le ${fmtDateIso(e.echeance)}`, e.obligation && PERIODICITES[e.obligation.periodicite].libelle.toLowerCase()].filter(Boolean).join(" · ")}
                  </p>
                  {e.obligation?.notes && <p className="mt-0.5 text-xs text-[var(--encre-faible)]">{e.obligation.notes}</p>}
                </div>
                {e.montant !== null && (
                  <p className="chiffres text-sm font-semibold">
                    {fmt(e.montant)} {symboleCourt()}{e.estime && <span className="block text-right text-xs font-normal text-[var(--encre-faible)]">estimé</span>}
                  </p>
                )}
                <Pastille ton={TON[etatEcheance(e.echeance, aujourdhui)]}>{delaiEnMots(e.echeance, aujourdhui)}</Pastille>
                {e.obligation ? (
                  declarer && <GestesObligation key={e.cle} id={e.obligation.id} echeance={e.echeance} libelle={e.libelle} />
                ) : (
                  <Link href={e.lien} className="inline-flex h-9 items-center rounded-lg border border-[var(--filet)] px-3 text-xs font-semibold hover:bg-[var(--surface-creuse)]">
                    Ouvrir
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
