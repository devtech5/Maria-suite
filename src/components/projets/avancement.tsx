import { fmtDateIso } from "@/lib/format";
import { LIBELLE_SOURCE_AVANCEMENT, type AvancementProjet } from "@/modules/projets/avancement-regles";

/** La barre d'avancement d'un projet : pourcentage, et d'où il vient. Sans relevé, elle le dit au lieu d'afficher 0 %. */
export function BarreAvancement({ avancement: a, code, grande = false }: { avancement: AvancementProjet; code: string; grande?: boolean }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className={grande ? "text-sm font-semibold" : "text-xs font-semibold"}>Avancement des travaux</span>
        <span className={`chiffres font-semibold ${grande ? "text-2xl" : "text-base"} ${a.taux === null ? "!text-xs font-normal text-[var(--encre-faible)]" : a.taux === 100 ? "text-valide-600" : ""}`}>
          {a.taux === null ? "Non renseigné" : `${a.taux} %`}
        </span>
      </div>
      <div
        className={`overflow-hidden rounded-full bg-[var(--surface-creuse)] ${grande ? "h-3" : "h-2.5"}`}
        role="progressbar"
        aria-label={`Avancement du projet ${code}`}
        aria-valuemin={0}
        aria-valuemax={100}
        {...(a.taux === null ? { "aria-valuetext": "Non renseigné" } : { "aria-valuenow": a.taux })}
      >
        {a.taux !== null && <div className={`h-full rounded-full ${a.taux === 100 ? "bg-valide-500" : "bg-marque-600"}`} style={{ width: `${a.taux}%` }} />}
      </div>
      {a.source && (
        <p className="mt-1 text-[11px] text-[var(--encre-faible)]">
          {LIBELLE_SOURCE_AVANCEMENT[a.source]}
          {a.le ? ` · ${fmtDateIso(a.le)}` : ""}
        </p>
      )}
    </div>
  );
}
