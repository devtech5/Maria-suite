"use client";

import Link from "next/link";
import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { changerEtape, modifierAffaire, supprimerAffaire } from "@/modules/crm/actions";
import { ETAPES, LIBELLE_ETAPE, passageEtapePermis, pondere, type Etape } from "@/modules/crm/regles";

import { ChampsAffaire, type OptionsAffaire, type ValeursAffaire } from "./champs-affaire";
import { Geste } from "./gestes";

export interface CarteAffaire extends ValeursAffaire {
  id: string;
  numero: string;
  client: string | null;
  prospect: string | null;
  commercial: string | null;
  devisNumero: string | null;
  motifPerte: string | null;
}

const TETE: Record<Etape, string> = {
  decouverte: "border-t-[var(--encre-faible)]",
  proposition: "border-t-marque-500",
  negociation: "border-t-alerte-500",
  gagnee: "border-t-valide-600",
  perdue: "border-t-danger-600",
};

/**
 * Le tableau des affaires : une colonne par étape. Une carte se glisse d'une
 * colonne à l'autre ; sur un téléphone, « Étape » fait la même chose.
 */
export function Pipeline({ affaires, options, aujourdhui }: { affaires: CarteAffaire[]; options: OptionsAffaire; aujourdhui: string }) {
  const [survol, setSurvol] = useState<Etape | null>(null);
  const [perte, setPerte] = useState<CarteAffaire | null>(null);
  const op = useOperation();

  const deplacer = (a: CarteAffaire, vers: Etape) => {
    if (vers === a.etape || !passageEtapePermis(a.etape, vers)) return;
    if (vers === "perdue") setPerte(a);
    else op.lancer(() => changerEtape(a.id, vers));
  };

  return (
    <>
      {op.resultat && !op.resultat.ok && (
        <div className="mb-3">
          <Retour resultat={op.resultat} />
        </div>
      )}
      <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3">
        {ETAPES.map((etape) => {
          const cartes = affaires.filter((a) => a.etape === etape);
          const total = cartes.reduce((s, a) => s + a.montant, 0);
          const pond = cartes.reduce((s, a) => s + pondere(a.montant, a.probabilite), 0);
          return (
            <section
              key={etape}
              aria-label={LIBELLE_ETAPE[etape]}
              onDragOver={(e) => {
                e.preventDefault();
                setSurvol(etape);
              }}
              onDragLeave={() => setSurvol((s) => (s === etape ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                setSurvol(null);
                const a = affaires.find((x) => x.id === e.dataTransfer.getData("text/plain"));
                if (a) deplacer(a, etape);
              }}
              className={`flex w-72 shrink-0 snap-start flex-col rounded-2xl border border-t-4 bg-[var(--surface-creuse)] ${TETE[etape]} ${
                survol === etape ? "border-marque-500 ring-2 ring-marque-500/30" : "border-[var(--filet)]"
              }`}
            >
              <header className="px-3 pb-2 pt-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">{LIBELLE_ETAPE[etape]}</h2>
                  <span className="chiffres rounded-full bg-[var(--surface)] px-2 text-xs font-semibold">{cartes.length}</span>
                </div>
                <p className="chiffres mt-0.5 text-xs text-[var(--encre-faible)]">
                  {fmt(total)} {symboleCourt()}{etape !== "gagnee" && etape !== "perdue" && total > 0 ? ` · pondéré ${fmt(pond)} ${symboleCourt()}` : ""}
                </p>
              </header>
              <ul className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                {cartes.map((a) => (
                  <Carte key={a.id} a={a} aujourdhui={aujourdhui} options={options} deplacer={deplacer} enCours={op.enCours} />
                ))}
                {cartes.length === 0 && <li className="rounded-xl border border-dashed border-[var(--filet)] p-3 text-center text-xs text-[var(--encre-faible)]">Glissez une affaire ici</li>}
              </ul>
            </section>
          );
        })}
      </div>

      <Fenetre ouverte={perte !== null} titre="Affaire perdue" onFermer={() => setPerte(null)}>
        {perte && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const motif = new FormData(e.currentTarget).get("motif");
              op.lancer(() => changerEtape(perte.id, "perdue", typeof motif === "string" ? motif : ""), () => setPerte(null));
            }}
            className="space-y-3 px-5 py-4"
          >
            <p className="text-sm">
              <strong>{perte.titre}</strong> — {perte.client ?? perte.prospect}
            </p>
            <Champ libelle="Pourquoi est-elle perdue ?" precision="C'est ce qui sert à la prochaine affaire.">
              <input name="motif" required placeholder="Prix trop élevé, délai, concurrent, projet abandonné…" className={CLASSE_CHAMP} />
            </Champ>
            {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPerte(null)} className="h-9 rounded-lg border border-[var(--filet)] px-3 text-xs font-semibold">
                Fermer
              </button>
              <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-danger-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
                Marquer perdue
              </button>
            </div>
          </form>
        )}
      </Fenetre>
    </>
  );
}

