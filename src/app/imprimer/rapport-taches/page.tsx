import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentRapportPeriode, type DonneesRapportPeriode } from "@/components/taches/document-rapport-periode";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { attendus, maintenantPour, rapportsPeriode, tachesCreees, tachesEnRetard } from "@/modules/taches/rapports";
import {
  ajouterJours,
  estJour,
  joursOuvres,
  jourLisible,
  jourSeul,
  lignesDeStatut,
  manquants,
  recapParService,
  semaineDe,
} from "@/modules/taches/rapports-regles";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheRapportTaches } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Rapport des tâches" };

/**
 * Le récap des tâches d'un jour, ou le rapport global de la semaine (lundi
 * au vendredi, imprimé le vendredi après le travail pour la réunion de
 * direction du lundi), sur papier à en-tête. `?periode=jour|semaine&jour=AAAA-MM-JJ`.
 * Réservé à qui suit les rapports.
 */
export default async function RapportTachesImprime({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!moduleOuvert("taches")) notFound();
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const droits = await droitsActifs();
  if (!droits.has("taches.rapport.suivre")) return <AccesRefuse droit="taches.rapport.suivre" />;

  const p = await searchParams;
  const { jour: aujourdhui } = await maintenantPour(org);
  const jour = typeof p.jour === "string" && estJour(p.jour) && p.jour <= aujourdhui ? p.jour : aujourdhui;
  const genre = p.periode === "jour" ? "jour" : "semaine";
  const periode = genre === "jour" ? jourSeul(jour) : semaineDe(jour);
  const fin = periode.au < aujourdhui ? periode.au : aujourdhui;

  const [qui, rapports, retards, creees, identite] = await Promise.all([
    attendus(org),
    rapportsPeriode(org, periode.du, periode.au),
    tachesEnRetard(org, ajouterJours(fin, 1)),
    tachesCreees(org, periode.du, periode.au),
    identiteEntreprise(org),
  ]);
  const jours = joursOuvres(periode.du, periode.au, aujourdhui);
  const { services, total } = recapParService(rapports, qui, jours);
  const lundi = ajouterJours(periode.au, 3);

  const d: DonneesRapportPeriode = {
    periode,
    joursOuvres: jours,
    services,
    total,
    creees,
    terminees: lignesDeStatut(rapports, "terminee", 30),
    bloquees: lignesDeStatut(rapports, "bloquee", 20),
    retards,
    sansRapport: genre === "jour" ? manquants(qui, rapports, jour) : undefined,
    reunion: genre === "semaine" ? jourLisible(lundi) : null,
  };

  const etat = await visasDeFiche(ficheRapportTaches(await titulairesVisas(org), genre, periode.du, periode.au, [d.terminees, d.bloquees]));
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/taches/rapports?jour=${jour}`}>Suivi des rapports</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentRapportPeriode identite={identite} d={d} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
