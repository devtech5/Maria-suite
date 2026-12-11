import type { Metadata } from "next";
import { NotificationsDeLaPage } from "@/components/communication/notifications-page";
import { ToutMarquerLu } from "@/components/communication/tout-marquer-lu";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmtEntier } from "@/lib/format";
import { lireFiltresListe } from "@/lib/recherche";
import { notificationsDe } from "@/modules/communication/notifications";
import { fuseauEntreprise } from "@/modules/planning/requetes";

export const metadata: Metadata = { title: "Notifications" };

/** Toutes les notifications de la personne connectée, les cent dernières. */
export default async function PageNotifications({ searchParams }: PageProps<"/notifications">) {
  const session = await exigerEntreprise();
  const filtres = lireFiltresListe(await searchParams);
  // Le compte des non lues porte sur toutes ; seule la liste suit la recherche.
  const [toutes, trouvees, fuseau] = await Promise.all([
    notificationsDe(session.organizationId, session.userId, 100),
    filtres.actif ? notificationsDe(session.organizationId, session.userId, 100, filtres) : null,
    fuseauEntreprise(session.organizationId),
  ]);
  const liste = trouvees ?? toutes;
  const nonLues = toutes.filter((n) => !n.lueLe).length;

  return (
    <>
      <EnTetePage
        titre="Notifications"
        sousTitre={nonLues > 0 ? `${nonLues} non lue${nonLues > 1 ? "s" : ""}` : "Tout est lu"}
        actions={nonLues > 0 ? <ToutMarquerLu /> : undefined}
      />
      {toutes.length > 0 && (
        <Recherche
          chemin="/notifications"
          valeur={filtres.q}
          placeholder="Titre, contenu : tâche, dépense, bon de caisse…"
          periode={{ ...filtres.periode, libelle: "Reçue" }}
          resultats={filtres.actif ? `${fmtEntier(liste.length)} notification${liste.length > 1 ? "s" : ""}` : undefined}
        />
      )}
      {toutes.length === 0 ? (
        <EtatVide titre="Aucune notification" message="Vous serez prévenu ici d'une tâche qu'on vous attribue, d'une dépense ou d'un bon de caisse qui attend votre approbation." />
      ) : liste.length === 0 ? (
        <EtatVide titre="Aucun résultat" message="Aucune de vos notifications ne répond. Élargissez la période ou retirez un mot." />
      ) : (
        <div className="max-w-3xl">
          <NotificationsDeLaPage
            fuseau={fuseau}
            maintenant={new Date().toISOString()}
            notifications={liste.map((n) => ({
              id: n.id,
              categorie: n.categorie,
              titre: n.titre,
              corps: n.corps,
              lien: n.lien,
              lue: n.lueLe !== null,
              le: n.createdAt.toISOString(),
            }))}
          />
        </div>
      )}
    </>
  );
}
