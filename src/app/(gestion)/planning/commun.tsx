import Link from "next/link";
import type { ReactNode } from "react";

import { minutesEnHeure, STATUTS, type Bloc } from "@/modules/planning/calcul";
import { heuresDuBloc, ranger, titreDuBloc } from "@/modules/planning/commun-regles";
import { SOURCES } from "@/modules/planning/deduites";

/** Ce que l'infobulle et la seconde ligne disent d'un bloc : d'où il vient, où, et la consigne. */
export function precisionDuBloc(b: Bloc): string {
  return [b.origine ? SOURCES[b.origine.source].libelle : null, b.lieu, b.note].filter(Boolean).join(" · ");
}

const couleurDe = (b: Bloc) => (b.urgent ? "#c0392b" : STATUTS[b.statut].couleur);
const fondDe = (b: Bloc) => `color-mix(in srgb, ${couleurDe(b)} ${b.urgent ? 16 : b.habituel ? 6 : 12}%, var(--surface))`;

/** Un bloc du planning, cliquable quand sa pièce s'ouvre. */
export function CarteBloc({ bloc, heures = true, className = "", style }: { bloc: Bloc; heures?: boolean; className?: string; style?: React.CSSProperties }) {
  const titre = `${bloc.urgent ? "URGENT · " : ""}${titreDuBloc(bloc, STATUTS[bloc.statut].libelle)}`;
  const precision = precisionDuBloc(bloc);
  const contenu: ReactNode = (
    <>
      <span className="block truncate font-semibold">{titre}</span>
      <span className={`block truncate text-[11px] ${bloc.urgent ? "" : "text-[var(--encre-douce)]"}`}>{[heures ? heuresDuBloc(bloc) : null, precision].filter(Boolean).join(" · ")}</span>
    </>
  );
  const commun = {
    title: [titre, heuresDuBloc(bloc), precision].filter(Boolean).join(" · "),
    className: `block overflow-hidden rounded-md border-l-4 px-2 py-1 text-xs leading-tight ${bloc.habituel ? "border-dashed" : ""} ${bloc.urgent ? "text-white" : ""} ${className}`,
    // L'imprévu se voit de loin : plein, quand le reste est teinté.
    style: { borderLeftColor: couleurDe(bloc), background: bloc.urgent ? couleurDe(bloc) : fondDe(bloc), ...style },
  };
  return bloc.origine?.lien ? (
    <Link href={bloc.origine.lien} {...commun}>
      {contenu}
    </Link>
  ) : (
    <div {...commun}>{contenu}</div>
  );
}

const HAUTEUR_BANDE = 42;

/** La journée d'une personne sur l'échelle des heures ; les chevauchements s'empilent, rien n'est caché. */
export function FriseJour({ blocs, debut, fin, maintenant }: { blocs: readonly Bloc[]; debut: number; fin: number; maintenant: number | null }) {
  const pleins = blocs.filter((b) => !b.sansHeure);
  const journee = blocs.filter((b) => b.sansHeure);
  const { ranges, bandes } = ranger(pleins);
  const place = (minute: number) => ((Math.min(Math.max(minute, debut), fin) - debut) / (fin - debut)) * 100;
  const heures = Array.from({ length: (fin - debut) / 60 }, (_, i) => i);
  return (
    <div className="relative">
      <div aria-hidden className="absolute inset-0 flex">
        {heures.map((h) => (
          <span key={h} className="flex-1 border-l border-[var(--filet)]" />
        ))}
      </div>
      {maintenant !== null && maintenant >= debut && maintenant <= fin && <span aria-hidden className="absolute inset-y-0 z-10 w-0.5 bg-danger-500" style={{ left: `${place(maintenant)}%` }} />}
      {(pleins.length > 0 || journee.length === 0) && (
        <div className="relative" style={{ height: bandes * HAUTEUR_BANDE + 8 }}>
          {ranges
            .filter(({ bloc }) => bloc.finMinutes > debut && bloc.debutMinutes < fin)
            .map(({ bloc, bande }) => (
              <CarteBloc
                key={bloc.id}
                bloc={bloc}
                heures={false}
                className="absolute"
                style={{ left: `${place(bloc.debutMinutes)}%`, width: `calc(${place(bloc.finMinutes) - place(bloc.debutMinutes)}% - 3px)`, top: bande * HAUTEUR_BANDE + 4, height: HAUTEUR_BANDE - 4 }}
              />
            ))}
        </div>
      )}
      {journee.length > 0 && (
        <ul className="relative flex flex-wrap gap-1 px-1 py-1.5">
          {journee.map((b) => (
            <li key={b.id} className="min-w-0 max-w-64">
              <CarteBloc bloc={b} heures />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EchelleHeures({ debut, fin }: { debut: number; fin: number }) {
  return (
    <div className="flex">
      {Array.from({ length: (fin - debut) / 60 }, (_, i) => (
        <span key={i} className="chiffres flex-1 text-left">
          {Number(minutesEnHeure(debut + i * 60).slice(0, 2))} h
        </span>
      ))}
    </div>
  );
}
