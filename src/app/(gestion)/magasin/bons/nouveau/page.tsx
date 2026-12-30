import type { Metadata } from "next";

import { FormulaireBon } from "@/components/magasin/formulaire-bon";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { accesMagasin } from "@/modules/magasin/acces";
import { LIBELLE_SENS, estSens } from "@/modules/magasin/regles";
import { articlesMagasin, materielDehors, nomComplet, stockDe } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Nouveau bon de magasin" };

export default async function PageNouveauBon({ searchParams }: { searchParams: Promise<{ sens?: string; site?: string; pret?: string }> }) {
  const f = await searchParams;
  const sens = estSens(f.sens) ? f.sens : "entree";
  const a = await accesMagasin();
  const sites = a.sites.filter((s) => s.actif);
  const [aujourdhui, articles, stock, prets] = await Promise.all([aujourdhuiPour(a.org), articlesMagasin(a.org), stockDe(a.org, sites), materielDehors(a.org, sites.map((s) => s.id))]);
  const choix = (liste: typeof sites) => liste.map((s) => ({ id: s.id, nom: nomComplet(s) }));
  const pret = prets.find((p) => p.bonId === f.pret && p.reste > 0);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3">
        <BoutonRetour href="/magasin/bons">Bons</BoutonRetour>
      </div>
      <EnTetePage titre={LIBELLE_SENS[sens]} sousTitre={sens === "entree" ? "Ce qui entre au magasin du chantier" : "Ce qui quitte le magasin du chantier"} />
      {sites.length === 0 ? (
        <EtatVide titre="Aucun magasin ouvert" message="Il faut d'abord un site ouvert, et y être affecté." />
      ) : (
        <FormulaireBon
          // Changer de sens par le menu du navigateur repart d'un formulaire vide.
          key={`${sens}:${pret?.bonId ?? ""}`}
          sens={sens}
          aujourdhui={aujourdhui}
          sites={choix(sites)}
          destinations={choix(a.tous.filter((s) => s.actif))}
          siteInitial={pret?.siteId ?? sites.find((s) => s.id === f.site)?.id ?? (sites.length === 1 ? sites[0].id : "")}
          pretInitial={pret?.bonId ?? ""}
          articles={articles}
          stock={stock.map((l) => ({ siteId: l.siteId, articleId: l.id, reste: l.reste }))}
          prets={prets.filter((p) => p.reste > 0).map((p) => ({ bonId: p.bonId, numero: p.numero, siteId: p.siteId, detenteur: p.detenteur, articleId: p.articleId, designation: p.designation, unite: p.unite, reste: p.reste }))}
        />
      )}
    </div>
  );
}
