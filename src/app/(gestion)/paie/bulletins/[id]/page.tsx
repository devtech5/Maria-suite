import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BulletinDocument } from "@/components/paie/bulletin-document";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { exigerEntreprise } from "@/lib/auth/dal";
import { identiteEntreprise } from "@/lib/identite";
import { libelleMois } from "@/modules/paie/calcul";
import { bulletinDetail, bulletinsNumerotes, complementsBulletin } from "@/modules/paie/requetes";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheBulletin } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { fuseauEntreprise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Bulletin de paie" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIEN = "h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm font-medium hover:bg-[var(--surface-creuse)]";

/**
 * Aperçu du bulletin dans l'application : la feuille A4 telle qu'elle
 * s'imprimera, avec de quoi passer au bulletin suivant du mois. L'impression
 * ne sort que la feuille, sans la barre du haut ni les boutons.
 *
 * Seul un bulletin validé, donc numéroté, s'affiche : un brouillon se
 * recalcule encore et ne doit pas circuler.
 */
export default async function PageBulletin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const detail = await bulletinDetail(session.organizationId, id);
  if (!detail?.bulletin.numero || !detail.periode?.baremeApplique) notFound();

  const [identite, mois, complements] = await Promise.all([
    identiteEntreprise(session.organizationId),
    bulletinsNumerotes(session.organizationId, detail.periode.id),
    complementsBulletin(session.organizationId, detail.bulletin, detail.periode.mois),
  ]);
  const rang = mois.findIndex((b) => b.id === id);
  const precedent = rang > 0 ? mois[rang - 1] : null;
  const suivant = rang >= 0 && rang < mois.length - 1 ? mois[rang + 1] : null;

  const etat = await visasDeFiche(ficheBulletin(await titulairesVisas(session.organizationId), { ...detail.bulletin, numero: detail.bulletin.numero }, libelleMois(detail.periode.mois)));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link href={`/paie?mois=${detail.periode.mois}`} className="text-sm text-[var(--encre-douce)] hover:underline">
            ← Paie de {libelleMois(detail.periode.mois)}
          </Link>
          <h1 className="mt-1 text-lg font-semibold">
            {detail.bulletin.nom} <span className="chiffres text-sm font-normal text-[var(--encre-faible)]">· {detail.bulletin.numero}</span>
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {precedent ? (
            <Link href={`/paie/bulletins/${precedent.id}`} className={LIEN} title={precedent.nom}>
              ← Précédent
            </Link>
          ) : null}
          {mois.length > 1 && (
            <span className="chiffres text-xs text-[var(--encre-faible)]">
              {rang + 1} / {mois.length}
            </span>
          )}
          {suivant ? (
            <Link href={`/paie/bulletins/${suivant.id}`} className={LIEN} title={suivant.nom}>
              Suivant →
            </Link>
          ) : null}
          <BoutonImprimer />
        </div>
      </div>

      {detail.bulletin.annuleLe && (
        <p role="note" className="mb-4 rounded-xl border-l-4 border-danger-500 bg-danger-50 px-4 py-3 text-sm font-semibold text-danger-600">
          BULLETIN ANNULÉ le {detail.bulletin.annuleLe.toLocaleDateString("fr-FR", { timeZone: fuseauEntreprise() })} — {detail.bulletin.motifAnnulation}. Il ne vaut plus
          paiement ni déclaration ; sa part de l&apos;écriture de paie est contrepassée ({detail.bulletin.annulationEcriture}).
        </p>
      )}
      <BarreVisas etat={etat} />
      <ApercuA4>
        <BulletinDocument detail={detail} identite={identite} complements={complements} visas={etat.cases} />
      </ApercuA4>
    </>
  );
}
