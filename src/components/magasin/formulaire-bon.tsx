"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Retour, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { UNITES, depuisQuantite, formaterQuantite, type CodeUnite } from "@/lib/quantite";
import { etablirBon } from "@/modules/magasin/actions";
import { LIBELLE_ETAT, LIGNES_MAX, NATURES, UNITES_MAGASIN, naturesDe, type Nature, type Sens } from "@/modules/magasin/regles";
import type { ArticleMagasin } from "@/modules/magasin/requetes";

interface Choix {
  id: string;
  nom: string;
}
interface Pret {
  bonId: string;
  numero: string;
  siteId: string;
  detenteur: string | null;
  articleId: string;
  designation: string;
  unite: CodeUnite;
  reste: number;
}
interface Ligne {
  cle: number;
  articleId: string;
  quantite: string;
  etat: string;
  observation: string;
  designation: string;
  unite: string;
  conditionnement: string;
  materiel: string;
}

const vide = (cle: number): Ligne => ({ cle, articleId: "", quantite: "", etat: "", observation: "", designation: "", unite: "piece", conditionnement: "", materiel: "non" });
const saisie = (q: number) => String(depuisQuantite(q)).replace(".", ",");
const AIDE: Partial<Record<Nature, string>> = {
  pret: "Pour le matériel qui revient : échafaudage, bétonnière, brouette. Il reste suivi tant qu'il n'est pas rendu.",
  chantier: "Pour les matériaux qui se consomment : ciment, fer, sable.",
  transfert: "Le magasinier de l'autre site recevra un bon d'arrivée à accepter.",
  inventaire: "Pour le stock présent au premier jour, ou un surplus trouvé en comptant.",
};

