import Link from "next/link";

import { Portrait } from "@/components/personnes/photo";
import { dateLisible, quandAnniversaire } from "@/modules/personnes/anniversaires";

export interface AnniversaireAffiche {
  id: string;
  nom: string;
  poste: string;
  service: string | null;
  jour: string;
  dans: number;
  /** Nul pour qui n'est pas de la direction : l'équipe ne voit pas l'âge. */
  age: number | null;
  /** La photo du dossier (data URL) ; les initiales à défaut. */
  photo?: string | null;
}

/**
 * Bandeau des anniversaires de la semaine, en tête de l'accueil : ceux du jour
 * en avant, les suivants à la file. Rien s'il n'y en a pas.
 */
export function BandeauAnniversaires({ prochains, lien }: { prochains: AnniversaireAffiche[]; lien: string | null }) {
  const semaine = prochains.filter((a) => a.dans <= 7);
  if (semaine.length === 0) return null;
  const duJour = semaine.filter((a) => a.dans === 0);
  const suivants = semaine.filter((a) => a.dans > 0);

  const contenu = (
    <>
      <span aria-hidden className="text-2xl leading-none">
        🎂
      </span>
      <span className="min-w-0 text-sm">
        {duJour.length > 0 && (
          <span className="block font-semibold">
            Aujourd&apos;hui, joyeux anniversaire à {duJour.map((a) => `${a.nom}${a.age !== null ? ` (${a.age} ans)` : ""}`).join(", ")} !
          </span>
        )}
        {suivants.length > 0 && (
          <span className="block text-[var(--encre-douce)]">
            {duJour.length > 0 ? "Et bientôt : " : "Anniversaires de la semaine : "}
            {suivants.map((a) => `${a.nom}, ${quandAnniversaire(a)}`).join(" · ")}
          </span>
        )}
      </span>
    </>
  );
  const classe = "mt-4 flex max-w-2xl items-center gap-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-left shadow-sm";
  return lien ? (
    <Link href={lien} className={`${classe} hover:bg-[var(--surface-creuse)]`}>
      {contenu}
    </Link>
  ) : (
    <div className={classe}>{contenu}</div>
  );
}

/** « Aujourd'hui », « Demain », « Dans 4 jours ». */
function echeance(dans: number): string {
  return dans === 0 ? "Aujourd'hui" : dans === 1 ? "Demain" : `Dans ${dans} jours`;
}

/**
 * Les anniversaires de l'année à venir, du plus proche au plus lointain : une
 * grille continue de cartes blanches, la photo du dossier à gauche (les
 * initiales à défaut), le collaborateur et la date à droite. Pas de titre par
 * mois : la date est sur chaque carte, et des mois d'une ou deux personnes
 * laisseraient la grille à moitié vide.
 */
export function ListeAnniversaires({ prochains }: { prochains: AnniversaireAffiche[] }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {prochains.map((a) => (
        <li
          key={a.id}
          className={`flex items-center gap-4 rounded-xl border bg-[var(--surface)] p-3 shadow-sm ${a.dans === 0 ? "border-marque-600" : "border-[var(--filet)]"}`}
        >
          <Portrait photo={a.photo ?? null} nom={a.nom} forme="portrait" taille="moyenne" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold" title={a.nom}>
              {a.dans === 0 && "🎂 "}
              {a.nom}
            </p>
            {a.poste && <p className="truncate text-xs text-[var(--encre-douce)]">{a.poste}</p>}
            {a.service && <p className="truncate text-xs text-[var(--encre-faible)]">{a.service}</p>}
            <p className="mt-2 text-xs">
              <span className="font-medium">{dateLisible(a.jour)}</span>
              {a.age !== null && <span className="text-[var(--encre-faible)]"> · {a.age} ans</span>}
            </p>
            <p className={`text-xs ${a.dans <= 7 ? "font-semibold text-marque-600" : "text-[var(--encre-faible)]"}`}>{echeance(a.dans)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
