import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { TablePointages } from "@/components/presences/table-pointages";
import { CLASSE_CHAMP_COMPACT, EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { ajouterJours, horaireDu, jourLocal } from "@/modules/presences/calcul";
import { reglagesDe } from "@/modules/presences/creation";
import { presencesDuJour } from "@/modules/presences/requetes";

export const metadata: Metadata = { title: "Pointages" };

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

function fmtJour(jour: string): string {
  return new Date(`${jour}T00:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * Les pointages d'un jour au choix. L'équipe les consulte
 * (`presences.consulter`) ; qui administre les pointages
 * (`presences.pointage.administrer`) les corrige ou les supprime.
 */
export default async function PagePointages({ searchParams }: PageProps<"/presences/pointages">) {
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  const administrer = droits.has("presences.pointage.administrer");
  if (!droits.has("presences.consulter") && !administrer) return <AccesRefuse droit="presences.pointage.administrer" />;

  const r = await reglagesDe(session.organizationId);
  const aujourdhui = jourLocal(new Date(), r.fuseau);
  const demande = (await searchParams).jour;
  const jour = typeof demande === "string" && DATE_ISO.test(demande) && demande <= aujourdhui ? demande : aujourdhui;
  const lignes = await presencesDuJour(session.organizationId, jour, r.fuseau);
  const veille = ajouterJours(jour, -1);
  const lendemain = ajouterJours(jour, 1);
  const bouton = "h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]";

  return (
    <>
      <EnTetePage
        titre="Pointages"
        sousTitre={`${fmtJour(jour)} · ${lignes.length} pointage(s)`}
        actions={<BoutonImprimer />}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/presences/pointages?jour=${veille}`} className={bouton}>
          ← Veille
        </Link>
        <form action="/presences/pointages" className="flex items-center gap-2">
          <input name="jour" type="date" defaultValue={jour} max={aujourdhui} required aria-label="Jour" className={CLASSE_CHAMP_COMPACT} />
          <button type="submit" className={bouton}>
            Afficher
          </button>
        </form>
        {jour < aujourdhui && (
          <>
            <Link href={`/presences/pointages?jour=${lendemain}`} className={bouton}>
              Lendemain →
            </Link>
            <Link href="/presences/pointages" className={bouton}>
              Aujourd&apos;hui
            </Link>
          </>
        )}
        {administrer && <p className="text-sm text-[var(--encre-douce)]">Corriger ou supprimer se fait toujours avec un motif.</p>}
      </div>

      <TablePointages
        lignes={lignes}
        fuseau={r.fuseau}
        horaire={horaireDu(r.horaires, jour)}
        tolerance={r.toleranceMinutes}
        administrer={administrer}
        vide="Aucun pointage ce jour-là."
      />
    </>
  );
}
