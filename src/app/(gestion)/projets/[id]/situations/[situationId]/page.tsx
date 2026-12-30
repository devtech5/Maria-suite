import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { EnTetePage, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmt, fmtDateIso, fmtTauxBp } from "@/lib/format";
import { facturesDesSituations } from "@/modules/facturation/situations";
import { situationDe } from "@/modules/projets/situations";
import type { Cumul } from "@/modules/projets/situations-regles";
import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { identiteEntreprise } from "@/lib/identite";
import { nomDevise, symboleCourt } from "@/lib/reglages";
import { nomTaxe } from "@/lib/pays";

export const metadata: Metadata = { title: "Situation de travaux" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Décompte d'une situation : cumul à date, cumul précédent, et ce que cette situation fait payer. */
export default async function PageSituation({ params }: PageProps<"/projets/[id]/situations/[situationId]">) {
  const { id, situationId } = await params;
  if (!UUID.test(id) || !UUID.test(situationId)) notFound();
  const session = await exigerEntreprise();
  const s = await situationDe(session.organizationId, situationId);
  if (!s || s.projetId !== id) notFound();
  const { decompte: d, conditions: c } = s;

  const lignes: { libelle: string; cle: keyof Cumul; signe: 1 | -1; precision?: string }[] = [
    { libelle: "Travaux exécutés HT", cle: "travauxHt", signe: 1 },
    { libelle: nomTaxe(), cle: "tva", signe: 1, precision: fmtTauxBp(c.tauxTvaBp) },
    { libelle: "Retenue de garantie", cle: "retenue", signe: -1, precision: `${fmtTauxBp(c.tauxRetenueBp)} du HT` },
    { libelle: "Remboursement de l'avance", cle: "remboursementAvance", signe: -1 },
    { libelle: "Net à payer TTC", cle: "netAPayer", signe: 1 },
  ];

  const [identite, factures] = await Promise.all([identiteEntreprise(session.organizationId), facturesDesSituations(session.organizationId, s.projetId)]);
  const facture = factures.get(s.id) ?? null;

  return (
    <>
      <EnTeteImpression identite={identite} />
      <p className="mb-2 text-sm print:hidden">
        <Link href={`/projets/${id}`} className="text-marque-600 hover:underline">
          ← {s.projet.code} — {s.projet.nom}
        </Link>
      </p>
      <EnTetePage
        titre={`Situation de travaux n° ${s.rang} — ${s.numero}`}
        sousTitre={`Projet ${s.projet.code} — ${s.projet.nom}${s.projet.clientNom ? ` · maître d'ouvrage ${s.projet.clientNom}` : ""} · travaux arrêtés au ${fmtDateIso(s.arreteeAu)}`}
        actions={
          <div className="print:hidden">
            <BoutonImprimer />
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {s.annulee && <Pastille ton="danger">Annulée : {s.motifAnnulation}</Pastille>}
        <Pastille>Avancement {fmtTauxBp(d.avancementBp)}</Pastille>
        {!s.annulee &&
          (facture ? (
            <span className="print:hidden">
              <Pastille ton={facture.regle >= facture.netAPayer ? "valide" : "marque"}>
                Facture {facture.numero} · net {fmt(facture.netAPayer)} {symboleCourt()} · encaissé {fmt(facture.regle)} {symboleCourt()}
              </Pastille>
            </span>
          ) : (
            <span className="print:hidden">
              <Pastille ton="alerte">À facturer</Pastille>
            </span>
          ))}
      </div>

      <Tableau>
        <thead>
          <tr>
            <Th>En {nomDevise()}</Th>
            <Th aligne="droite">Cumul à date</Th>
            <Th aligne="droite">Situations précédentes</Th>
            <Th aligne="droite">Cette situation</Th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.cle}>
              <Td fort={l.cle === "netAPayer"}>
                {l.libelle}
                {l.precision && <span className="ml-1 text-xs text-[var(--encre-faible)]">({l.precision})</span>}
              </Td>
              <Td aligne="droite" chiffres fort={l.cle === "netAPayer"}>
                {fmt(l.signe * d.cumul[l.cle])}
              </Td>
              <Td aligne="droite" chiffres fort={l.cle === "netAPayer"}>
                {fmt(l.signe * d.precedent[l.cle])}
              </Td>
              <Td aligne="droite" chiffres fort={l.cle === "netAPayer"}>
                {fmt(l.signe * d.periode[l.cle])}
              </Td>
            </tr>
          ))}
        </tbody>
      </Tableau>

      <dl className="mt-5 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-[var(--encre-faible)]">Montant du marché HT</dt>
          <dd className="chiffres font-medium">{fmt(c.montantMarcheHt)}</dd>
        </div>
        <div>
          <dt className="text-[var(--encre-faible)]">Retenue de garantie cumulée</dt>
          <dd className="chiffres font-medium">{fmt(d.cumul.retenue)}</dd>
        </div>
        {c.avanceDemarrage > 0 && (
          <>
            <div>
              <dt className="text-[var(--encre-faible)]">Avance de démarrage HT</dt>
              <dd className="chiffres font-medium">
                {fmt(c.avanceDemarrage)} — remboursée de {fmtTauxBp(c.remboursementDebutBp)} à {fmtTauxBp(c.remboursementFinBp)} du marché
              </dd>
            </div>
            <div>
              <dt className="text-[var(--encre-faible)]">Avance restant à rembourser</dt>
              <dd className="chiffres font-medium">{fmt(d.avanceRestante)}</dd>
            </div>
          </>
        )}
      </dl>
      {s.observations && <p className="mt-5 whitespace-pre-line text-sm">{s.observations}</p>}
      <PiedImpression identite={identite} />
    </>
  );
}
