import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ClientsRelies } from "@/components/support/clients-relies";
import { ListeRetours } from "@/components/support/liste-retours";
import { EnTetePage } from "@/components/ui/primitives";
import { env } from "@/env";
import { VERSION_APPLICATION } from "@/lib/version";
import { accesSupport } from "@/modules/support/acces";
import { clientsRelies, retoursClients } from "@/modules/support/donnees";

export const metadata: Metadata = { title: "Clients" };

/** Chez l'éditeur : les installations clientes, leur version et leurs retours. */
export default async function PageClients() {
  const a = await accesSupport();
  if (!a.clients) notFound();
  const org = a.session.organizationId;
  const [clients, retours] = await Promise.all([clientsRelies(org), retoursClients(org)]);
  return (
    <>
      <EnTetePage titre="Clients" sousTitre="Les entreprises qui utilisent l'application, leur version et leurs retours" />
      <ClientsRelies clients={clients} version={VERSION_APPLICATION} adresse={(env.URL_PUBLIQUE ?? "https://").replace(/\/$/, "")} relier={a.relier} />
      {retours.length > 0 && (
        <>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-[var(--encre-faible)]">Retours reçus</h2>
          <ListeRetours liste={retours} avecAuteur repondre />
        </>
      )}
    </>
  );
}
