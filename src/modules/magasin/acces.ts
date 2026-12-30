import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";

import { peutDecider, voitSite, type ActeurMagasin } from "./regles";
import { bonsDe, projetsConduits, sitesDe } from "./requetes";

/**
 * La session et les magasins qu'elle voit : ceux qu'elle tient, ceux des
 * chantiers qu'elle conduit, tous pour la supervision. Le droit ouvre le
 * module ; l'affectation, elle, décide des sites.
 */
export const accesMagasin = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, tous] = await Promise.all([droitsActifs(), sitesDe(session.organizationId)]);
  const acteur: ActeurMagasin = { userId: session.userId, superviser: droits.has("magasin.superviser") };
  const utiliser = droits.has("magasin.utiliser");
  const sites = utiliser ? tous.filter((s) => voitSite(acteur, s)) : [];
  const projets = utiliser ? await projetsConduits(session.organizationId, acteur) : [];
  return { session, org: session.organizationId, acteur, utiliser, tous, sites, siteIds: sites.map((s) => s.id), projets, organiser: acteur.superviser || projets.length > 0 };
});

/** Les bons que la session peut décider, les plus anciens d'abord. */
export const bonsADecider = cache(async () => {
  const a = await accesMagasin();
  const attente = await bonsDe(a.org, a.siteIds, { statut: "a_accepter" });
  return attente.filter((b) => peutDecider(a.acteur, a.sites.find((s) => s.id === b.siteId)!, b)).reverse();
});
