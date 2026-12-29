import { boiteTrace, ECHELLE, type ModeTrace, type Zone } from "@/modules/documents/signatures/regles";
import type { MarquePosee } from "@/modules/documents/signatures/donnees";

const TRACE = /^[ML0-9 ]+$/;

/** Place d'une zone sur sa page, quelle que soit la taille d'affichage. */
export const styleZone = (z: Pick<Zone, "x" | "y" | "largeur" | "hauteur">) => ({
  left: `${(z.x / ECHELLE) * 100}%`,
  top: `${(z.y / ECHELLE) * 100}%`,
  width: `${(z.largeur / ECHELLE) * 100}%`,
  height: `${(z.hauteur / ECHELLE) * 100}%`,
});

/** Un texte qui remplit sa boîte sans la déborder, comme il s'imprimera. */
function TexteAjuste({ texte, manuscrit = false, max }: { texte: string; manuscrit?: boolean; max: number }) {
  const largeur = Math.max(1, texte.length) * (manuscrit ? 11 : 13);
  return (
    <svg viewBox={`0 0 ${Math.max(largeur, max)} 30`} preserveAspectRatio={manuscrit ? "xMidYMid meet" : "xMinYMid meet"} className="size-full" aria-label={texte} role="img">
      <text x={manuscrit ? "50%" : 0} y="22" textAnchor={manuscrit ? "middle" : "start"} fontSize={manuscrit ? 27 : 22} fill="#0f2236" style={{ fontFamily: manuscrit ? '"Maria Signature", cursive' : "Helvetica, Arial, sans-serif" }}>
        {texte}
      </text>
    </svg>
  );
}

/** Signature ou paraphe, dessiné ou tapé, ajusté à sa boîte. */
export function Marque({ mode, valeur }: { mode: ModeTrace; valeur: string }) {
  if (mode === "tapee") return <TexteAjuste texte={valeur} manuscrit max={60} />;
  if (!TRACE.test(valeur)) return null;
  const b = boiteTrace(valeur);
  const marge = 12;
  return (
    <svg viewBox={`${b.x - marge} ${b.y - marge} ${b.largeur + 2 * marge} ${b.hauteur + 2 * marge}`} className="size-full" role="img" aria-label="Signature">
      <path d={valeur} fill="none" stroke="#0f2236" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Africa/Abidjan" });

export function TexteZone({ texte }: { texte: string }) {
  return <TexteAjuste texte={texte} max={150} />;
}

/** Ce qu'un autre signataire a déjà posé sur cette page. */
export function MarquesDePage({ marques, page }: { marques: readonly MarquePosee[]; page: number }) {
  return marques
    .filter((m) => m.zone.page === page)
    .map((m) => (
      <div key={m.zone.id} className="absolute" style={styleZone(m.zone)} title={`${m.nom}, le ${JOUR.format(new Date(m.signeLe))}`}>
        {m.zone.type === "signature" || m.zone.type === "paraphe" ? (
          m.valeur && <Marque mode={m.mode} valeur={m.valeur} />
        ) : (
          <TexteZone texte={m.zone.type === "date" ? JOUR.format(new Date(m.signeLe)) : m.zone.type === "nom" ? [m.nom, m.fonction].filter(Boolean).join(", ") : (m.valeur ?? "")} />
        )}
      </div>
    ));
}
