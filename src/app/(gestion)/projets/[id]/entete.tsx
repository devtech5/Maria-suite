import Link from "next/link";

import { EnTetePage } from "@/components/ui/primitives";

import { OngletsChantier } from "./onglets";

/** Tête des écrans du technicien dans la fiche d'un chantier. */
export function EnTeteChantier({ projet, titre, actif, actions }: { projet: { id: string; code: string; nom: string }; titre: string; actif: React.ComponentProps<typeof OngletsChantier>["actif"]; actions?: React.ReactNode }) {
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/projets/technicien" className="text-marque-600 hover:underline">
          ← Espace technicien
        </Link>
      </p>
      <EnTetePage titre={projet.nom} sousTitre={`${projet.code} · ${titre}`} actions={actions} />
      <OngletsChantier projetId={projet.id} actif={actif} />
    </>
  );
}

export const LIEN_BOUTON = "h-cible inline-flex items-center justify-center rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]";
