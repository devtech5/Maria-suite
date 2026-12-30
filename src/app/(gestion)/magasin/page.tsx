import type { Metadata } from "next";
import Link from "next/link";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { BoutonsBon, LIEN_SECONDAIRE, ListeBons } from "@/components/magasin/listes";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { accesMagasin, bonsADecider } from "@/modules/magasin/acces";
import { pretEnRetard } from "@/modules/magasin/regles";
import { bonsDe, compterBons, materielDehors, nomComplet, stockDe } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Magasins de chantier" };

/** Le tableau récapitulatif : chaque site, son magasinier, ce qui entre, ce qui sort, ce qui attend. */
export default async function PageMagasin() {
  const a = await accesMagasin();
  const sites = a.sites.filter((s) => s.actif);
  if (sites.length === 0)
    return (
      <>
        <EnTetePage titre="Magasins de chantier" />
        <EtatVide
          titre={a.organiser ? "Aucun magasin ouvert" : "Aucun magasin ne vous est confié"}
          message={
            a.organiser
              ? "Ouvrez le premier site d'un projet et affectez-lui un magasinier : les bons d'entrée et de sortie commencent là."
              : "Le chef de projet ouvre le site et vous y affecte. Vous serez prévenu dans la cloche."
          }
          actions={
            a.organiser ? (
              <Link href="/magasin/sites" className={LIEN_SECONDAIRE}>
                Sites et magasiniers
              </Link>
            ) : undefined
          }
        />
      </>
    );
  const ids = sites.map((s) => s.id);
  const aujourdhui = await aujourdhuiPour(a.org);
  const debut = `${aujourdhui.slice(0, 7)}-01`;
  const [aDecider, attente, comptes, stock, prets, derniers, identite] = await Promise.all([
    bonsADecider(),
    bonsDe(a.org, ids, { statut: "a_accepter" }),
    compterBons(a.org, ids, debut, aujourdhui),
    stockDe(a.org, sites),
    materielDehors(a.org, ids),
    bonsDe(a.org, ids, { limite: 6 }),
    identiteEntreprise(a.org),
  ]);
  const surveiller = stock.filter((l) => l.etat !== "ok");
  const retards = prets.filter((p) => pretEnRetard(p.retourPrevu, aujourdhui));
  const compte = (siteId: string, sens: "entree" | "sortie") => comptes.find((c) => c.siteId === siteId && c.sens === sens)?.nombre ?? 0;
  const total = (sens: "entree" | "sortie") => comptes.filter((c) => c.sens === sens).reduce((s, c) => s + c.nombre, 0);
  const noms = new Map(a.sites.map((s) => [s.id, nomComplet(s)]));
  return (
    <>
      <EnTeteImpression identite={identite} />
      <EnTetePage
        titre="Magasins de chantier"
        sousTitre={`${sites.length} site${sites.length > 1 ? "s" : ""} · situation au ${fmtDateIso(aujourdhui)}`}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <BoutonImprimer />
            <BoutonsBon />
          </div>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5 print:grid-cols-5">
        <CarteIndicateur libelle="Bons à accepter" valeur={String(attente.length)} precision={aDecider.length ? `dont ${aDecider.length} par vous` : undefined} ton={attente.length ? "alerte" : "valide"} href="/magasin/bons?statut=a_accepter" />
        <CarteIndicateur libelle="Entrées du mois" valeur={String(total("entree"))} precision="Bons acceptés" href="/magasin/bons?sens=entree" />
        <CarteIndicateur libelle="Sorties du mois" valeur={String(total("sortie"))} precision="Bons acceptés" href="/magasin/bons?sens=sortie" />
        <CarteIndicateur libelle="Matériel prêté" valeur={String(prets.length)} precision={retards.length ? `${retards.length} en retard` : "Aucun retard"} ton={retards.length ? "danger" : "neutre"} href="/magasin/materiel" />
        <CarteIndicateur libelle="Stock à surveiller" valeur={String(surveiller.length)} precision="Bientôt épuisés, épuisés ou à vérifier" ton={surveiller.length ? "alerte" : "valide"} href="/magasin/stock?etat=surveiller" />
      </div>

      <h2 className="mb-2 text-sm font-bold">Site par site</h2>
      <Tableau>
        <thead>
          <tr>
            <Th>Projet et site</Th>
            <Th>Magasiniers</Th>
            <Th aligne="droite">Entrées du mois</Th>
            <Th aligne="droite">Sorties du mois</Th>
            <Th aligne="droite">À accepter</Th>
            <Th aligne="droite">Articles en stock</Th>
            <Th aligne="droite">À surveiller</Th>
            <Th aligne="droite">Matériel prêté</Th>
          </tr>
        </thead>
        <tbody>
          {sites.map((s) => {
            const siens = prets.filter((p) => p.siteId === s.id);
            const enRetard = siens.filter((p) => pretEnRetard(p.retourPrevu, aujourdhui)).length;
            return (
              <tr key={s.id}>
                <Td>
                  <Link href={`/magasin/stock?site=${s.id}`} className="font-semibold hover:underline">
                    {s.nom}
                  </Link>
                  <span className="block text-xs text-[var(--encre-faible)]">{[s.projetNom, s.localite].filter(Boolean).join(" · ")}</span>
                </Td>
                <Td>{s.magasiniers.length ? s.magasiniers.map((m) => m.nom).join(", ") : <Pastille ton="danger">Sans magasinier</Pastille>}</Td>
                <Td aligne="droite" chiffres>{compte(s.id, "entree")}</Td>
                <Td aligne="droite" chiffres>{compte(s.id, "sortie")}</Td>
                <Td aligne="droite" chiffres fort>{attente.filter((b) => b.siteId === s.id).length}</Td>
                <Td aligne="droite" chiffres>{stock.filter((l) => l.siteId === s.id && l.reste > 0).length}</Td>
                <Td aligne="droite" chiffres>{surveiller.filter((l) => l.siteId === s.id).length}</Td>
                <Td aligne="droite" chiffres>
                  {siens.length}
                  {enRetard > 0 && <span className="block text-xs text-danger-600">{enRetard} en retard</span>}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Tableau>

      <div className="mt-6 print:hidden">
        <h2 className="mb-2 text-sm font-bold">{aDecider.length ? "À accepter par vous" : "Derniers bons"}</h2>
        <ListeBons bons={aDecider.length ? aDecider.slice(0, 8) : derniers} sites={noms} vide="Le premier bon d'entrée fait le stock de départ." />
      </div>
      <PiedImpression identite={identite} />
    </>
  );
}
