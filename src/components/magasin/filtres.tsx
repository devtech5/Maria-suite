"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";

export interface Filtre {
  nom: string;
  libelle: string;
  options: readonly { valeur: string; libelle: string }[];
}

/** Des listes déroulantes qui s'écrivent dans l'adresse : un filtre se partage et survit au retour. */
export function Filtres({ filtres }: { filtres: readonly Filtre[] }) {
  const routeur = useRouter();
  const chemin = usePathname();
  const recherche = useSearchParams();
  return (
    <div className="mb-4 flex flex-wrap gap-2 print:hidden">
      {filtres.map((f) => (
        <select
          key={f.nom}
          aria-label={f.libelle}
          value={recherche.get(f.nom) ?? ""}
          onChange={(e) => {
            const suite = new URLSearchParams(recherche);
            if (e.target.value) suite.set(f.nom, e.target.value);
            else suite.delete(f.nom);
            routeur.replace(suite.size ? `${chemin}?${suite}` : chemin);
          }}
          className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1 basis-40 sm:flex-none`}
        >
          <option value="">{f.libelle}</option>
          {f.options.map((o) => (
            <option key={o.valeur} value={o.valeur}>
              {o.libelle}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}
