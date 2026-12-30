"use client";

import { useState } from "react";

import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantSaisi } from "@/lib/saisie-montant";
import { enregistrerBudget, imputer } from "@/modules/comptabilite/chantiers-actions";
import type { PieceImputable } from "@/modules/comptabilite/chantiers";
import { ORDRE_POSTES, POSTES_COUT, SOURCES_IMPUTABLES, type PosteCout } from "@/modules/comptabilite/chantiers-regles";

const CLASSE_SELECT = "h-9 w-full rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-xs sm:w-60";

/**
 * Choix du chantier et de la nature de coût d'une pièce. Le chantier choisi
 * s'enregistre aussitôt ; la nature proposée vient du compte de charge.
 */
function ImputerPiece({
  source,
  sourceId,
  projetId,
  poste,
  chantiers,
}: {
  source: string;
  sourceId: string;
  projetId: string | null;
  /** Nature retenue ou proposée ; nulle pour un versement client. */
  poste: PosteCout | null;
  chantiers: { id: string; libelle: string }[];
}) {
  const op = useOperation();
  const [chantier, setChantier] = useState(projetId ?? "");
  const [nature, setNature] = useState<string>(poste ?? "");
  const envoyer = (c: string, n: string) => op.lancer(() => imputer(source, sourceId, c, n));
  return (
    <span className="flex flex-col gap-1.5">
      <select
        aria-label="Chantier"
        value={chantier}
        disabled={op.enCours}
        onChange={(e) => {
          setChantier(e.target.value);
          envoyer(e.target.value, nature);
        }}
        className={CLASSE_SELECT}
      >
        <option value="">Aucun chantier</option>
        {chantiers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.libelle}
          </option>
        ))}
      </select>
      {poste !== null && (
        <select
          aria-label="Nature de coût"
          value={nature}
          disabled={op.enCours}
          onChange={(e) => {
            setNature(e.target.value);
            // Sans chantier, la nature attend : elle partira avec lui.
            if (chantier) envoyer(chantier, e.target.value);
          }}
          className={CLASSE_SELECT}
        >
          {ORDRE_POSTES.map((p) => (
            <option key={p} value={p}>
              {POSTES_COUT[p]}
            </option>
          ))}
        </select>
      )}
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}

/**
 * Pièces et leur chantier, en lignes plutôt qu'en tableau : sur téléphone, le
 * choix du chantier passe sous la pièce au lieu de sortir de l'écran.
 */
export function ListePieces({ pieces, chantiers, gerer }: { pieces: PieceImputable[]; chantiers: { id: string; libelle: string }[]; gerer: boolean }) {
  return (
    <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      {pieces.map((p) => (
        <li key={`${p.source}-${p.id}`} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-3">
          <div className="min-w-0 flex-1 basis-60">
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span className="chiffres font-semibold">{p.piece}</span>
              <Pastille>{SOURCES_IMPUTABLES[p.source]}</Pastille>
            </p>
            <p className="mt-0.5 text-sm text-[var(--encre-douce)]">{p.libelle}</p>
            <p className="chiffres mt-1 text-sm">
              <strong>{fmt(p.montant)} {symboleCourt()}</strong>
              <span className="text-[var(--encre-faible)]">
                {p.source === "encaissement" ? "" : " HT"} · {fmtDateIso(p.jour)}
              </span>
            </p>
            {p.parStock && p.projetId !== null && <p className="mt-1 text-xs font-semibold text-alerte-600">Entrée en stock depuis : non comptée, imputez ses sorties.</p>}
          </div>
          <div className="w-full sm:w-auto">
            {p.parStock && p.projetId === null ? (
              <p className="text-xs text-[var(--encre-faible)] sm:max-w-60">Marchandise entrée en stock : imputez ses sorties, au fil de leur utilisation.</p>
            ) : gerer ? (
              <ImputerPiece source={p.source} sourceId={p.id} projetId={p.projetId} poste={p.poste ?? p.suggestion} chantiers={chantiers} />
            ) : (
              <p className="text-sm">
                {chantiers.find((c) => c.id === p.projetId)?.libelle ?? "Sans chantier"}
                {p.poste && <span className="block text-xs text-[var(--encre-faible)]">{POSTES_COUT[p.poste]}</span>}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Budget prévisionnel par nature de coût, avec son total au fil de la saisie. */
export function BudgetPrevisionnel({ projetId, budgets }: { projetId: string; budgets: Partial<Record<PosteCout, number>> }) {
  const existe = Object.keys(budgets).length > 0;
  return (
    <FormulaireRepliable
      libelle={existe ? "Modifier le budget" : "Établir le budget"}
      titre="Budget prévisionnel du chantier"
      presentation="ample"
      action={(donnees) => enregistrerBudget(projetId, donnees)}
    >
      <ChampsBudget budgets={budgets} />
    </FormulaireRepliable>
  );
}

function ChampsBudget({ budgets }: { budgets: Partial<Record<PosteCout, number>> }) {
  const [saisie, setSaisie] = useState<Record<string, string>>(() => Object.fromEntries(ORDRE_POSTES.map((p) => [p, budgets[p] ? fmt(budgets[p]) : ""])));
  const total = ORDRE_POSTES.reduce((s, p) => s + (montantSaisi(saisie[p]) || 0), 0);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {ORDRE_POSTES.map((p) => (
          <Champ key={p} libelle={POSTES_COUT[p]}>
            <input
              name={p}
              inputMode={clavierMontant()}
              placeholder="0"
              value={saisie[p]}
              onChange={(e) => setSaisie((s) => ({ ...s, [p]: e.target.value }))}
              className={`${CLASSE_CHAMP} chiffres`}
            />
          </Champ>
        ))}
      </div>
      <p className="mt-4 flex items-baseline justify-between rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
        <span>Coût prévu du chantier, hors taxes</span>
        <strong className="chiffres">{fmt(total)} {symboleCourt()}</strong>
      </p>
    </>
  );
}
