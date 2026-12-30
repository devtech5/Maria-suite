import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ListeSignes } from "@/components/signatures/liste-signes";
import { CarteIndicateur, CLASSE_CHAMP_COMPACT, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { lireFiltresListe } from "@/lib/recherche";
import { estTypeRegistre, lireRegistre, TYPES_REGISTRE } from "@/modules/documents/visas/registre";
import { peutReglerCircuits } from "@/modules/documents/visas/regles";

export const metadata: Metadata = { title: "Documents signés" };

const LIEN = "inline-flex h-cible items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]";
/** Au-delà, l'écran s'arrête ; l'impression sort tout. */
const AFFICHES = 200;

/**
 * Le registre de tout ce qui a été signé dans l'application : fiches,
 * documents déposés, procès-verbaux. Qui n'a pas le droit du registre n'y
 * retrouve que ce qu'il a signé ou fait signer.
 */
export default async function PageDocumentsSignes({ searchParams }: PageProps<"/signatures">) {
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  if (!droits.has("documents.signature.signer")) return <AccesRefuse droit="documents.signature.signer" />;
  const tout = droits.has("documents.signature.registre");
  const p = await searchParams;
  const filtres = lireFiltresListe(p);
  const type = estTypeRegistre(p.type) ? p.type : null;
  const r = await lireRegistre(session.organizationId, session.userId, tout, filtres, type, droits.has("discipline.consulter"));
  const adresse = new URLSearchParams({ ...(filtres.q && { q: filtres.q }), ...(type && { type }), ...(filtres.periode.du && { du: filtres.periode.du }), ...(filtres.periode.au && { au: filtres.periode.au }) }).toString();

  return (
    <>
      <EnTetePage
        titre="Documents signés"
        sousTitre={tout ? "Tout ce qui a été signé dans l'entreprise" : "Ce que vous avez signé ou fait signer"}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/a-signer" className={LIEN}>
              À signer
            </Link>
            {peutReglerCircuits(droits) && (
              <Link href="/signatures/circuits" className={LIEN}>
                Circuits de signature
              </Link>
            )}
            <Link href={`/imprimer/registre-signatures${adresse ? `?${adresse}` : ""}`} className={LIEN}>
              Imprimer le registre
            </Link>
          </div>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <CarteIndicateur libelle="Documents signés" valeur={String(r.documents.length)} />
        <CarteIndicateur libelle="Signatures" valeur={String(r.signatures)} />
        <CarteIndicateur libelle="Signataires" valeur={String(r.signataires)} />
        <CarteIndicateur libelle="Signatures retirées" valeur={String(r.retirees)} ton={r.retirees ? "alerte" : "neutre"} />
      </div>
      <Recherche
        valeur={filtres.q}
        placeholder="Numéro, objet, signataire…"
        chemin="/signatures"
        periode={{ ...filtres.periode, libelle: "Signés" }}
        filtres={
          <select name="type" defaultValue={type ?? ""} aria-label="Type de document" className={CLASSE_CHAMP_COMPACT}>
            <option value="">Tous les documents</option>
            {Object.entries(TYPES_REGISTRE).map(([cle, libelle]) => (
              <option key={cle} value={cle}>
                {libelle}
              </option>
            ))}
          </select>
        }
      />
      {r.documents.length === 0 ? (
        <EtatVide titre="Aucun document signé" message={filtres.actif || type ? "Rien ne correspond à cette recherche." : "Les fiches et documents signés dans l'application se rangeront ici d'eux-mêmes."} />
      ) : (
        <ListeSignes documents={r.documents.slice(0, AFFICHES)} />
      )}
      {(r.documents.length > AFFICHES || r.tronque) && (
        <p className="mt-3 text-sm text-[var(--encre-douce)]">
          {r.tronque ? "Le registre dépasse 3 000 signatures : choisissez une période pour tout voir." : `Les ${AFFICHES} plus récents sur ${r.documents.length}. Imprimez le registre, ou choisissez une période, pour voir le reste.`}
        </p>
      )}
    </>
  );
}
