import type { MetadataRoute } from "next";

import { imageMarque } from "@/lib/marque";
import { nomApplication, reglages } from "@/lib/reglages";

/**
 * Manifeste de l'application installable (PWA).
 *
 * Servi par Next à `/manifest.webmanifest` et lié dans chaque page. Avec le
 * service worker (`public/sw.js`), il rend Maria Suite installable sur
 * l'écran d'accueil d'un téléphone ou comme application de bureau : fenêtre
 * à part, sans barre d'adresse, icône de la marque.
 */
const ICONE_RACCOURCI = { src: "/pwa/icone-192.png", sizes: "192x192", type: "image/png" };

/** À la demande : le nom de l'application vient de l'entreprise installée. */
export const dynamic = "force-dynamic";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: nomApplication(),
    short_name: nomApplication(),
    description: `ERP de ${reglages().raisonSociale}.`,
    lang: "fr",
    start_url: "/accueil",
    scope: "/",
    display: "standalone",
    // Ordinateur : une seule fenêtre Maria Suite ; un lien ouvert depuis un
    // e-mail la reprend au lieu d'en ouvrir une deuxième.
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    categories: ["business", "productivity", "finance"],
    prefer_related_applications: false,
    background_color: "#f6f8fa",
    theme_color: "#162E49",
    icons: [
      ...(reglages().marque === "propre" ? [{ src: imageMarque("pastille"), sizes: "any", purpose: "any" as const }] : []),
      { src: "/pwa/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/icone-masquable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Clic droit (ordinateur) ou appui long (Android) sur l'icône installée.
    // Un raccourci vers un écran fermé au compte retombe sur l'accueil.
    shortcuts: [
      { name: "Notifications", url: "/notifications", icons: [ICONE_RACCOURCI] },
      { name: "Messagerie", url: "/messagerie", icons: [ICONE_RACCOURCI] },
      { name: "Validations", url: "/validations", icons: [ICONE_RACCOURCI] },
      { name: "Tâches", url: "/taches", icons: [ICONE_RACCOURCI] },
    ],
  };
}
