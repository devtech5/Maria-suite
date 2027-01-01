import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { tientLesAcces } from "@/lib/droits/acces-pdg";
import { droitsActifs } from "@/lib/droits/garde";

/** La session, et si elle tient l'audit. Sans le droit, il reste les corrections qu'on lui a confiées. */
export const sessionAudit = cache(async () => {
  const [session, droits] = await Promise.all([exigerEntreprise(), droitsActifs()]);
  const auditer = droits.has("audit.consulter");
  return { session, acteur: { userId: session.userId, auditer }, regler: auditer && (await tientLesAcces(session)) };
});
