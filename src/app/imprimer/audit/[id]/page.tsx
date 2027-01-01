import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentAudit } from "@/components/audit-interne/document-audit";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { auditsDe } from "@/modules/audit-interne/requetes";

export const metadata: Metadata = { title: "Rapport d'audit interne" };

export default async function AuditImprime({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!moduleOuvert("audit")) notFound();
  const { session, acteur } = await sessionAudit();
  if (!acteur.auditer) return <AccesRefuse droit="audit.consulter" />;
  const [audits, identite] = await Promise.all([auditsDe(session.organizationId), identiteEntreprise(session.organizationId)]);
  const rang = audits.findIndex((a) => a.id === id);
  if (rang < 0) notFound();
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/audit/historique">Audits arrêtés</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <DocumentAudit identite={identite} audit={audits[rang]} precedent={audits[rang + 1] ?? null} />
      </ApercuA4>
    </main>
  );
}
