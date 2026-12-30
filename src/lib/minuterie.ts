import { createHmac } from "node:crypto";

/**
 * Minuterie du serveur : toutes les quinze minutes, l'application s'appelle
 * elle-même pour lancer ses rappels, même si personne n'ouvre de page.
 *
 * Par une requête locale, et non un appel direct : les rappels s'appuient sur
 * `after()`, qui n'existe que dans une requête. L'adresse est toujours celle
 * de la machine, jamais une adresse reçue.
 */
const PAS_MS = 15 * 60_000;
const etat = globalThis as { mariaMinuterie?: NodeJS.Timeout };

export function demarrerMinuterie(): void {
  const secret = process.env.AUTH_SECRET;
  if (etat.mariaMinuterie || !secret || process.env.RAPPELS_AUTOMATIQUES === "0") return;
  const jeton = createHmac("sha256", secret).update("minuterie").digest("hex");
  const appeler = async () => {
    try {
      const r = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/rappels`, { method: "POST", headers: { "x-minuterie": jeton }, redirect: "error", signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`réponse ${r.status}`);
    } catch (erreur) {
      console.error(JSON.stringify({ evenement: "rappels_en_echec", message: erreur instanceof Error ? erreur.message : String(erreur), horodatage: new Date().toISOString() }));
    }
  };
  // Une minute après le démarrage, le temps que le serveur écoute, puis au quart d'heure.
  setTimeout(appeler, 60_000).unref();
  etat.mariaMinuterie = setInterval(appeler, PAS_MS);
  etat.mariaMinuterie.unref();
}
