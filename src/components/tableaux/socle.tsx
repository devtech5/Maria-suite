import Link from "next/link";
import type { ReactNode } from "react";

import { Pastille, type TonPastille } from "@/components/ui/primitives";

/**
 * Pièces communes des tableaux de bord : la carte blanche très arrondie, la
 * jauge, la ligne de liste. Aucune carte n'a de fond coloré : la couleur se
 * réserve au chiffre qui demande quelque chose.
 */

export const CARTE = "rounded-3xl bg-[var(--surface)] p-5 shadow-[0_1px_2px_rgb(15_34_54/0.04),0_8px_24px_rgb(15_34_54/0.06)]";

export type Ton = "neutre" | "valide" | "alerte" | "danger";

const TEXTE: Record<Ton, string> = { neutre: "text-[var(--encre-faible)]", valide: "text-valide-600", alerte: "text-alerte-600", danger: "text-danger-600" };
const BARRE: Record<Ton, string> = { neutre: "bg-marque-600", valide: "bg-valide-600", alerte: "bg-alerte-600", danger: "bg-danger-600" };

/** Le contenu d'une carte : son titre, le lien de son écran, puis ce qu'elle montre. */
export function Contenu({ titre, sousTitre, href, lien = "Tout voir", children }: { titre: string; sousTitre?: string; href?: string; lien?: string; children: ReactNode }) {
  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{titre}</h2>
          {sousTitre && <p className="mt-0.5 text-xs text-[var(--encre-faible)]">{sousTitre}</p>}
        </div>
        {href && (
          <Link href={href} className="shrink-0 text-xs font-semibold text-marque-600 hover:underline">
            {lien}
          </Link>
        )}
      </div>
      {children}
    </>
  );
}

export function Vide({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-[var(--encre-faible)]">{children}</p>;
}

/** Barre d'avancement ; le pourcentage s'écrit toujours à côté, jamais dans la couleur seule. */
export function Barre({ taux, ton = "neutre", libelle }: { taux: number; ton?: Ton; libelle: string }) {
  const borne = Math.min(100, Math.max(0, taux));
  return (
    <div role="progressbar" aria-label={libelle} aria-valuenow={borne} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-creuse)]">
      <div className={`h-full rounded-full ${BARRE[ton]}`} style={{ width: `${borne}%` }} />
    </div>
  );
}

/** Un libellé, sa valeur, sa barre. */
export function Jauge({ libelle, valeur, detail, taux, ton = "neutre", href }: { libelle: string; valeur: string; detail?: string; taux: number; ton?: Ton; href?: string }) {
  return (
    <li>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{href ? <Link href={href} className="hover:underline">{libelle}</Link> : libelle}</span>
        <span className={`chiffres shrink-0 font-semibold ${ton === "neutre" ? "" : TEXTE[ton]}`}>{valeur}</span>
      </div>
      <Barre taux={taux} ton={ton} libelle={libelle} />
      {detail && <p className="mt-1 text-[11px] text-[var(--encre-faible)]">{detail}</p>}
    </li>
  );
}

export interface LigneListe {
  id: string;
  titre: string;
  detail?: string;
  /** À droite : un montant, une date. */
  valeur?: string;
  pastille?: { ton: TonPastille; texte: string };
  href?: string;
}

/** Une liste courte : titre, détail, valeur ou pastille à droite. */
export function Lignes({ lignes, vide }: { lignes: readonly LigneListe[]; vide: string }) {
  if (lignes.length === 0) return <Vide>{vide}</Vide>;
  return (
    <ul className="divide-y divide-[var(--filet)]">
      {lignes.map((l) => {
        const contenu = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{l.titre}</span>
              {l.detail && <span className="block truncate text-[11px] text-[var(--encre-faible)]">{l.detail}</span>}
            </span>
            {(l.valeur || l.pastille) && (
              <span className="flex shrink-0 flex-col items-end gap-1">
                {l.valeur && <span className="chiffres text-sm font-semibold">{l.valeur}</span>}
                {l.pastille && <Pastille ton={l.pastille.ton}>{l.pastille.texte}</Pastille>}
              </span>
            )}
          </>
        );
        return (
          <li key={l.id}>
            {l.href ? (
              <Link href={l.href} className="flex items-center gap-3 py-2.5 hover:text-marque-600">
                {contenu}
              </Link>
            ) : (
              <span className="flex items-center gap-3 py-2.5">{contenu}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Quelques chiffres en ligne, au-dessus d'un graphique ou d'une liste. */
export function Chiffres({ liste }: { liste: readonly { libelle: string; valeur: string; ton?: Ton }[] }) {
  return (
    <dl className="mb-4 flex flex-wrap gap-x-6 gap-y-3">
      {liste.map((c) => (
        <div key={c.libelle}>
          <dt className="text-xs text-[var(--encre-faible)]">{c.libelle}</dt>
          <dd className={`chiffres mt-0.5 text-lg font-bold ${c.ton && c.ton !== "neutre" ? TEXTE[c.ton] : ""}`}>{c.valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface ChiffreCle {
  libelle: string;
  valeur: string;
  unite?: string;
  detail: string;
  ton?: Ton;
  /** En pour cent : l'indice s'affiche en barre sous le chiffre. */
  taux?: number | null;
}

/** Un chiffre de tête, cliquable vers son écran. */
export function CarteChiffre({ chiffre: c, href }: { chiffre: ChiffreCle; href: string }) {
  const ton = c.ton ?? "neutre";
  return (
    <Link href={href} className={`${CARTE} flex h-full min-w-0 flex-col !rounded-2xl !p-4 transition hover:-translate-y-px`}>
      <span className="text-xs text-[var(--encre-douce)]">{c.libelle}</span>
      <span className="chiffres mt-1.5 text-xl font-bold tracking-tight sm:text-2xl">
        {c.valeur}
        {c.unite && <span className="ml-1 text-xs font-semibold text-[var(--encre-faible)]">{c.unite}</span>}
      </span>
      <span className="mt-auto block pt-2">
        {c.taux != null && (
          <span className="mb-1.5 block">
            <Barre taux={c.taux} ton={ton} libelle={c.libelle} />
          </span>
        )}
        <span className={`block text-[11px] font-medium ${TEXTE[ton]}`}>{c.detail}</span>
      </span>
    </Link>
  );
}

/** En attendant les chiffres : la place de la carte, sans saut de page. */
export function Attente({ haute = false }: { haute?: boolean }) {
  return (
    <div aria-hidden className={`${CARTE} h-full animate-pulse ${haute ? "min-h-56" : "min-h-28 !rounded-2xl"}`}>
      <div className="h-3 w-1/3 rounded-full bg-[var(--surface-creuse)]" />
      <div className="mt-4 h-6 w-1/2 rounded-full bg-[var(--surface-creuse)]" />
    </div>
  );
}
