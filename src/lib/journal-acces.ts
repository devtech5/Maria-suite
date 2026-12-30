import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { equipeDe } from "@/modules/personnes/equipe";

import type { PorteeJournal } from "./journal-requetes";

/**
 * Ce que le compte lit du journal : tout (`organisation.journal.consulter`),
 * son équipe de l'organigramme (`organisation.journal.equipe`), ou rien. La
 * page et l'export passent tous deux par ici.
 */
export const accesJournal = cache(async (): Promise<{ organizationId: string; portee: PorteeJournal } | null> => {
  const { organizationId, userId } = await exigerEntreprise();
  if (await peut("organisation.journal.consulter")) return { organizationId, portee: null };
  if (await peut("organisation.journal.equipe")) return { organizationId, portee: [...(await equipeDe(organizationId, userId)).comptes] };
  return null;
});
