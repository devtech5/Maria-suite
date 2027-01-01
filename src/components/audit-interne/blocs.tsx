import Link from "next/link";
import type { ReactNode } from "react";

import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { GRAVITES, ORGANISMES, controleDe, type Base, type Constat, type Gravite, type Organisme } from "@/modules/audit-interne/regles";

export const TON_GRAVITE: Record<Gravite, TonPastille> = { critique: "danger", important: "alerte", a_surveiller: "neutre" };
export const LISTE = "divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]";

export const Avertissement = () => (
  <p className="mt-6 text-xs text-[var(--encre-faible)]">
    Cet audit aide à trouver et à corriger avant un contrôle. Il ne remplace ni le comptable ni un conseil fiscal, et ne garantit pas l&apos;absence de redressement.
  </p>
);

/** Le texte de loi, son lien, et s'il reste à confirmer. */
export function BaseLegale({ base }: { base: Base }) {
  return (
    <p className="text-sm text-[var(--encre-douce)]">
      {base.texte}{" "}
      {base.source && (
        <a href={base.source} target="_blank" rel="noopener noreferrer" className="font-medium text-marque-600 hover:underline">
          Source
        </a>
      )}
      {base.aConfirmer && <span className="ml-1 font-medium text-alerte-600">À confirmer par le comptable ou le conseil juridique.</span>}
    </p>
  );
}

/** Une ligne de la vue d'ensemble : un problème, son ampleur, et l'écran où le traiter. */
export function LigneConstat({ href, titre, organisme, gravite, detail, droite }: { href: string; titre: string; organisme: Organisme; gravite?: Gravite; detail?: string | null; droite?: ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-[var(--surface-creuse)]">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-semibold">{titre}</p>
          <p className="text-xs text-[var(--encre-faible)]">{[ORGANISMES[organisme], detail].filter(Boolean).join(" · ")}</p>
        </div>
        {droite}
        {gravite && <Pastille ton={TON_GRAVITE[gravite]}>{GRAVITES[gravite]}</Pastille>}
      </Link>
    </li>
  );
}

export const montantCourt = (n: number) => `${fmt(n)} ${symboleCourt()}`;

export function LigneControle({ c }: { c: Constat }) {
  const d = controleDe(c.cle)!;
  const justifiees = c.justifiees.length ? `${c.justifiees.length} justifié${c.justifiees.length > 1 ? "s" : ""}` : null;
  return (
    <LigneConstat
      href={`/audit/controles/${c.cle}`}
      titre={d.titre}
      organisme={d.organisme}
      gravite={c.etat === "a_corriger" ? d.gravite : undefined}
      detail={c.etat === "a_corriger" ? [d.risque, justifiees].filter(Boolean).join(" ") : (c.raison ?? [c.etat === "conforme" && `${c.examines} vérifié${c.examines > 1 ? "s" : ""}`, justifiees].filter(Boolean).join(", "))}
      droite={
        c.etat === "a_corriger" && (
          <p className="chiffres text-right text-sm">
            <span className="text-lg font-bold">{c.cibles.length}</span>
            {c.montant !== null && <span className="ml-2 text-xs text-[var(--encre-douce)]">{montantCourt(c.montant)}</span>}
          </p>
        )
      }
    />
  );
}
