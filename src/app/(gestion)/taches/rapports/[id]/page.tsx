import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ExamenRapport } from "@/components/taches/rapport-journalier";
import { PastilleRapport, VueRapport } from "@/components/taches/vue-rapport";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { rapportComplet, subordonnesDe } from "@/modules/taches/rapports";
import { jourLisible, peutExaminer } from "@/modules/taches/rapports-regles";

export const metadata: Metadata = { title: "Rapport journalier" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEURE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });

/** Un rapport journalier : son auteur, son supérieur et qui suit les rapports le lisent ; les deux derniers le valident. */
export default async function PageRapport({ params }: PageProps<"/taches/rapports/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [droits, rapport, subordonnes] = await Promise.all([droitsActifs(), rapportComplet(org, id), subordonnesDe(org, session.userId)]);
  if (!rapport) notFound();
  const suivre = droits.has("taches.rapport.suivre");
  const sien = rapport.userId === session.userId;
  if (!sien && !suivre && !subordonnes.has(rapport.userId)) return <AccesRefuse droit="taches.rapport.suivre" />;
  // Un brouillon reste à son auteur.
  if (!sien && rapport.statut === "brouillon") notFound();
  const examiner = peutExaminer(rapport, { userId: session.userId, suivre, subordonnes });
  const f = rapport.fiche;

  return (
    <>
      <EnTetePage
        titre={`${f.nom} · ${jourLisible(rapport.jour)}`}
        sousTitre={[f.poste, f.service, f.superieurNom && `Responsable : ${f.superieurNom}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <Link href={sien ? "/taches/rapport" : `/taches/rapports?jour=${rapport.jour}`} className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Retour
            </Link>
            {rapport.numero && (
              <Link href={`/imprimer/rapport-journalier/${rapport.id}`} className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                Imprimer
              </Link>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <PastilleRapport statut={rapport.statut} />
        {rapport.numero && <span className="chiffres text-[var(--encre-douce)]">{rapport.numero}</span>}
        {rapport.soumisLe && <span className="text-[var(--encre-douce)]">Soumis le {HEURE.format(rapport.soumisLe)}</span>}
        {rapport.examineLe && rapport.examinateur && (
          <span className="text-[var(--encre-douce)]">
            · {rapport.statut === "valide" ? "Validé" : "Renvoyé"} par {rapport.examinateur} le {HEURE.format(rapport.examineLe)}
          </span>
        )}
      </div>
      {rapport.commentaire && (
        <p className={`mb-4 rounded-lg px-3 py-2 text-sm font-medium ${rapport.statut === "a_reprendre" ? "bg-danger-50 text-danger-600" : "bg-valide-50 text-valide-600"}`}>
          {rapport.statut === "a_reprendre" ? "À reprendre : " : "Mot du responsable : "}
          {rapport.commentaire}
        </p>
      )}
      <VueRapport lignes={rapport.lignes} minutes={rapport.minutes} difficultes={rapport.difficultes} prevuDemain={rapport.prevuDemain} />
      {examiner && (
        <div className="mt-5">
          <ExamenRapport rapportId={rapport.id} />
        </div>
      )}
    </>
  );
}
