import type { Metadata } from "next";
import Link from "next/link";

import { ListePieces } from "@/components/comptabilite/chantiers";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { chantiersImputables, piecesImputables } from "@/modules/comptabilite/chantiers";
import { SOURCES_IMPUTABLES, sourceConnue, type SourceImputable } from "@/modules/comptabilite/chantiers-regles";

export const metadata: Metadata = { title: "Imputer les pièces" };

const LIMITE = 200;
const classeFiltre = (actif: boolean) =>
  `shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${actif ? "bg-marque-600 text-white" : "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`;

/**
 * Les pièces qui ne disent pas leur chantier, à lui rattacher : factures
 * fournisseurs, bons de caisse, avances justifiées, sorties de stock et
 * versements de clients. Une pièce laissée sans chantier reste en frais généraux.
 */
export default async function PageImputer({ searchParams }: PageProps<"/comptabilite/chantiers/imputer">) {
  const session = await exigerEntreprise();
  const params = await searchParams;
  const source: SourceImputable | null = typeof params.source === "string" && sourceConnue(params.source) ? params.source : null;
  const etat = params.etat === "imputees" ? "imputees" : "a_imputer";
  const [pieces, chantiers, gerer] = await Promise.all([
    piecesImputables(session.organizationId, { etat, source, limite: LIMITE }),
    chantiersImputables(session.organizationId),
    peut("comptabilite.ecriture.enregistrer"),
  ]);
  const lien = (e: string, s: string | null) => `/comptabilite/chantiers/imputer?etat=${e}${s ? `&source=${s}` : ""}`;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/comptabilite/chantiers" className="text-marque-600 hover:underline">
          ← Rentabilité des chantiers
        </Link>
      </p>
      <EnTetePage titre="Imputer les pièces" sousTitre="Rattachez chaque pièce à son chantier. Sans chantier, elle reste en frais généraux." />

      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        <Link href={lien("a_imputer", source)} className={classeFiltre(etat === "a_imputer")}>
          Sans chantier
        </Link>
        <Link href={lien("imputees", source)} className={classeFiltre(etat === "imputees")}>
          Imputées
        </Link>
      </div>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <Link href={lien(etat, null)} className={classeFiltre(source === null)}>
          Toutes
        </Link>
        {Object.entries(SOURCES_IMPUTABLES).map(([cle, libelle]) => (
          <Link key={cle} href={lien(etat, cle)} className={classeFiltre(source === cle)}>
            {libelle}
          </Link>
        ))}
      </div>

      {pieces.length === 0 ? (
        <EtatVide
          titre={etat === "a_imputer" ? "Rien à imputer" : "Aucune pièce imputée"}
          message={etat === "a_imputer" ? "Toutes les pièces de cette liste ont leur chantier." : "Choisissez un chantier sur une pièce de la liste « Sans chantier »."}
        />
      ) : (
        <>
          <ListePieces pieces={pieces} chantiers={chantiers} gerer={gerer} />
          {pieces.length === LIMITE && <p className="mt-2 text-xs text-[var(--encre-faible)]">Les {LIMITE} plus récentes sont affichées : filtrez par type de pièce pour voir les autres.</p>}
        </>
      )}
      {chantiers.length === 0 && <p className="mt-3 text-sm text-alerte-600">Aucun chantier ouvert : créez-le d&apos;abord dans Terrain › Projets.</p>}
    </>
  );
}
