import type { Dictionnaire } from "../traduire";

import achatsStock from "./achats-stock.json";
import audit from "./audit.json";
import commercial from "./commercial.json";
import commun from "./commun.json";
import consultants from "./consultants.json";
import finance from "./finance.json";
import messagesGestion from "./messages-gestion.json";
import ordresMission from "./ordres-mission.json";
import pays from "./pays.json";
import projets from "./projets.json";
import support from "./support.json";

/**
 * Anglais. Un fichier par famille d'écrans ; la clé est le texte français
 * exact du code, `{}` y tient la place d'une valeur. Serveur seulement : le
 * navigateur reçoit le tout par `/api/langue/en`, et seulement en anglais.
 */
export const TEXTES_EN: Dictionnaire = { ...achatsStock, ...audit, ...commercial, ...consultants, ...finance, ...messagesGestion, ...ordresMission, ...pays, ...projets, ...support, ...commun };

/** Change avec le contenu : le navigateur garde le fichier sans jamais servir l'ancien. */
export const VERSION_EN: string = (() => {
  let h = 5381;
  for (const [fr, en] of Object.entries(TEXTES_EN)) for (const c of fr + en) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
})();
