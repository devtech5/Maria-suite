import type { Metadata } from "next";

import { ListeCorrections } from "@/components/audit-interne/corrections";
import { FormulaireCorrection } from "@/components/audit-interne/formulaires";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { membresEntreprise } from "@/modules/archives/requetes";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { correctionsDe } from "@/modules/audit-interne/requetes";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Corrections de l'audit" };

const ORDRE = { en_retard: 0, persiste: 1, en_cours: 2, declaree: 3, resolue: 4, abandonnee: 5 } as const;

export default async function PageCorrections() {
  const { session, acteur } = await sessionAudit();
  const aujourdhui = jourLocal(new Date());
  const [liste, membres] = await Promise.all([correctionsDe(session.organizationId, acteur, aujourdhui), acteur.auditer ? membresEntreprise(session.organizationId) : []]);
  return (
    <>
      <EnTetePage
        titre="Corrections"
        sousTitre={acteur.auditer ? "Qui corrige quoi, et pour quand. Une correction déclarée faite est relue sur les pièces." : "Celles qui vous sont confiées."}
        actions={acteur.auditer ? <FormulaireCorrection membres={membres} echeance={ajouterJours(aujourdhui, 15)} /> : undefined}
      />
      {liste.length === 0 ? (
        <EtatVide titre="Aucune correction confiée" message="Ouvrez un constat, puis « Confier une correction » : la personne est prévenue, et rappelée si la date passe." />
      ) : (
        <ListeCorrections liste={liste.sort((a, b) => ORDRE[a.verification] - ORDRE[b.verification])} acteur={acteur} membres={membres} />
      )}
    </>
  );
}