function Carte({
  a,
  aujourdhui,
  options,
  deplacer,
  enCours,
}: {
  a: CarteAffaire;
  aujourdhui: string;
  options: OptionsAffaire;
  deplacer: (a: CarteAffaire, vers: Etape) => void;
  enCours: boolean;
}) {
  const ouverte = a.etape !== "gagnee" && a.etape !== "perdue";
  const retard = ouverte && a.dateCloturePrevue !== null && a.dateCloturePrevue < aujourdhui;
  const suppression = useOperation();
  return (
    <li
      id={`affaire-${a.id}`}
      draggable={a.etape !== "gagnee"}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", a.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={`scroll-mt-24 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-3 shadow-sm target:ring-2 target:ring-marque-500 ${
        a.etape !== "gagnee" ? "cursor-grab active:cursor-grabbing" : ""
      }`}
    >
      <p className="chiffres text-[11px] text-[var(--encre-faible)]">{a.numero}</p>
      <p className="text-sm font-semibold leading-snug">{a.titre}</p>
      <p className="truncate text-xs text-[var(--encre-douce)]">
        {a.client ? (
          <Link href={`/commercial?q=${encodeURIComponent(a.client)}`} className="hover:underline">
            {a.client}
          </Link>
        ) : (
          <>Prospect · {a.prospect}</>
        )}
        {a.commercial ? ` · ${a.commercial}` : ""}
      </p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="chiffres text-sm font-bold">{fmt(a.montant)} {symboleCourt()}</span>
        {ouverte && <span className="chiffres text-xs text-[var(--encre-faible)]">{a.probabilite} %</span>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {a.dateCloturePrevue && ouverte && (
          <span className={`chiffres text-xs ${retard ? "font-semibold text-danger-600" : "text-[var(--encre-faible)]"}`}>
            {retard ? "Prévue le " : "Signature "} {fmtDateIso(a.dateCloturePrevue)}
          </span>
        )}
        {a.devisNumero && <Pastille>{a.devisNumero}</Pastille>}
        {retard && <Pastille ton="danger">En retard</Pastille>}
      </div>
      {a.etape === "perdue" && a.motifPerte && <p className="mt-1 text-xs text-danger-600">{a.motifPerte}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[var(--filet)] pt-2">
        {a.etape !== "gagnee" && (
          <select
            aria-label="Étape"
            value={a.etape}
            disabled={enCours}
            onChange={(e) => deplacer(a, e.target.value as Etape)}
            className="h-8 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-1.5 text-xs"
          >
            {ETAPES.filter((e) => passageEtapePermis(a.etape, e)).map((e) => (
              <option key={e} value={e}>
                {LIBELLE_ETAPE[e]}
              </option>
            ))}
          </select>
        )}
        {ouverte && (
          <Geste libelle="Modifier" titre={`Modifier ${a.numero}`} bouton="Enregistrer" action={(d) => modifierAffaire(a.id, d)} classe="text-xs font-semibold text-marque-600 hover:underline">
            <ChampsAffaire options={options} valeurs={a} aujourdhui={aujourdhui} />
          </Geste>
        )}
        {a.etape === "gagnee" && a.client && (
          <Link href="/commercial/activite/passations" className="text-xs font-semibold text-marque-600 hover:underline">
            Passer aux travaux
          </Link>
        )}
        {a.etape !== "gagnee" && (
          <button
            type="button"
            disabled={suppression.enCours}
            onClick={async () => (await confirmer(`Supprimer l'affaire ${a.numero} ? Elle part à la corbeille.`)) && suppression.lancer(() => supprimerAffaire(a.id))}
            className="ml-auto text-xs font-semibold text-[var(--encre-faible)] hover:text-danger-600 hover:underline"
          >
            Supprimer
          </button>
        )}
      </div>
      {suppression.resultat && !suppression.resultat.ok && <p className="mt-1 text-xs text-danger-600">{suppression.resultat.message}</p>}
    </li>
  );
}
