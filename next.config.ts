import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Serveur autonome pour l'image Docker du VPS : `.next/standalone` porte
  // server.js et les seuls node_modules réellement utilisés.
  output: "standalone",
  // Protection contre le décalage de version : chaque image porte son
  // identifiant (calculé au build, Dockerfile) ; un onglet resté ouvert sur
  // l'ancienne version est rechargé au lieu de tomber sur un écran d'erreur.
  // Absent en développement, où il n'y a qu'une version.
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
  // La même version, lisible par le code des deux côtés (`src/lib/version.ts`).
  env: { NEXT_PUBLIC_VERSION_APPLICATION: process.env.DEPLOYMENT_VERSION ?? "" },
  // PGlite charge un PostgreSQL compilé en WebAssembly depuis son propre
  // dossier : l'empaqueter casserait les chemins vers le .wasm et les données.
  // Les bibliothèques de messagerie (IMAP, MIME, SMTP) ouvrent des sockets
  // et chargent leurs encodages à l'exécution : elles restent dans node_modules.
  serverExternalPackages: ["@electric-sql/pglite", "imapflow", "mailparser", "nodemailer"],
  // Service worker de l'application installable : relu au réseau à chaque
  // visite, sinon un déploiement attendrait l'expiration du cache HTTP.
  async headers() {
    return [
      {
        // Protections du navigateur, sur toutes les réponses. La politique de
        // contenu ne limite ni les scripts ni les styles : Next en pose en
        // ligne, et la restreindre demanderait un jeton par page.
        source: "/:chemin*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), display-capture=(self), payment=()" },
          { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  // Les courriers ont quitté le module Documents : les liens déjà envoyés suivent.
  async redirects() {
    return [
      { source: "/documents/courriers", destination: "/courriers/tous", permanent: false },
      { source: "/documents/courriers/:id", destination: "/courriers/:id", permanent: false },
    ];
  },
  experimental: {
    // 15 Mo par fichier et 100 Mo par envoi de plusieurs fichiers
    // (`src/lib/taille-fichiers.ts`) ; le mégaoctet de plus couvre
    // l'enveloppe multipart. `tests/taille-fichiers.test.ts` vérifie que ces
    // plafonds suivent.
    serverActions: {
      bodySizeLimit: "101mb",
    },
    // Le proxy (`src/proxy.ts`) voit passer les actions serveur et met leur
    // corps en mémoire ; au-delà de ce plafond (10 Mo par défaut), il le
    // TRONQUE sans erreur, et l'action reçoit un formulaire illisible.
    proxyClientMaxBodySize: "101mb",
  },
};

export default nextConfig;
