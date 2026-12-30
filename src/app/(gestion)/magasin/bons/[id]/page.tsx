import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BoutonAnnulerBon, DecisionBon } from "@/components/magasin/decision-bon";
import { LIEN_SECONDAIRE, TON_STATUT } from "@/components/magasin/listes";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { EnTetePage, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { formaterQuantite } from "@/lib/quantite";
import { accesMagasin } from "@/modules/magasin/acces";
import { LIBELLE_ETAT, LIBELLE_SENS, LIBELLE_STATUT, NATURES, peutAnnuler, peutDecider } from "@/modules/magasin/regles";
import { bonPour, materielDehors, nomComplet, stockDe, suitesDe } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Bon de magasin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUAND = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });

export default async function PageBon({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const a = await accesMagasin();
  const b = await bonPour(a.org, a.siteIds, id);
  if (!b) notFound();
  const site = a.sites.find((s) => s.id === b.siteId)!;
  const autre = b.autreSiteId ? a.tous.find((s) => s.id === b.autreSiteId) : null;
  const decider = peutDecider(a.acteur, site, b);
  const [suites, stock, dehors] = await Promise.all([
    suitesDe(a.org, b.id),
    decider && b.sens === "sortie" ? stockDe(a.org, [site]) : Promise.resolve([]),
    b.nature === "pret" && b.statut === "accepte" ? materielDehors(a.org, [site.id], { bonId: b.id }) : Promise.resolve([]),
  ]);
  const insuffisants =
    b.sens === "sortie"
      ? b.lignes.flatMap((l) => {
          const reste = stock.find((s) => s.id === l.articleId)?.reste ?? 0;
          return reste < l.quantite ? [`${l.designation}, reste ${formaterQuantite(reste, l.unite)}`] : [];
        })
      : [];
  const faits: [string, string | null][] = [
    ["Magasin", nomComplet(site)],
    ["Date", fmtDateIso(b.jour)],
    [b.nature === "transfert" ? "Vers" : "Venu de", autre ? nomComplet(autre) : null],
    [NATURES[b.nature].tiers ?? "", b.nature === "transfert_recu" ? null : b.tiersNom],
    [b.nature === "livraison" ? "Bordereau" : "Véhicule", b.reference],
    ["Retour prévu", b.retourPrevu && fmtDateIso(b.retourPrevu)],
    ["Observation", b.motif],
  ];
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-3">
        <BoutonRetour href="/magasin/bons">Bons</BoutonRetour>
      </div>
      <EnTetePage
        titre={`${LIBELLE_SENS[b.sens]} ${b.numero}`}
        sousTitre={NATURES[b.nature].libelle}
        actions={
          <>
            {dehors.some((p) => p.reste > 0) && (
              <Link href={`/magasin/bons/nouveau?sens=entree&pret=${b.id}`} className={LIEN_SECONDAIRE}>
                Enregistrer le retour
              </Link>
            )}
            <Link href={`/imprimer/bon-magasin/${b.id}`} className={LIEN_SECONDAIRE}>
              Imprimer ou signer
            </Link>
          </>
        }
      />
      <div className="mb-4">
        <Pastille ton={TON_STATUT[b.statut]}>{LIBELLE_STATUT[b.statut]}</Pastille>
      </div>
      <div className="space-y-4">
        <dl className="grid gap-x-6 gap-y-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm shadow-sm sm:grid-cols-2 sm:p-5">
          {faits.map(([libelle, valeur]) =>
            valeur ? (
              <div key={libelle}>
                <dt className="text-xs text-[var(--encre-faible)]">{libelle}</dt>
                <dd className="font-medium">{valeur}</dd>
              </div>
            ) : null,
          )}
          <div>
            <dt className="text-xs text-[var(--encre-faible)]">Établi par</dt>
            <dd className="font-medium">
              {b.etabliPar ?? "Compte supprimé"}, le {QUAND.format(b.etabliLe)}
            </dd>
          </div>
          {b.decideLe && (
            <div>
              <dt className="text-xs text-[var(--encre-faible)]">{LIBELLE_STATUT[b.statut]} par</dt>
              <dd className="font-medium">
                {b.decidePar ?? "Compte supprimé"}, le {QUAND.format(b.decideLe)}
                {b.decisionNote && <span className="block font-normal">« {b.decisionNote} »</span>}
              </dd>
            </div>
          )}
        </dl>
        <Tableau>
          <thead>
            <tr>
              <Th>Article</Th>
              <Th aligne="droite">Quantité</Th>
              {b.statut === "accepte" && <Th aligne="droite">Acceptée</Th>}
              {dehors.length > 0 && <Th aligne="droite">À rendre</Th>}
              <Th>Observation</Th>
            </tr>
          </thead>
          <tbody>
            {b.lignes.map((l) => {
              const pret = dehors.find((p) => p.articleId === l.articleId);
              return (
                <tr key={l.id}>
                  <Td>
                    <span className="font-medium">{l.designation}</span>
                    <span className="block text-xs text-[var(--encre-faible)]">{[l.reference, l.conditionnement].filter(Boolean).join(" · ")}</span>
                    {/* Au téléphone, les colonnes suivantes sortent de l'écran. */}
                    <span className="chiffres block font-semibold sm:hidden">
                      {formaterQuantite(l.quantite, l.unite)}
                      {b.statut === "accepte" && l.quantiteAcceptee !== l.quantite && `, accepté ${formaterQuantite(l.quantiteAcceptee ?? 0, l.unite)}`}
                      {pret && `, à rendre ${formaterQuantite(pret.reste, l.unite)}`}
                    </span>
                  </Td>
                  <Td aligne="droite" chiffres>{formaterQuantite(l.quantite, l.unite)}</Td>
                  {b.statut === "accepte" && (
                    <Td aligne="droite" chiffres fort>
                      <span className={l.quantiteAcceptee !== l.quantite ? "text-danger-600" : ""}>{formaterQuantite(l.quantiteAcceptee ?? 0, l.unite)}</span>
                    </Td>
                  )}
                  {dehors.length > 0 && <Td aligne="droite" chiffres>{pret ? formaterQuantite(pret.reste, l.unite) : "Rendu"}</Td>}
                  <Td>{[l.etat && LIBELLE_ETAT[l.etat], l.observation].filter(Boolean).join(" · ")}</Td>
                </tr>
              );
            })}
          </tbody>
        </Tableau>
        {(b.origineNumero || suites.length > 0) && (
          <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm shadow-sm">
            <h2 className="font-bold">Bons liés</h2>
            <ul className="mt-2 space-y-1.5">
              {b.origineNumero && <li>{b.nature === "retour" ? "Prêt" : "Envoi"} d&apos;origine : {b.nature === "retour" ? <Link href={`/magasin/bons/${b.bonOrigineId}`} className="font-semibold text-marque-600 hover:underline">{b.origineNumero}</Link> : b.origineNumero}</li>}
              {suites.map((s) => (
                <li key={s.id}>
                  {a.siteIds.includes(s.siteId) ? (
                    <Link href={`/magasin/bons/${s.id}`} className="font-semibold text-marque-600 hover:underline">
                      {s.numero}
                    </Link>
                  ) : (
                    <span className="font-semibold">{s.numero}</span>
                  )}{" "}
                  · {b.nature === "pret" ? "retour" : "arrivée"} du {fmtDateIso(s.jour)} · {LIBELLE_STATUT[s.statut].toLowerCase()}
                </li>
              ))}
            </ul>
          </section>
        )}
        {decider && <DecisionBon id={b.id} lignes={b.lignes} insuffisants={insuffisants} />}
        {b.statut === "a_accepter" && !decider && (
          <p className="rounded-xl bg-[var(--surface-creuse)] px-4 py-3 text-sm">
            {b.etabliParUserId === a.acteur.userId ? "Vous avez établi ce bon : une autre personne doit l'accepter." : "L'acceptation revient au chef de projet ou au conducteur de travaux."} Le stock ne bouge pas encore.
          </p>
        )}
        {peutAnnuler(a.acteur, site, b) && <BoutonAnnulerBon id={b.id} numero={b.numero} accepte={b.statut === "accepte"} />}
      </div>
    </div>
  );
}
