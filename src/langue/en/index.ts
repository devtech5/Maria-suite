import type { Dictionnaire } from "../traduire";

import achatsStock from "./achats-stock.json";
import commercial from "./commercial.json";
import commun from "./commun.json";
<<<<<<< HEAD
import discipline from "./discipline.json";
=======
import consultants from "./consultants.json";
>>>>>>> origin/main
import finance from "./finance.json";
import messagesGestion from "./messages-gestion.json";
import pays from "./pays.json";
import projets from "./projets.json";

/**
 * Anglais. Un fichier par famille d'écrans ; la clé est le texte français
 * exact du code, `{}` y tient la place d'une valeur. Serveur seulement : le
 * navigateur reçoit le tout par `/api/langue/en`, et seulement en anglais.
 */
<<<<<<< HEAD
export const TEXTES_EN: Dictionnaire = { ...achatsStock, ...commercial, ...discipline, ...finance, ...messagesGestion, ...pays, ...projets, ...commun };
=======
export const TEXTES_EN: Dictionnaire = { ...achatsStock, ...commercial, ...consultants, ...finance, ...messagesGestion, ...pays, ...projets, ...commun };
>>>>>>> origin/main

/** Change avec le contenu : le navigateur garde le fichier sans jamais servir l'ancien. */
export const VERSION_EN: string = (() => {
  let h = 5381;
  for (const [fr, en] of Object.entries(TEXTES_EN)) for (const c of fr + en) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
})();
