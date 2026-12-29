import { referenceVisa, type CaseImprimee } from "@/modules/documents/visas/regles";

import { Marque } from "./marque";

const MOMENT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" });

const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Africa/Abidjan" });

/** Le tracé et ses preuves, dans une case ; rien si elle n'est pas signée, ou plus valable. */
export function ZoneVisa({ c, className = "min-h-0 flex-1" }: { c: CaseImprimee | undefined; className?: string }) {
  const v = c?.visa;
  if (!v || v.perimee) return null;
  return (
    <div className={`flex flex-col ${className}`}>
      <div className="min-h-0 flex-1 py-[0.5mm]">
        <Marque mode={v.mode} valeur={v.trace} />
      </div>
      <p className="text-[6pt] leading-[7pt] text-black/60">
        Signé électroniquement par {v.nom}
        {v.recueilliePar ? `, devant ${v.recueilliePar}` : ""}, le {MOMENT.format(v.signeLe)} · {referenceVisa(v.id)}
      </p>
    </div>
  );
}

/**
 * Les cases de signature d'une fiche, dans l'ordre de son circuit : remplies
 * par les signatures posées dans l'application, vides pour signer sur papier.
 */
export function GrilleVisas({ cases, hauteur = "30mm", className = "mt-[6mm]" }: { cases: readonly CaseImprimee[]; hauteur?: string; className?: string }) {
  if (cases.length === 0) return null;
  const colonnes = cases.length === 4 ? 2 : Math.min(3, cases.length);
  return (
    <section className={`grid gap-[4mm] text-[8.5pt] [break-inside:avoid] ${className}`} style={{ gridTemplateColumns: `repeat(${colonnes}, minmax(0, 1fr))` }} aria-label="Signatures">
      {cases.map((c) => {
        const signe = c.visa && !c.visa.perimee ? c.visa : null;
        const nom = signe ? (signe.pourOrdre ? `P/o ${signe.pourOrdre}` : signe.nom) : c.nom;
        return (
          <div key={c.place} className="flex flex-col overflow-hidden border border-black/40 px-[2.5mm] py-[1.5mm]" style={{ height: hauteur }}>
            <p className="font-bold leading-tight">{c.qualite}</p>
            {nom && <p className="truncate text-[8pt]">{nom}</p>}
            {signe ? <ZoneVisa c={c} /> : <AMain c={c} />}
          </div>
        );
      })}
    </section>
  );
}

/** Ce qui reste à porter à la main dans une case encore vide. */
function AMain({ c }: { c: CaseImprimee }) {
  const reste = [!c.nom && "nom", !c.date && "date", "signature", c.cachet && "cachet"].filter((x): x is string => Boolean(x));
  const phrase = `${reste.slice(0, -1).join(", ")}${reste.length > 1 ? " et " : ""}${reste.at(-1)}`;
  return (
    <>
      {c.date && <p className="text-[8pt]">Date : {JOUR.format(c.date)}</p>}
      <p className="text-[7.5pt] text-black/60">
        {c.mention ? `${c.mention}, ${phrase}` : phrase[0].toUpperCase() + phrase.slice(1)}
      </p>
    </>
  );
}

/** Les cases d'une fiche vierge, à remplir à la main. */
export const casesVierges = (depart: readonly Pick<CaseImprimee, "place" | "qualite" | "mention" | "cachet">[]): CaseImprimee[] =>
  depart.map(({ place, qualite, mention, cachet }) => ({ place, qualite, mention, cachet, nom: null, visa: null }));
