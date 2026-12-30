import Link from "next/link";

import { ChoixFichiers } from "@/components/ui/fichiers";
import { FormulaireRepliable } from "@/components/ui/operations";
import { CLASSE_CHAMP, Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { deposerPreuveBon } from "@/modules/archives/actions";
import { NATURES_BON } from "@/modules/tresorerie/calcul";
import type { BonVue } from "@/modules/tresorerie/requetes";

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

const STATUT: Record<BonVue["statut"], { libelle: string; ton: TonPastille }> = {
  demande: { libelle: "À approuver", ton: "alerte" },
  approuve: { libelle: "Approuvé, à décaisser", ton: "marque" },
  rejete: { libelle: "Refusé", ton: "danger" },
  decaisse: { libelle: "Décaissé", ton: "valide" },
  annule: { libelle: "Annulé", ton: "neutre" },
};

/** Où en est la preuve d'un bon décaissé. */
function etatPreuve(b: BonVue): { libelle: string; ton: TonPastille } | null {
  if (b.statut !== "decaisse") return null;
  if (b.preuveAttendue) return { libelle: "Preuve attendue", ton: "alerte" };
  const n = b.preuves + (b.justificatifChemin ? 1 : 0);
  return { libelle: n > 1 ? `${n} preuves` : "Preuve jointe", ton: "valide" };
}

/**
 * Les bons de caisse vus depuis les Archives. Lecture seule : un bon se
 * demande, s'approuve et se décaisse dans la Trésorerie.
 */
export function BonsDuDossier({ bons }: { bons: BonVue[] }) {
  return (
    <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
      {bons.map((b) => {
        const preuve = etatPreuve(b);
        return (
          <li key={b.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="chiffres text-sm font-semibold">{b.numero}</span>
                <span className="text-sm">{NATURES_BON[b.nature].libelle}</span>
                <span className="chiffres text-sm font-bold">{fmt(b.montant)} {symboleCourt()}</span>
                <Pastille ton={STATUT[b.statut].ton}>{STATUT[b.statut].libelle}</Pastille>
                {preuve && <Pastille ton={preuve.ton}>{preuve.libelle}</Pastille>}
              </p>
              <p className="mt-0.5 text-sm text-[var(--encre-douce)]">
                {b.beneficiaire} — {b.motif}
              </p>
              <p className="chiffres mt-0.5 text-xs text-[var(--encre-faible)]">
                {b.caisse} · demandé par {b.demandeur} le {JOUR.format(b.demandeLe)}
                {b.decaisseLe && ` · décaissé le ${JOUR.format(b.decaisseLe)}`}
              </p>
            </div>
            <Link
              href={`/tresorerie/caisse/bons/${b.id}`}
              className="shrink-0 rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)]"
            >
              Afficher le bon
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Dépôt d'une facture ou d'un reçu : on choisit le bon décaissé qu'elle
 * justifie, les bons encore sans preuve en premier.
 */
export function DeposerPreuve({ bons, bonId, libelle = "Déposer une preuve" }: { bons: BonVue[]; bonId?: string; libelle?: string }) {
  const tries = [...bons].sort((a, b) => Number(b.preuveAttendue) - Number(a.preuveAttendue));
  const seul = bonId ? bons.find((b) => b.id === bonId) : undefined;
  return (
    <FormulaireRepliable
      libelle={libelle}
      titre={seul ? `Preuve du bon ${seul.numero}` : "Déposer une facture ou un reçu"}
      action={deposerPreuveBon}
      variante={bonId ? "discret" : "principal"}
    >
      <div className="space-y-3">
        {seul ? (
          <input type="hidden" name="bonId" value={seul.id} />
        ) : (
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Bon de caisse justifié</span>
            <select name="bonId" required defaultValue="" className={CLASSE_CHAMP}>
              <option value="" disabled>
                Choisir le bon décaissé…
              </option>
              {tries.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.numero} · {fmt(b.montant)} {symboleCourt()} · {b.beneficiaire}
                  {b.preuveAttendue ? " · preuve attendue" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <ChoixFichiers libelle="Facture ou reçu (photo ou PDF)" camera requis />
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Description (facultatif)</span>
          <input name="description" maxLength={1000} placeholder="Facture n°, fournisseur…" className={CLASSE_CHAMP} />
        </label>
      </div>
    </FormulaireRepliable>
  );
}
