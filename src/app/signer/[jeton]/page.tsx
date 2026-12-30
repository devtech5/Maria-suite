import type { Metadata } from "next";

import { EmblemeMaria, SignatureMaria } from "@/components/coque/signature";
import { EcranSignature } from "@/components/signatures/ecran-signature";
import { seuilSignature } from "@/modules/documents/signatures/donnees";
import { nomApplication } from "@/lib/reglages";

// `no-referrer` : l'adresse EST la clé ; elle ne part vers aucun autre site.
export const metadata: Metadata = { title: "Signer un document", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * Signature par un extérieur — prestataire, client, fournisseur — depuis son
 * lien personnel, sans compte. Le lien signé fait foi, le code de sécurité
 * aussi quand il y en a un ; chaque geste les revérifie.
 */
export default async function PageSigner({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton: brut } = await params;
  const jeton = decodeURIComponent(brut);
  const seuil = await seuilSignature({ par: "lien", jeton });
  return (
    <main className="flex min-h-dvh flex-col bg-[var(--fond)] px-4 pt-5">
      <header className="mx-auto mb-5 flex w-full max-w-3xl items-center gap-3">
        <EmblemeMaria className="size-10" />
        <p className="text-sm font-semibold">{seuil?.entreprise ?? nomApplication()}</p>
      </header>
      <div className="flex-1">
        {seuil ? (
          <EcranSignature cle={{ jeton }} seuil={seuil} />
        ) : (
          <div className="mx-auto max-w-md rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-6">
            <h1 className="text-xl font-bold">Ce lien n&apos;est plus valable</h1>
            <p className="mt-2 text-[var(--encre-douce)]">Il a été remplacé, ou recopié en partie. Demandez-en un nouveau à la personne qui vous a écrit.</p>
          </div>
        )}
      </div>
      <SignatureMaria className="mt-8" />
    </main>
  );
}