/** Le bon, d'une seule page, pensé pour le téléphone du magasinier. Les lignes partent dans un champ caché, en JSON. */
export function FormulaireBon({
  sens,
  aujourdhui,
  sites,
  destinations,
  siteInitial,
  pretInitial,
  articles,
  stock,
  prets,
}: {
  sens: Sens;
  aujourdhui: string;
  sites: Choix[];
  destinations: Choix[];
  siteInitial: string;
  pretInitial: string;
  articles: ArticleMagasin[];
  stock: { siteId: string; articleId: string; reste: number }[];
  prets: Pret[];
}) {
  const routeur = useRouter();
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const lignesDuPret = (bonId: string): Ligne[] => prets.filter((p) => p.bonId === bonId).map((p, i) => ({ ...vide(i), articleId: p.articleId, quantite: saisie(p.reste), etat: "bon" }));
  const [siteId, setSiteId] = useState(siteInitial);
  const [nature, setNature] = useState<Nature>(pretInitial ? "retour" : sens === "entree" ? "livraison" : "chantier");
  const [pretId, setPretId] = useState(pretInitial);
  const [lignes, setLignes] = useState<Ligne[]>(() => (pretInitial ? lignesDuPret(pretInitial) : [vide(0)]));
  const prochaine = useRef(1000);

  const retour = nature === "retour";
  const creable = nature === "livraison" || nature === "inventaire";
  const possibles = articles.filter((a) => (nature === "pret" ? a.materiel : nature === "chantier" ? !a.materiel : true));
  const reste = (articleId: string) => stock.find((s) => s.siteId === siteId && s.articleId === articleId)?.reste ?? 0;
  const pretsDuSite = [...new Map(prets.filter((p) => p.siteId === siteId).map((p) => [p.bonId, p])).values()];
  const modifier = (cle: number, champs: Partial<Ligne>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...champs } : l)));
  const recommencer = () => setLignes([vide(prochaine.current++)]);
  const tiers = NATURES[nature].tiers;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        demarrer(async () => {
          const r = await etablirBon(d);
          setResultat(r);
          if (r.ok && r.id) routeur.push(`/magasin/bons/${r.id}`);
        });
      }}
      className="space-y-4 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm sm:p-5"
    >
      <input type="hidden" name="lignes" value={JSON.stringify(lignes)} />
      <input type="hidden" name="nature" value={nature} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">{sens === "entree" ? "D'où cela vient-il ?" : "Où cela va-t-il ?"}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {naturesDe(sens).map((n) => (
            <label key={n} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm font-medium ${nature === n ? "border-marque-600 bg-[var(--surface-creuse)]" : "border-[var(--filet)]"}`}>
              <input
                type="radio"
                name="natureChoisie"
                checked={nature === n}
                onChange={() => {
                  setNature(n);
                  setPretId("");
                  recommencer();
                }}
              />
              {NATURES[n].libelle}
            </label>
          ))}
        </div>
        {AIDE[nature] && <p className="mt-1.5 text-xs text-[var(--encre-faible)]">{AIDE[nature]}</p>}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Magasin">
          <select
            name="siteId"
            required
            value={siteId}
            onChange={(e) => {
              setSiteId(e.target.value);
              if (retour) {
                setPretId("");
                recommencer();
              }
            }}
            className={CLASSE_CHAMP}
          >
            <option value="" disabled>
              Choisir le site
            </option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Date">
          <input type="date" name="jour" required defaultValue={aujourdhui} max={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        {nature === "transfert" && (
          <Champ libelle="Site qui reçoit">
            <select name="autreSiteId" required defaultValue="" className={CLASSE_CHAMP}>
              <option value="" disabled>
                Choisir le site
              </option>
              {destinations
                .filter((s) => s.id !== siteId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nom}
                  </option>
                ))}
            </select>
          </Champ>
        )}
        {retour && (
          <Champ libelle="Prêt concerné" precision={siteId && pretsDuSite.length === 0 ? "Rien n'est à rendre à ce magasin." : undefined}>
            <select
              name="bonOrigineId"
              required
              value={pretId}
              onChange={(e) => {
                setPretId(e.target.value);
                setLignes(lignesDuPret(e.target.value));
              }}
              className={CLASSE_CHAMP}
            >
              <option value="" disabled>
                Choisir le bon de sortie
              </option>
              {pretsDuSite.map((p) => (
                <option key={p.bonId} value={p.bonId}>
                  {p.numero} · {p.detenteur}
                </option>
              ))}
            </select>
          </Champ>
        )}
        {tiers && (
          <Champ libelle={tiers}>
            <input name="tiersNom" maxLength={160} required={nature === "livraison" || nature === "chantier" || nature === "pret"} placeholder={nature === "livraison" ? "Nom du fournisseur" : "Nom de la personne ou de l'équipe"} className={CLASSE_CHAMP} />
          </Champ>
        )}
        {(nature === "livraison" || nature === "transfert") && (
          <Champ libelle={nature === "livraison" ? "N° du bordereau de livraison" : "Véhicule"}>
            <input name="reference" maxLength={120} className={CLASSE_CHAMP} />
          </Champ>
        )}
        {nature === "pret" && (
          <Champ libelle="Retour prévu le" precision="Passé ce jour, le matériel apparaît en retard.">
            <input type="date" name="retourPrevu" min={aujourdhui} className={CLASSE_CHAMP} />
          </Champ>
        )}
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">Articles</p>
        {retour && !pretId && <p className="text-sm text-[var(--encre-faible)]">Choisissez d&apos;abord le prêt : ce qui reste à rendre s&apos;affiche ici.</p>}
        {(!retour || pretId) &&
          lignes.map((l, i) => {
            const article = articles.find((a) => a.id === l.articleId);
            const unite = (article?.unite ?? (l.articleId === "nouveau" ? l.unite : "piece")) as CodeUnite;
            return (
              <fieldset key={l.cle} className="rounded-xl border border-[var(--filet)] p-3">
                <legend className="px-1 text-xs font-bold text-[var(--encre-faible)]">Article {i + 1}</legend>
                <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                  <Champ libelle="Désignation" precision={article ? `${sens === "sortie" ? `En magasin : ${formaterQuantite(reste(article.id), article.unite)}` : article.reference}${article.conditionnement ? ` · ${article.conditionnement}` : ""}` : undefined}>
                    <select required value={l.articleId} disabled={retour} onChange={(e) => modifier(l.cle, { articleId: e.target.value })} className={CLASSE_CHAMP}>
                      <option value="" disabled>
                        Choisir un article
                      </option>
                      {creable && <option value="nouveau">+ Nouvel article</option>}
                      {possibles.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.designation}
                        </option>
                      ))}
                    </select>
                  </Champ>
                  <Champ libelle={`Quantité (${UNITES[unite].abrege})`}>
                    <input required inputMode="decimal" value={l.quantite} onChange={(e) => modifier(l.cle, { quantite: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
                  </Champ>
                </div>
                {l.articleId === "nouveau" && (
                  <div className="mt-3 grid gap-3 rounded-xl bg-[var(--surface-creuse)] p-3 sm:grid-cols-2">
                    <Champ libelle="Nom du nouvel article">
                      <input required minLength={2} maxLength={160} value={l.designation} onChange={(e) => modifier(l.cle, { designation: e.target.value })} placeholder="Ciment CPJ 42,5" className={CLASSE_CHAMP} />
                    </Champ>
                    <Champ libelle="Se compte en">
                      <select value={l.unite} onChange={(e) => modifier(l.cle, { unite: e.target.value })} className={CLASSE_CHAMP}>
                        {UNITES_MAGASIN.map((u) => (
                          <option key={u} value={u}>
                            {UNITES[u].libelle}
                          </option>
                        ))}
                      </select>
                    </Champ>
                    <Champ libelle="Emballage (facultatif)">
                      <input maxLength={60} value={l.conditionnement} onChange={(e) => modifier(l.cle, { conditionnement: e.target.value })} placeholder="Sac de 50 kg" className={CLASSE_CHAMP} />
                    </Champ>
                    <Champ libelle="Nature">
                      <select value={l.materiel} onChange={(e) => modifier(l.cle, { materiel: e.target.value })} className={CLASSE_CHAMP}>
                        <option value="non">Matériau, il se consomme</option>
                        <option value="oui">Matériel, il se prête et se rend</option>
                      </select>
                    </Champ>
                  </div>
                )}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {(article?.materiel || l.materiel === "oui") && (
                    <Champ libelle="État">
                      <select required={retour} value={l.etat} onChange={(e) => modifier(l.cle, { etat: e.target.value })} className={CLASSE_CHAMP}>
                        <option value="">Non précisé</option>
                        {Object.entries(LIBELLE_ETAT).map(([cle, libelle]) => (
                          <option key={cle} value={cle}>
                            {libelle}
                          </option>
                        ))}
                      </select>
                    </Champ>
                  )}
                  <Champ libelle="Observation (facultatif)">
                    <input maxLength={200} value={l.observation} onChange={(e) => modifier(l.cle, { observation: e.target.value })} className={CLASSE_CHAMP} />
                  </Champ>
                </div>
                {lignes.length > 1 && (
                  <div className="mt-2 text-right">
                    <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} className="min-h-9 text-sm font-semibold text-danger-600 hover:underline">
                      {retour ? "Pas rendu cette fois" : "Retirer cet article"}
                    </button>
                  </div>
                )}
              </fieldset>
            );
          })}
        {!retour && lignes.length < LIGNES_MAX && (
          <button type="button" onClick={() => setLignes((ls) => [...ls, vide(prochaine.current++)])} className="min-h-11 text-sm font-semibold text-marque-600 hover:underline">
            + Ajouter un article
          </button>
        )}
        {!creable && !retour && possibles.length === 0 && <p className="text-sm text-alerte-600">Aucun {nature === "pret" ? "matériel" : "matériau"} au catalogue : commencez par un bon d&apos;entrée.</p>}
      </div>

      <Champ libelle={nature === "perte" || nature === "inventaire" ? "Motif" : nature === "chantier" || nature === "pret" ? "Pour quels travaux (facultatif)" : "Observation (facultatif)"}>
        <textarea name="motif" rows={2} maxLength={500} required={nature === "perte" || nature === "inventaire"} className={`${CLASSE_CHAMP} h-auto py-2.5`} />
      </Champ>
      <Retour resultat={resultat} />
      <button type="submit" disabled={enCours || resultat?.ok === true} className="h-cible w-full rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50 sm:w-auto">
        {enCours ? "Envoi…" : "Envoyer à l'acceptation"}
      </button>
    </form>
  );
}
