import type { Metadata } from "next";

import { EnTetePage } from "@/components/ui/primitives";
import { accesPlanning } from "@/modules/planning/acces";
import { programmesDe, semainesTypesSuivies } from "@/modules/planning/agenda";
import { minutesEnHeure } from "@/modules/planning/calcul";
import { fuseauEntreprise, horairesDe, membresPlanning } from "@/modules/planning/requetes";
import { jourLocal } from "@/modules/presences/calcul";

import { ChoixMembre, EditeurHoraires } from "../composants";
import { SemaineTypeDe } from "./semaine-type";

export const metadata: Metadata = { title: "Horaires et semaine type" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Quand on peut compter sur la personne, et ce qu'elle fait d'ordinaire, tant qu'aucun créneau ne dit autre chose. */
export default async function PageHoraires({ searchParams }: PageProps<"/planning/horaires">) {
  const { session, agenda } = await accesPlanning();
  const org = session.organizationId;
  const { pour } = await searchParams;
  const gere = agenda.gereEquipe || agenda.tient;
  const membres = gere ? await membresPlanning(org) : [];
  const autre = gere && typeof pour === "string" && UUID.test(pour) ? membres.find((m) => m.userId === pour && m.userId !== session.userId) : undefined;
  const cible = autre?.userId ?? session.userId;

  const [horaires, programmes, fuseau] = await Promise.all([horairesDe(org, [cible]), programmesDe(org, "equipe"), fuseauEntreprise(org)]);
  const aujourdhui = jourLocal(new Date(), fuseau);
  const suivies = (await semainesTypesSuivies(org, aujourdhui)).filter((s) => s.userId === cible);
  const initial: Record<number, { debut: string; fin: string }[]> = {};
  for (const p of horaires.get(cible) ?? []) (initial[p.jour] ??= []).push({ debut: minutesEnHeure(p.debutMinutes), fin: p.finMinutes >= 1440 ? "23:59" : minutesEnHeure(p.finMinutes) });

  return (
    <>
      <EnTetePage
        titre={autre ? `Horaires et semaine type de ${autre.nom}` : "Mes horaires et ma semaine type"}
        sousTitre="Pendant ces plages, vous êtes « Disponible » sauf si un créneau dit autre chose ; en dehors, « Hors horaires »."
        actions={gere ? <ChoixMembre membres={membres} actuel={cible} moi={session.userId} base="/planning/horaires" /> : undefined}
      />
      <SemaineTypeDe key={`semaine-${cible}`} userId={cible} programmes={programmes.map((p) => ({ id: p.id, nom: p.nom, lignes: p.lignes }))} suivies={suivies.map((s) => ({ id: s.id, programmeId: s.programmeId, nom: s.programme, debut: s.debut, fin: s.fin }))} aujourdhui={aujourdhui} />
      {/* Qui tient l'agenda attribue les semaines types ; les horaires d'un autre restent à qui gère le planning. */}
      {(!autre || agenda.gereEquipe) && (
        <>
          <h2 className="mb-2 mt-6 text-base font-semibold">Horaires habituels</h2>
          <EditeurHoraires key={cible} initial={initial} pourUserId={autre?.userId ?? null} />
        </>
      )}
    </>
  );
}
