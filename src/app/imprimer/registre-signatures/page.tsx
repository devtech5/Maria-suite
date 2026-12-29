import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { ApercuA4, FeuilleA4 } from "@/components/impression/feuille-a4";
import { precisionSignature } from "@/components/signatures/liste-signes";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { tracer } from "@/lib/audit";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { lireFiltresListe } from "@/lib/recherche";
import { estTypeRegistre, lireRegistre, TYPES_REGISTRE } from "@/modules/documents/visas/registre";
import { referenceVisa } from "@/modules/documents/visas/regles";

export const metadata: Metadata = { title: "Registre des documents signés" };

const MOMENT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" });
const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" });
const jour = (d: string) => d.split("-").reverse().join("/");

/** Le registre des documents signés sur papier à en-tête, avec les filtres et les droits de l'écran. */
export default async function ImpressionRegistre({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!moduleOuvert("documents")) notFound();
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  if (!droits.has("documents.signature.signer")) return <AccesRefuse droit="documents.signature.signer" />;
  const tout = droits.has("documents.signature.registre");
  const p = await searchParams;
  const filtres = lireFiltresListe(p);
  const type = estTypeRegistre(p.type) ? p.type : null;
  const [r, identite] = await Promise.all([lireRegistre(session.organizationId, session.userId, tout, filtres, type), identiteEntreprise(session.organizationId)]);
  await tracer({ action: "signatures.registre.imprimer", entite: "registre_signatures", apres: { documents: r.documents.length, q: filtres.q || undefined, type: type ?? undefined, ...filtres.periode } });
  const { du, au } = filtres.periode;
  const portee = [
    du && au ? `Du ${jour(du)} au ${jour(au)}` : du ? `Depuis le ${jour(du)}` : au ? `Jusqu'au ${jour(au)}` : null,
    type && TYPES_REGISTRE[type],
    filtres.q && `Recherche : « ${filtres.q} »`,
    !tout && `Documents signés ou fait signer par ${session.nom}`,
  ].filter(Boolean);
  const cellule = "border border-black/30 px-[1.8mm] py-[1.2mm] align-top";

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/signatures">Documents signés</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
          <TitreDocument identite={identite}>
            <p className="text-[14pt] font-bold uppercase tracking-wide">Registre des documents signés</p>
            <p className="text-[9pt]">Arrêté au {JOUR.format(new Date())}</p>
            {portee.length > 0 && <p className="text-[9pt]">{portee.join(" · ")}</p>}
          </TitreDocument>
          <p className="mt-[5mm] text-[9pt]">
            {r.documents.length} document{r.documents.length > 1 ? "s" : ""}, {r.signatures} signature{r.signatures > 1 ? "s" : ""}, {r.signataires} signataire{r.signataires > 1 ? "s" : ""}
            {r.retirees > 0 && `, ${r.retirees} signature${r.retirees > 1 ? "s" : ""} retirée${r.retirees > 1 ? "s" : ""}`}.
            {r.tronque && " Registre limité aux 3 000 signatures les plus récentes : choisissez une période plus courte."}
          </p>
          {r.documents.length === 0 ? (
            <p className="mt-[8mm] text-center text-[10pt] text-black/60">Aucun document signé.</p>
          ) : (
            <table className="mt-[3mm] w-full border-collapse text-[8pt] leading-[10.5pt]">
              <thead className="[display:table-header-group]">
                <tr className="bg-black/5 text-left">
                  <th className={cellule}>Document</th>
                  <th className={`${cellule} w-[62mm]`}>Signataire</th>
                  <th className={`${cellule} w-[25mm]`}>Signé le</th>
                  <th className={`${cellule} w-[18mm]`}>Réf.</th>
                </tr>
              </thead>
              {r.documents.map((d) => (
                <tbody key={d.cle} className="[break-inside:avoid]">
                  {d.signatures.map((s, i) => (
                    <tr key={s.id}>
                      {i === 0 && (
                        <td className={cellule} rowSpan={d.signatures.length}>
                          <span className="font-semibold">
                            {TYPES_REGISTRE[d.type]} {d.numero}
                          </span>
                          <span className="block text-black/70">{d.titre}</span>
                        </td>
                      )}
                      <td className={cellule}>
                        <span className={s.retireeLe ? "line-through" : "font-semibold"}>{s.nom}</span>
                        <span className="block text-[7pt] text-black/60">{precisionSignature(s)}</span>
                      </td>
                      <td className={cellule}>{MOMENT.format(s.signeLe)}</td>
                      <td className={`${cellule} font-mono text-[7pt]`}>{referenceVisa(s.id)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          )}
        </FeuilleA4>
      </ApercuA4>
    </main>
  );
}
