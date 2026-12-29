import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { SaisieVisite } from "@/components/visites/saisie";
import { aujourdhuiLocal } from "@/modules/projets/journal";
import { choixVisite, visiteDe } from "@/modules/projets/visites";
import { accesVisites } from "@/modules/projets/visites-acces";
import { estIdentifiant, peutModifierVisite } from "@/modules/projets/visites-regles";

export const metadata: Metadata = { title: "Rapport de visite" };

export default async function PageModifierVisite({ params }: PageProps<"/projets/visites/[id]/modifier">) {
  const { id } = await params;
  if (!estIdentifiant(id)) notFound();
  const { session, acteur } = await accesVisites();
  const v = await visiteDe(session.organizationId, acteur, id);
  if (!v) notFound();
  if (!peutModifierVisite(acteur, v)) redirect(`/projets/visites/${id}`);
  const choix = await choixVisite(session.organizationId);
  // Le projet déjà rattaché reste au choix, même terminé depuis.
  if (v.projetId && v.projet && !choix.projets.some((p) => p.id === v.projetId)) choix.projets.unshift({ id: v.projetId, libelle: `${v.projetCode} · ${v.projet}` });
  if (v.repereId && v.repere && !choix.reperes.some((r) => r.id === v.repereId)) choix.reperes.unshift({ id: v.repereId, libelle: `${v.repereNumero} · ${v.repere}` });
  return (
    <>
      {v.statut === "a_corriger" && v.commentaire && (
        <p className="mx-auto mb-5 max-w-2xl rounded-xl bg-alerte-50 px-4 py-3 text-sm text-alerte-600">
          <b>À corriger :</b> {v.commentaire}
        </p>
      )}
      <SaisieVisite key={id} id={id} version={v.version} initiales={v.donnees} choix={choix} aujourdhui={aujourdhuiLocal()} relecture={v.statut === "transmis"} />
    </>
  );
}
