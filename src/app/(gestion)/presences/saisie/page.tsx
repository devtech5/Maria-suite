import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { SaisieJournee, type LigneSaisieJournee } from "@/components/presences/saisie-journee";
import { CLASSE_CHAMP_COMPACT, EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { NATURES_CONGE, ajouterJours, heureLocale, horaireDu, jourLocal, type EtatJour } from "@/modules/presences/calcul";
import { reglagesDe } from "@/modules/presences/creation";
import { presencesDuJour, registre } from "@/modules/presences/requetes";

export const metadata: Metadata = { title: "Saisir une journée de présence" };

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const LIEN = "h-cible flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-sm hover:bg-[var(--surface-creuse)]";

function note(e: EtatJour | undefined): string | null {
  switch (e?.etat) {
    case "conge":
      return `En congé (${NATURES_CONGE[e.nature].libelle.toLowerCase()})`;
    case "permission":
      return "Absence autorisée";
    case "ferie":
      return `Férié : ${e.libelle}`;
    case "repos":
      return "Jour de repos";
    default:
      return null;
  }
}

/**
 * Reprise du cahier de présence : une journée passée, tous les
 * collaborateurs en poste ce jour-là, leurs heures d'arrivée et de départ.
 */
export default async function PageSaisieJournee({ searchParams }: PageProps<"/presences/saisie">) {
  if (!(await peut("presences.gerer"))) return <AccesRefuse droit="presences.gerer" />;
  const session = await exigerEntreprise();
  const r = await reglagesDe(session.organizationId);
  const maintenant = new Date();
  const aujourdhui = jourLocal(maintenant, r.fuseau);
  const { jour: brut } = await searchParams;
  const jour = typeof brut === "string" && JOUR.test(brut) && brut <= aujourdhui ? brut : ajouterJours(aujourdhui, -1);
  const horaire = horaireDu(r.horaires, jour);

  const [{ lignes }, pointages] = await Promise.all([
    registre(session.organizationId, jour, jour, r, aujourdhui, heureLocale(maintenant, r.fuseau)),
    presencesDuJour(session.organizationId, jour, r.fuseau),
  ]);
  const pointe = new Map(pointages.filter((p) => p.employeeId).map((p) => [p.employeeId as string, p]));
  const saisie: LigneSaisieJournee[] = lignes.map((l) => {
    const p = pointe.get(l.salarie.id);
    return { employeeId: l.salarie.id, nom: l.salarie.nom, poste: l.salarie.poste, arrivee: p?.arrivee ?? null, depart: p?.depart ?? null, note: note(l.jours[0]) };
  });
  const libelle = new Date(`${jour}T00:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      <EnTetePage
        titre={`Saisir une journée — ${libelle}`}
        sousTitre="Recopiez le cahier de présence : une ligne par collaborateur en poste ce jour-là."
        actions={
          <div className="flex flex-wrap gap-1 print:hidden">
            <Link href={`/presences/saisie?jour=${ajouterJours(jour, -1)}`} className={LIEN}>
              ← Jour précédent
            </Link>
            {jour < aujourdhui && (
              <Link href={`/presences/saisie?jour=${ajouterJours(jour, 1)}`} className={LIEN}>
                Jour suivant →
              </Link>
            )}
            <form className="flex gap-1">
              <input type="date" name="jour" defaultValue={jour} max={aujourdhui} aria-label="Aller au jour" className={CLASSE_CHAMP_COMPACT} />
              <button type="submit" className={LIEN}>
                Aller
              </button>
            </form>
            <Link href={`/presences/registre?mois=${jour.slice(0, 7)}`} className={LIEN}>
              Registre du mois
            </Link>
          </div>
        }
      />
      {saisie.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] p-6 text-sm text-[var(--encre-douce)]">
          Aucun collaborateur en poste ce jour-là. Un collaborateur manque ? Vérifiez sa date d&apos;entrée dans sa fiche du Personnel.
        </p>
      ) : (
        <SaisieJournee key={jour} jour={jour} lignes={saisie} heureArrivee={horaire.heureArrivee} heureDepart={horaire.heureDepart} />
      )}
    </>
  );
}
