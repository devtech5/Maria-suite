/**
 * Installer Maria Suite comme une application, sur chaque appareil.
 *
 * La même application web (manifeste `app/manifest.ts`, service worker
 * `public/sw.js`) s'installe partout, mais chaque navigateur a son chemin :
 *
 * - Chrome, Edge, Brave, Opera (Android, Windows, Mac, Linux) proposent une
 *   invite que l'application peut ouvrir d'un bouton (`beforeinstallprompt`).
 * - Safari (iPhone, iPad, Mac) n'a pas d'invite : on montre où cliquer.
 * - Firefox ordinateur ne sait pas installer une application web : on
 *   conseille un autre navigateur.
 *
 * Ce fichier ne touche pas au navigateur : il reconnaît la plateforme à
 * partir de l'agent utilisateur et rend les étapes à afficher. Testé seul.
 */

export type PlateformeInstallation =
  | "iphone"
  | "android"
  | "mac-safari"
  | "ordinateur-chromium"
  | "firefox"
  | "inconnue";

export interface IndicesNavigateur {
  userAgent: string;
  /** `navigator.maxTouchPoints` : un iPad récent se présente comme un Mac. */
  pointsTactiles?: number;
}

export function plateformeInstallation({ userAgent, pointsTactiles = 0 }: IndicesNavigateur): PlateformeInstallation {
  const ua = userAgent;
  const ipadEnMac = /Macintosh/.test(ua) && pointsTactiles > 1;
  // Tous les navigateurs d'iPhone et d'iPad sont des Safari déguisés : depuis
  // iOS 16.4, chacun passe par le même menu « Partager ».
  if (/iPhone|iPad|iPod/.test(ua) || ipadEnMac) return "iphone";
  if (/Android/.test(ua)) {
    // Firefox Android sait installer, par son menu, comme Chrome.
    return "android";
  }
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Edg\/|OPR\/|Chrome\/|Chromium\//.test(ua)) return "ordinateur-chromium";
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && /Version\//.test(ua)) return "mac-safari";
  return "inconnue";
}

export interface GuideInstallation {
  titre: string;
  etapes: string[];
  /** Remarque après les étapes, s'il y en a une. */
  note?: string;
}

export const GUIDES_INSTALLATION: Record<PlateformeInstallation, GuideInstallation> = {
  iphone: {
    titre: "Installer sur iPhone ou iPad",
    etapes: [
      "Ouvrez l'adresse de ce site dans Safari.",
      "Touchez le bouton Partager (le carré avec une flèche vers le haut).",
      "Choisissez « Sur l'écran d'accueil », puis « Ajouter ».",
    ],
    note: "L'icône de l'application apparaît sur l'écran d'accueil et s'ouvre en plein écran.",
  },
  android: {
    titre: "Installer sur Android",
    etapes: [
      "Ouvrez l'adresse de ce site dans Chrome.",
      "Touchez le menu ⋮ en haut à droite.",
      "Choisissez « Installer l'application » (ou « Ajouter à l'écran d'accueil »).",
    ],
    note: "L'application rejoint la liste des applications du téléphone.",
  },
  "mac-safari": {
    titre: "Installer sur Mac (Safari)",
    etapes: [
      "Dans la barre de menus, ouvrez « Fichier ».",
      "Choisissez « Ajouter au Dock… », puis « Ajouter ».",
    ],
    note: "L'application s'ouvre alors depuis le Dock et le Launchpad, dans sa propre fenêtre.",
  },
  "ordinateur-chromium": {
    titre: "Installer sur l'ordinateur",
    etapes: [
      "Dans la barre d'adresse, cliquez sur l'icône d'installation (un écran avec une flèche), à droite.",
      "Sinon : menu ⋮ du navigateur, puis « Caster, enregistrer et partager » > « Installer la page en tant qu'application » (Chrome) ou « Applications » > « Installer ce site en tant qu'application » (Edge).",
      "Confirmez avec « Installer ».",
    ],
    note: "Windows : l'application rejoint le menu Démarrer. Mac : le dossier Applications. Linux : le menu des applications.",
  },
  firefox: {
    titre: "Installer sur l'ordinateur",
    etapes: [
      "Firefox ne sait pas installer une application web sur ordinateur.",
      "Ouvrez l'adresse de ce site dans Chrome ou Edge (ou Safari sur Mac), puis installez depuis le menu de votre compte.",
    ],
  },
  inconnue: {
    titre: "Installer l'application",
    etapes: [
      "Ouvrez l'adresse de ce site dans Chrome, Edge ou Safari.",
      "Cherchez « Installer l'application » ou « Sur l'écran d'accueil » dans le menu du navigateur.",
    ],
  },
};

/** Badge sur l'icône de l'application installée : borné comme celui de la cloche. */
export function valeurBadge(nonLues: number, messages: number | null): number {
  const total = Math.max(0, nonLues) + Math.max(0, messages ?? 0);
  return Math.min(total, 99);
}
