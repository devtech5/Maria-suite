"use client";

import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, CLASSE_CHAMP_COMPACT, Champ } from "@/components/ui/primitives";
import { UNITES, depuisQuantite, type CodeUnite } from "@/lib/quantite";
import { affecter, basculerSite, ouvrirSite, reglerArticle, retirer } from "@/modules/magasin/actions";
import type { MagasinierChoix, ProjetConduit } from "@/modules/magasin/requetes";

export function FormulaireSite({ projets, magasiniers }: { projets: ProjetConduit[]; magasiniers: MagasinierChoix[] }) {
  return (
    <FormulaireRepliable libelle="Ouvrir un site" titre="Ouvrir un site et son magasin" action={ouvrirSite} valider="Ouvrir">
      <div className="space-y-4">
        <Champ libelle="Projet">
          <select name="projetId" required defaultValue={projets.length === 1 ? projets[0].id : ""} className={CLASSE_CHAMP}>
            <option value="" disabled>
              Choisir le projet
            </option>
            {projets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom} ({p.code})
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Nom du site" precision="Un projet peut en avoir plusieurs : un par lieu où il se déroule.">
          <input name="nom" required minLength={2} maxLength={120} placeholder="Bâtiment A, lot 12…" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Localité (facultatif)">
          <input name="localite" maxLength={120} placeholder="Yamoussoukro" className={CLASSE_CHAMP} />
        </Champ>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Magasiniers</legend>
          {magasiniers.length === 0 ? (
            <p className="text-sm text-[var(--encre-douce)]">Aucun compte n&apos;a encore le rôle Magasinier. Le site peut s&apos;ouvrir maintenant, vous y affecterez quelqu&apos;un ensuite.</p>
          ) : (
            magasiniers.map((m) => (
              <label key={m.userId} className="flex min-h-11 items-center gap-2.5 text-sm">
                <input type="checkbox" name="magasiniers" value={m.userId} className="size-4" />
                {m.nom}
              </label>
            ))
          )}
        </fieldset>
      </div>
    </FormulaireRepliable>
  );
}

export function GestesSite({ siteId, nom, actif, tenu, choix }: { siteId: string; nom: string; actif: boolean; tenu: MagasinierChoix[]; choix: MagasinierChoix[] }) {
  const op = useOperation();
  const [vers, setVers] = useState("");
  const libres = choix.filter((c) => !tenu.some((m) => m.userId === c.userId));
  return (
    <div className="space-y-2">
      {tenu.map((m) => (
        <div key={m.userId} className="flex items-center justify-between gap-3 text-sm">
          <span className="font-medium">{m.nom}</span>
          <button type="button" disabled={op.enCours} onClick={async () => (await confirmer(`Retirer ${m.nom} de « ${nom} » ?`)) && op.lancer(() => retirer(siteId, m.userId))} className="min-h-9 text-sm font-semibold text-danger-600 hover:underline">
            Retirer
          </button>
        </div>
      ))}
      {actif && libres.length > 0 && (
        <div className="flex gap-2">
          <select value={vers} onChange={(e) => setVers(e.target.value)} aria-label={`Affecter un magasinier à ${nom}`} className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1`}>
            <option value="">Affecter un magasinier</option>
            {libres.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.nom}
              </option>
            ))}
          </select>
          <button type="button" disabled={op.enCours || !vers} onClick={() => op.lancer(() => affecter(siteId, vers), () => setVers(""))} className="rounded-lg bg-marque-600 px-3 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
            Affecter
          </button>
        </div>
      )}
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => (await confirmer(actif ? `Fermer le magasin « ${nom} » ? Son historique reste lisible.` : `Rouvrir le magasin « ${nom} » ?`)) && op.lancer(() => basculerSite(siteId))}
        className="min-h-9 text-sm font-semibold text-[var(--encre-douce)] hover:underline"
      >
        {actif ? "Fermer ce magasin" : "Rouvrir ce magasin"}
      </button>
      <Retour resultat={op.resultat} />
    </div>
  );
}

export function ReglageArticle({ article: a }: { article: { id: string; designation: string; unite: CodeUnite; materiel: boolean; seuil: number } }) {
  return (
    <FormulaireRepliable libelle="Régler" titre={a.designation} action={(d) => reglerArticle(a.id, d)} variante="discret">
      <div className="space-y-4">
        <Champ libelle={`Prévenir quand il reste (${UNITES[a.unite].abrege})`} precision="Vaut pour ce même article dans tous les magasins. Vide : aucune alerte.">
          <input name="seuil" inputMode="decimal" defaultValue={a.seuil ? String(depuisQuantite(a.seuil)).replace(".", ",") : ""} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Nature">
          <select name="nature" defaultValue={a.materiel ? "materiel" : "materiau"} className={CLASSE_CHAMP}>
            <option value="materiau">Matériau, il se consomme</option>
            <option value="materiel">Matériel, il se prête et se rend</option>
          </select>
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}
