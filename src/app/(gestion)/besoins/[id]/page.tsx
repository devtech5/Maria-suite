import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BoutonAnnuler, LigneATraiter, LigneLue } from "@/components/besoins/gestes-ligne";
import { TON_AVANCEMENT } from "@/components/besoins/liste-besoins";
import { EnTetePage, Pastille } from "@/components/ui/primitives";
import { accesBesoins } from "@/modules/besoins/acces";
import { LIBELLE_AVANCEMENT, avancement, parDepartement, peutTraiter } from "@/modules/besoins/regles";
import { besoinPour, departementsPossibles } from "@/modules/besoins/requetes";

export const metadata: Metadata = { title: "Expression de besoins" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUAND = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });

/** Un formulaire, département par département : la réponse de chacun, et les gestes de qui regarde. */
export default async function PageBesoin({ params }: PageProps<"/besoins/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const a = await accesBesoins();
  const org = a.session.organizationId;
  const [b, departements] = await Promise.all([besoinPour(org, a.acteur, id), departementsPossibles(org)]);
  if (!b) notFound();
  const etat = avancement(b.lignes);
  const mien = b.demandeurUserId === a.session.userId;
  return (
    <div className="mx-auto max-w-4xl">
      <EnTetePage titre={b.objet} sousTitre={`${b.numero} · ${b.demandeurNom}${b.demandeurService ? ` (${b.demandeurService})` : ""} · ${QUAND.format(b.creeLe)}`} />
      <div className="mb-4">
        <Pastille ton={TON_AVANCEMENT[etat]}>{LIBELLE_AVANCEMENT[etat]}</Pastille>
      </div>
      <div className="space-y-4">
        {parDepartement(b.lignes).map((g) => (
          <section key={g.serviceId} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
            <h2 className="border-b border-[var(--filet)] px-4 py-3 font-bold">{g.lignes[0].departement}</h2>
            <ul className="divide-y divide-[var(--filet)]">
              {g.lignes.map((l) =>
                (l.statut === "a_traiter" || l.statut === "accepte") && peutTraiter(a.acteur, l, b.demandeurUserId) ? (
                  <LigneATraiter key={l.id} ligne={l} departements={departements} />
                ) : (
                  <LigneLue key={l.id} ligne={l}>
                    {mien && l.statut === "a_traiter" && <BoutonAnnuler ligne={l} />}
                  </LigneLue>
                ),
              )}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
