import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { FormulaireCourrier } from "@/components/courriers/formulaire-courrier";
import { EnTetePage } from "@/components/ui/primitives";
import { identiteEntreprise } from "@/lib/identite";
import { courrierLisible } from "@/modules/courriers/acces";
import { gestesCourrier } from "@/modules/courriers/regles";

export const metadata: Metadata = { title: "Modifier le courrier" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PageModifierCourrier({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = UUID.test(id) ? await courrierLisible(id) : null;
  if (!l) notFound();
  if (!gestesCourrier(l.acteur, l.vu, l.fiche.transmis).modifier) redirect(`/courriers/${id}`);
  const { numero, lieu, dateCourrier, destinataire, objet, corps, signataire, fonction, police, taillePolice, confidentiel } = l.fiche.courrier;
  return (
    <>
      <EnTetePage titre={objet} sousTitre={numero} />
      <FormulaireCourrier id={id} initial={{ numero, lieu, dateCourrier, destinataire, objet, corps, signataire, fonction, police, taillePolice, confidentiel }} identite={await identiteEntreprise(l.org)} />
    </>
  );
}
