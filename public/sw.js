/**
 * Service worker de Maria Suite (application installable).
 *
 * Ce qu'il garde : les fichiers statiques versionnés (`/_next/static/`), les
 * icônes, la marque, les polices, l'écran hors ligne `/hors-ligne` (statique,
 * sans aucune donnée) avec ses scripts, et la page de secours
 * `/hors-ligne.html`.
 *
 * Ce qu'il ne garde JAMAIS : une page de gestion, une réponse d'API, une
 * pièce jointe. Ce sont des données de l'entreprise, souvent sur un appareil
 * partagé ; elles repartent toujours du réseau. Les données emportées pour le
 * hors ligne vivent ailleurs : chiffrées, dans IndexedDB
 * (`src/lib/hors-ligne/base-locale.ts`), effacées à la déconnexion.
 *
 * Sans réseau, une navigation est renvoyée vers l'écran hors ligne ; à défaut
 * (jamais chargé), vers la page de secours.
 *
 * Changer VERSION purge les anciens caches à l'activation.
 */

const VERSION = "maria-v2";
const CACHE_STATIQUE = `${VERSION}-statique`;
const PAGE_HORS_LIGNE = "/hors-ligne.html";
const ECRAN_HORS_LIGNE = "/hors-ligne";
const PRECHARGE = [PAGE_HORS_LIGNE, "/pwa/icone-192.png", "/pwa/icone-512.png"];
const PREFIXES_STATIQUES = ["/_next/static/", "/pwa/", "/marque/", "/polices/"];
// Un déploiement produit de nouveaux fichiers statiques : on borne le cache.
const MAX_ENTREES = 500;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_STATIQUE);
      await cache.addAll(PRECHARGE);
      await prechaufferEcran().catch(() => {});
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const cle of await caches.keys()) {
        if (!cle.startsWith(VERSION)) await caches.delete(cle);
      }
      await self.clients.claim();
    })(),
  );
});

async function borner(cache) {
  const cles = await cache.keys();
  for (let i = 0; i < cles.length - MAX_ENTREES; i++) await cache.delete(cles[i]);
}

async function depuisLeCache(requete) {
  const cache = await caches.open(CACHE_STATIQUE);
  const trouve = await cache.match(requete);
  if (trouve) return trouve;
  const reponse = await fetch(requete);
  if (reponse.ok && reponse.type === "basic") {
    await cache.put(requete, reponse.clone());
    await borner(cache);
  }
  return reponse;
}

/**
 * Garde l'écran hors ligne et TOUS ses fichiers statiques. Rejoué à chaque
 * synchronisation (message « prechauffer ») : un déploiement change les noms
 * des scripts sans changer ce fichier, donc sans réinstallation.
 */
async function prechaufferEcran() {
  const reponse = await fetch(ECRAN_HORS_LIGNE, { cache: "no-store", credentials: "omit" });
  if (!reponse.ok || reponse.type !== "basic" || reponse.redirected) return;
  const html = await reponse.clone().text();
  const cache = await caches.open(CACHE_STATIQUE);
  const fichiers = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) ?? [])];
  for (const fichier of fichiers) {
    if (!(await cache.match(fichier))) {
      const r = await fetch(fichier).catch(() => null);
      if (r && r.ok) await cache.put(fichier, r);
    }
  }
  await cache.put(ECRAN_HORS_LIGNE, reponse);
  await borner(cache);
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "prechauffer") event.waitUntil(prechaufferEcran().catch(() => {}));
});

async function navigation(requete) {
  try {
    return await fetch(requete);
  } catch {
    const cache = await caches.open(CACHE_STATIQUE);
    const url = new URL(requete.url);
    if (url.pathname === ECRAN_HORS_LIGNE) {
      const ecran = await cache.match(ECRAN_HORS_LIGNE);
      if (ecran) return ecran;
    } else if (await cache.match(ECRAN_HORS_LIGNE)) {
      // Renvoi plutôt que contenu : l'écran s'ouvre à sa propre adresse, et
      // son routeur ne cherche pas la page demandée sur un réseau absent.
      return Response.redirect(ECRAN_HORS_LIGNE, 302);
    }
    return (await cache.match(PAGE_HORS_LIGNE)) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const requete = event.request;
  if (requete.method !== "GET") return;
  const url = new URL(requete.url);
  if (url.origin !== self.location.origin) return;

  if (requete.mode === "navigate") {
    event.respondWith(navigation(requete));
    return;
  }
  if (PREFIXES_STATIQUES.some((prefixe) => url.pathname.startsWith(prefixe))) {
    event.respondWith(depuisLeCache(requete));
  }
  // Tout le reste (API, fichiers, actions serveur, RSC) : réseau, sans cache.
});
