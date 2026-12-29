import Link from "next/link";

const ONGLETS = [
  { cle: "fiche", libelle: "Fiche", suffixe: "" },
  { cle: "planning", libelle: "Planning", suffixe: "/planning" },
  { cle: "dqe", libelle: "DQE", suffixe: "/dqe" },
  { cle: "budget", libelle: "Budget", suffixe: "/budget" },
  { cle: "visites", libelle: "Visites", suffixe: "/visites" },
  { cle: "preparation", libelle: "Préparation", suffixe: "/preparation" },
  { cle: "suivi", libelle: "Suivi des travaux", suffixe: "/suivi" },
  { cle: "journal", libelle: "Journal de chantier", suffixe: "/journal" },
  { cle: "hebdo", libelle: "Rapport hebdo", suffixe: "/hebdo" },
  { cle: "controles", libelle: "Contrôles", suffixe: "/controles" },
  { cle: "pointage", libelle: "Pointage", suffixe: "/pointage" },
] as const;

/** Onglets de la fiche chantier : la fiche, le planning (Gantt), le DQE, le budget par poste, les visites, la préparation, le suivi quotidien des travaux, le journal, le rapport de la semaine, les contrôles, le pointage des intervenants. */
export function OngletsChantier({ projetId, actif }: { projetId: string; actif: (typeof ONGLETS)[number]["cle"] }) {
  return (
    <nav aria-label="Chantier" className="mb-5 flex gap-1 overflow-x-auto border-b border-[var(--filet)] print:hidden">
      {ONGLETS.map((o) => (
        <Link
          key={o.cle}
          href={`/projets/${projetId}${o.suffixe}`}
          aria-current={o.cle === actif ? "page" : undefined}
          className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${
            o.cle === actif ? "border-marque-600 text-marque-600" : "border-transparent text-[var(--encre-douce)] hover:text-[var(--encre)]"
          }`}
        >
          {o.libelle}
        </Link>
      ))}
    </nav>
  );
}
