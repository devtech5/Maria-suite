"use client";

import { useEffect } from "react";

import { traduire } from "./traduire";

/** Next écrit le titre de l'onglet lui-même, hors de nos balises : on le traduit après lui. */
export function TitreOnglet() {
  useEffect(() => {
    const poser = () => {
      const morceaux = document.title.split(" · ");
      const titre = [traduire(morceaux[0]), ...morceaux.slice(1)].join(" · ");
      if (titre !== document.title) document.title = titre;
    };
    poser();
    const veille = new MutationObserver(poser);
    veille.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => veille.disconnect();
  }, []);
  return null;
}
