import type { Metadata } from "next";

import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt } from "@/lib/format";
import { lireFiltresListe } from "@/lib/recherche";
import { accesCrm } from "@/modules/crm/acces";
import { aujourdhuiPour, etiquettesUtilisees, membresActifs, suiviClients } from "@/modules/crm/requetes";
import { fichesTiers, paysEntreprise } from "@/modules/tiers/requetes";
import { FormulaireTiers } from "./formulaire-tiers";
import { ListeClients } from "./liste-clients";
import { symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Clients" };

export default async function PageClients({ searchParams }: PageProps<"/commercial">) {
  const session = await exigerEntreprise();
  // `?q=` arrive de la recherche globale : il pré-remplit la recherche de la liste, qui filtre ensuite au clavier.
  const filtres = lireFiltresListe(await searchParams);
  const [gerer, supprimer] = await Promise.all([peut("tiers.fiche.gerer"), peut("tiers.fiche.supprimer")]);
  // Qui peut réactiver voit aussi les fiches en off.
  const org = session.organizationId;
  const [clients, pays, suivi, aujourdhui, etiquettesConnues, acces] = await Promise.all([
    fichesTiers(org, "client", gerer),
    paysEntreprise(org),
    suiviClients(org),
    aujourdhuiPour(org),
    etiquettesUtilisees(org),
    accesCrm(),
  ]);
  const membres = acces.noterEchanges ? await membresActifs(org) : [];
  const crm = { aujourdhui, noter: acces.noterEchanges, etiqueter: acces.gererClients, membres, etiquettesConnues };

  const encoursTotal = clients.reduce(
    (somme, client) => somme + client.encoursClient,
    0,
  );

  return (
    <>
      <EnTetePage
        titre="Clients"
        sousTitre={
          clients.length === 0
            ? "Aucun client enregistré"
            : `${clients.length} clients · ${fmt(encoursTotal)} ${symboleDevise()} d'encours`
        }
        actions={<FormulaireTiers role="client" paysEntreprise={pays} />}
      />

      {clients.length === 0 ? (
        <EtatVide
          titre="Le fichier clients est vide"
          message="Chaque client reçoit sa référence et son compte auxiliaire 411 à la création : c'est ce qui permet de lui rattacher une facture, puis de lettrer son règlement."
        />
      ) : (
        <ListeClients
          key={filtres.q}
          clients={clients}
          modifiable={gerer}
          supprimable={supprimer}
          rechercheInitiale={filtres.q}
          suivi={Object.fromEntries(suivi)}
          crm={crm}
        />
      )}
    </>
  );
}
