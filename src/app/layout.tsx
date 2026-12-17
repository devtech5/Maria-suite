import type { Metadata, Viewport } from "next";
import { Suspense } from "react";

import { IndicateurActivite } from "@/components/coque/indicateur-activite";
import { CAPTURER_INSTALLATION, FenetreInstallation } from "@/components/coque/installation";
import { Dialogues } from "@/components/ui/dialogues";
import { PanneauTeleversements } from "@/components/ui/televersements";

import { EnregistrerServiceWorker } from "./enregistrer-sw";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Maria Suite",
    template: "%s · Maria Suite",
  },
  description: "ERP de MARIA GROUP SARL.",
  // Application installable : le manifeste vient de `app/manifest.ts`.
  appleWebApp: { capable: true, title: "Maria Suite", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // La caisse tourne sur tablette : le zoom accidentel pendant l'encaissement
  // déplace les touches sous les doigts du caissier.
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#162E49",
};

/**
 * Restaure le thème choisi avant le premier rendu.
 *
 * Exécuté en ligne dans le <head>, donc avant que la page ne s'affiche : lu
 * après, l'utilisateur verrait le thème clair une fraction de seconde avant de
 * basculer en sombre. Sur une caisse qu'on rouvre trente fois par jour, ce
 * clignotement se remarque.
 */
const RESTAURER_THEME = `try{var t=localStorage.getItem('maria-theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr">
      <head>
        <script dangerouslySetInnerHTML={{ __html: RESTAURER_THEME }} />
        {/* L'invite d'installation part parfois avant le montage de React. */}
        <script dangerouslySetInnerHTML={{ __html: CAPTURER_INSTALLATION }} />
      </head>
      <body>
        {/* Retour du clic et barre de chargement, sur tous les écrans. */}
        <Suspense fallback={null}>
          <IndicateurActivite />
        </Suspense>
        {children}
        <Dialogues />
        <FenetreInstallation />
        {/* Progression des fichiers envoyés, quel que soit l'écran. */}
        <PanneauTeleversements />
        <EnregistrerServiceWorker />
      </body>
    </html>
  );
}
