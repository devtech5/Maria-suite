import "server-only";

import { ajouterJours, instantLocal } from "@/modules/presences/calcul";

import type { accesVisiteurs } from "./acces";
import { STATUTS_VISITE, type StatutVisite } from "./regles";
import { accueilsDe, journeeDe, visitesDe } from "./requetes";

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
export const LIMITE_REGISTRE = 1000;

/**
 * Le registre tel que l'adresse le demande (recherche, accueil, statut,
 * période ; sept jours par défaut), borné aux accueils que le compte lit.
 * L'écran et la feuille imprimée passent par ici : même adresse, mêmes visites.
 */
export async function lireRegistreVisites(acces: Awaited<ReturnType<typeof accesVisiteurs>>, p: Record<string, string | string[] | undefined>) {
  const org = acces.session.organizationId;
  const valeur = (c: string) => (typeof p[c] === "string" ? p[c] : "");
  const [{ jour, fuseau }, accueils] = await Promise.all([journeeDe(org), accueilsDe(org)]);
  const lisibles = accueils.filter((a) => acces.accueilPermis(a.id));
  const du = JOUR.test(valeur("du")) ? valeur("du") : ajouterJours(jour, -6);
  const au = JOUR.test(valeur("au")) ? valeur("au") : jour;
  const accueil = lisibles.find((a) => a.id === valeur("accueil"));
  const statut = (STATUTS_VISITE as readonly string[]).includes(valeur("statut")) ? (valeur("statut") as StatutVisite) : null;
  const q = valeur("q").trim();

  const lignes = await visitesDe(org, {
    accueilIds: accueil ? [accueil.id] : acces.permis,
    statuts: statut ? [statut] : undefined,
    du: instantLocal(du, "00:00", fuseau),
    au: instantLocal(ajouterJours(au, 1), "00:00", fuseau),
    recherche: q,
    limite: LIMITE_REGISTRE,
  });
  /** Les filtres en cours, période toujours écrite : à reprendre dans un lien. */
  const adresse = new URLSearchParams({ ...(q ? { q } : {}), ...(accueil ? { accueil: accueil.id } : {}), ...(statut ? { statut } : {}), du, au }).toString();
  return { lignes, lisibles, jour, du, au, accueil, statut, q, adresse, tronque: lignes.length === LIMITE_REGISTRE };
}
