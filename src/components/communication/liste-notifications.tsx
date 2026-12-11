"use client";

import { useState } from "react";
import Link from "next/link";

import { PastilleModule } from "@/components/coque/icone-module";
import {
  familleDe,
  heureRelative,
  regrouper,
  type NotificationAffichee,
  type Pile,
} from "@/modules/communication/presentation-notifications";

interface Proprietes {
  notifications: readonly NotificationAffichee[];
  fuseau: string;
  /** Instant de référence des heures relatives, ISO 8601 : le même au serveur et au navigateur. */
  maintenant: string;
  /** Appelé au clic sur une notification, avant d'en suivre le lien. */
  onOuvrir: (n: NotificationAffichee) => void;
  /** Panneau de la cloche : cartes plus serrées. */
  compact?: boolean;
}

/**
 * Les notifications rangées par jour, celles d'un même module empilées :
 * la plus récente au-dessus, les autres en tranches dessous, dépliées au clic.
 * Cartes blanches bordées ; seule la pastille du module porte sa teinte.
 */
export function ListeNotifications({ notifications, fuseau, maintenant, onOuvrir, compact = false }: Proprietes) {
  const reference = new Date(maintenant);
  const jours = regrouper(notifications, reference, fuseau);
  return (
    <div className="flex flex-col">
      {jours.map((jour) => (
        <section key={jour.cle} aria-label={jour.libelle} className="mt-5 first:mt-0">
          <h3 className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--encre-faible)]">{jour.libelle}</h3>
          <ul className="flex flex-col gap-2.5">
            {jour.piles.map((pile) => (
              <PileNotifications key={pile.cle} pile={pile} fuseau={fuseau} reference={reference} onOuvrir={onOuvrir} compact={compact} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function PileNotifications({
  pile,
  fuseau,
  reference,
  onOuvrir,
  compact,
}: {
  pile: Pile;
  fuseau: string;
  reference: Date;
  onOuvrir: (n: NotificationAffichee) => void;
  compact: boolean;
}) {
  const [deplie, setDeplie] = useState(false);
  const [tete, ...suite] = pile.notifications;
  const total = pile.notifications.length;

  if (total === 1 || deplie) {
    return (
      <li className="flex flex-col gap-2">
        {pile.notifications.map((n, i) => (
          <CarteNotification
            key={n.id}
            n={n}
            fuseau={fuseau}
            reference={reference}
            onOuvrir={onOuvrir}
            compact={compact}
            compte={i === 0 && total > 1 ? total : undefined}
          />
        ))}
        {total > 1 && (
          <button
            type="button"
            onClick={() => setDeplie(false)}
            className="self-end rounded-md px-2 py-0.5 text-xs font-medium text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)]"
          >
            Réduire
          </button>
        )}
      </li>
    );
  }

  return (
    <li className={`relative ${suite.length > 1 ? "pb-4" : "pb-2.5"}`}>
      <CarteNotification n={tete} fuseau={fuseau} reference={reference} onOuvrir={onOuvrir} compact={compact} compte={total} />
      {/* Les tranches des notifications cachées : un clic déplie la pile. */}
      <button
        type="button"
        onClick={() => setDeplie(true)}
        aria-label={`Afficher les ${total} notifications ${pile.famille.libelle}`}
        className={`group absolute inset-x-0 bottom-0 ${suite.length > 1 ? "h-5" : "h-3"}`}
      >
        <span aria-hidden className="absolute inset-x-3 top-0 h-2.5 rounded-b-xl border border-t-0 border-[var(--filet)] bg-[var(--surface)] group-hover:bg-[var(--surface-creuse)]" />
        {suite.length > 1 && (
          <span aria-hidden className="absolute inset-x-6 top-2.5 h-2 rounded-b-xl border border-t-0 border-[var(--filet)] bg-[var(--surface)] group-hover:bg-[var(--surface-creuse)]" />
        )}
      </button>
    </li>
  );
}

function CarteNotification({
  n,
  fuseau,
  reference,
  onOuvrir,
  compact,
  compte,
}: {
  n: NotificationAffichee;
  fuseau: string;
  reference: Date;
  onOuvrir: (n: NotificationAffichee) => void;
  compact: boolean;
  compte?: number;
}) {
  const famille = familleDe(n.categorie);
  const contenu = (
    <>
      <PastilleModule cle={famille.icone} className={`shrink-0 ${compact ? "size-9" : "size-10"}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[11.5px] text-[var(--encre-faible)]">
          <span className="truncate">{famille.libelle}</span>
          {compte !== undefined && (
            <span className="chiffres rounded-full bg-[var(--surface-creuse)] px-1.5 text-[10.5px] font-semibold text-[var(--encre-douce)]">{compte}</span>
          )}
          <span className="chiffres ml-auto shrink-0">{heureRelative(new Date(n.le), reference, fuseau)}</span>
        </span>
        <span className={`mt-0.5 block text-sm leading-snug ${n.lue ? "font-medium text-[var(--encre-douce)]" : "font-semibold text-[var(--encre)]"}`}>{n.titre}</span>
        {n.corps && (
          <span className={`mt-0.5 block text-xs leading-snug text-[var(--encre-douce)] ${compact ? "line-clamp-2" : ""}`}>{n.corps}</span>
        )}
      </span>
      {!n.lue && <span aria-label="Non lue" className="mt-6 size-2 shrink-0 rounded-full bg-marque-500" />}
    </>
  );
  const classes = `relative z-[1] flex w-full items-start gap-3 rounded-xl border border-[var(--filet)] bg-[var(--surface)] text-left ${compact ? "px-3 py-2.5" : "px-4 py-3"}`;
  if (n.lien) {
    return (
      <Link href={n.lien} onClick={() => onOuvrir(n)} className={`${classes} transition-colors hover:bg-[var(--surface-creuse)]`}>
        {contenu}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => onOuvrir(n)} className={`${classes} transition-colors hover:bg-[var(--surface-creuse)]`}>
      {contenu}
    </button>
  );
}
