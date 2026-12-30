import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { IndicateurActivite } from "@/components/coque/indicateur-activite";
import { CAPTURER_INSTALLATION, FenetreInstallation } from "@/components/coque/installation";
import { Dialogues } from "@/components/ui/dialogues";
import { PanneauTeleversements } from "@/components/ui/televersements";

import { TitreOnglet } from "@/langue/titre-onglet";

import { EnregistrerServiceWorker } from "./enregistrer-sw";
import "./globals.css";
import { VERSION_EN } from "@/langue/en";
import { enFrancais, langue, textesIntacts } from "@/langue/traduire";
import { couleurPorteuse, stylesMarque } from "@/lib/marque";
import { reglages, scriptReglages } from "@/lib/reglages";

export function generateMetadata(): Metadata {
  const { application, raisonSociale } = reglages();
  return {
    title: { default: application, template: `%s · ${application}` },
    description: `ERP de ${raisonSociale}.`,
    // Application installable : le manifeste vient de `app/manifest.ts`.
    appleWebApp: { capable: true, title: application, statusBarStyle: "default" },
  };
}

export const generateViewport = (): Viewport => ({
  // La caisse tourne sur tablette : le zoom accidentel pendant l'encaissement
  // déplace les touches sous les doigts du caissier.
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: reglages().marque === "maria" ? "#162E49" : couleurPorteuse(reglages().couleur),
});

/**
 * Restaure le thème choisi avant le premier rendu.
 *
 * Exécuté en ligne dans le <head>, donc avant que la page ne s'affiche : lu
 * après, l'utilisateur verrait le thème clair une fraction de seconde avant de
 * basculer en sombre. Sur une caisse qu'on rouvre trente fois par jour, ce
 * clignotement se remarque.
 */
const RESTAURER_THEME = `try{var t=localStorage.getItem('maria-theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Rendu à la demande : une page figée à la compilation garderait le nom et
  // la devise par défaut, la base n'étant pas joignable à ce moment-là.
  await connection();
  const styles = stylesMarque();
  return (
    <html lang={langue()}>
      <head>
        {/* Nom, devise, fuseau : posés avant l'application, donc avant l'hydratation. */}
        <script dangerouslySetInnerHTML={{ __html: scriptReglages(reglages()) }} />
        {/* Textes traduits, avant l'hydratation eux aussi : un écran ne change pas de langue sous les yeux. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        {!enFrancais() && <script src={`/api/langue/${langue()}?v=${VERSION_EN}`} />}
        {styles && <style dangerouslySetInnerHTML={{ __html: styles }} />}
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
        {!textesIntacts() && <TitreOnglet />}
      </body>
    </html>
  );
}
