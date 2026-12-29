"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type CSSProperties } from "react";

import { DUREE_BIENVENUE_MS } from "@/lib/bienvenue";

/**
 * Ouvre l'écran suivant une fois le message lu. `replace` et non `push` : le
 * bouton Retour ne doit pas rejouer la bienvenue. « Continuer » passe tout de
 * suite, et reste un vrai lien si le minuteur ne part pas.
 */
export function Passage({ destination }: { destination: string }) {
  const routeur = useRouter();

  useEffect(() => {
    const minuteur = setTimeout(() => routeur.replace(destination), DUREE_BIENVENUE_MS);
    return () => clearTimeout(minuteur);
  }, [routeur, destination]);

  return (
    <>
      <span aria-hidden className="mt-8 block h-0.5 w-40 overflow-hidden rounded-full bg-white/15">
        <span className="notification-delai block h-full bg-or" style={{ "--delai": `${DUREE_BIENVENUE_MS}ms` } as CSSProperties} />
      </span>
      <Link
        href={destination}
        replace
        className="mt-6 inline-flex h-cible items-center rounded-xl px-5 text-sm font-semibold text-white/80 outline-none hover:text-white focus-visible:ring-4 focus-visible:ring-or/50"
      >
        Continuer
      </Link>
    </>
  );
}
