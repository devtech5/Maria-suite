import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import type { visasDeFiche } from "@/modules/documents/visas/ecran";

/** Le cadre d'impression commun aux fiches du technicien : retour, signatures, aperçu A4. */
export function PageImpression({ retour, libelle, etat, children }: { retour: string; libelle: string; etat: Awaited<ReturnType<typeof visasDeFiche>>; children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={retour}>{libelle}</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>{children}</ApercuA4>
    </main>
  );
}
