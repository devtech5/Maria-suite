"use client";

import { useSyncExternalStore } from "react";

/**
 * Les compteurs relevés par la cloche (notifications, messages non lus),
 * partagés avec la barre d'onglets du téléphone : un seul relevé, deux
 * affichages.
 */
export interface Compteurs {
  nonLues: number;
  messages: number | null;
}

const vide: Compteurs = { nonLues: 0, messages: null };
let courant: Compteurs = vide;
const abonnes = new Set<() => void>();

export function publierCompteurs(suivant: Compteurs) {
  if (suivant.nonLues === courant.nonLues && suivant.messages === courant.messages) return;
  courant = suivant;
  abonnes.forEach((a) => a());
}

export function useCompteurs(): Compteurs {
  return useSyncExternalStore(
    (rappel) => {
      abonnes.add(rappel);
      return () => abonnes.delete(rappel);
    },
    () => courant,
    () => vide,
  );
}
