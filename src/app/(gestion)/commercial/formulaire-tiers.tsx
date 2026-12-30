"use client";

import { useState } from "react";

import { ChoixOrigine } from "@/components/tiers/choix-origine";
import { ChampsInformations } from "@/components/tiers/informations";
import { FormulaireRepliable } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { referentielPays, exempleTelephone } from "@/lib/pays";
import { clavierMontant } from "@/lib/saisie-montant";
import { enregistrerTiers } from "@/modules/tiers/actions";
import { libelleNom } from "@/modules/tiers/informations";
import { LIBELLE_NATURE_TIERS, NATURES_TIERS_AFFICHAGE, estNatureTiers, type NatureTiers } from "@/modules/tiers/natures";
import { type OrigineTiers } from "@/modules/tiers/origine";
import { villeEntreprise } from "@/lib/reglages";

/**
 * Création d'un client ou d'un fournisseur, dans une modale centrée.
 *
 * Même fenêtre partout dans l'application : elle garde la saisie si on la
 * ferme par erreur, se vide une fois le tiers enregistré, et laisse la liste
 * derrière elle pour vérifier qu'il n'existe pas déjà.
 *
 * Le type de partenaire vient en premier : c'est lui qui décide de ce que le
 * formulaire demande ensuite (RCCM d'une entreprise, code SWIFT d'une banque,
 * pièce d'identité d'un particulier…, voir `modules/tiers/informations.ts`).
 */
export function FormulaireTiers({ role, paysEntreprise }: { role: "client" | "fournisseur"; paysEntreprise: string }) {
  const libelle = role === "client" ? "client" : "fournisseur";
  return (
    <FormulaireRepliable libelle={`Nouveau ${libelle}`} titre={`Nouveau ${libelle}`} action={enregistrerTiers} presentation="ample">
      <ChampsTiers role={role} paysEntreprise={paysEntreprise} />
    </FormulaireRepliable>
  );
}

function ChampsTiers({ role, paysEntreprise }: { role: "client" | "fournisseur"; paysEntreprise: string }) {
  const [origine, setOrigine] = useState<OrigineTiers>("local");
  const [pays, setPays] = useState("");
  const [nature, setNature] = useState<NatureTiers>("entreprise");
  // Le libellé de l'identifiant fiscal suit le pays du tiers, pas un référentiel codé en dur :
  // « NCC » pour un fournisseur ivoirien, le sigle de son pays pour un étranger.
  const fiscal = referentielPays(origine === "international" ? pays : paysEntreprise);

  return (
    <div className="space-y-4">
      {role === "fournisseur" && (
        <ChoixOrigine libelle="Type de fournisseur" paysEntreprise={paysEntreprise} origine={origine} pays={pays} onOrigine={setOrigine} onPays={setPays} />
      )}

      <Champ libelle="Type de partenaire">
        <select
          name="nature"
          value={nature}
          onChange={(e) => estNatureTiers(e.target.value) && setNature(e.target.value)}
          className={`${CLASSE_CHAMP} sm:max-w-xs`}
        >
          {NATURES_TIERS_AFFICHAGE.map((n) => (
            <option key={n} value={n}>
              {LIBELLE_NATURE_TIERS[n]}
            </option>
          ))}
        </select>
      </Champ>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Champ libelle={libelleNom(nature)}>
          <input name="nom" autoFocus required placeholder={EXEMPLE_NOM[nature]} className={CLASSE_CHAMP} />
        </Champ>

        {nature === "particulier" && (
          <Champ libelle="Prénoms">
            <input name="prenoms" placeholder="Aya Marie" className={CLASSE_CHAMP} />
          </Champ>
        )}

        <Champ libelle="Téléphone">
          <input name="telephone" inputMode="tel" placeholder={origine === "international" ? "+33 1 00 00 00 00" : exempleTelephone()} className={CLASSE_CHAMP} />
        </Champ>

        <Champ libelle="E-mail">
          <input name="email" type="email" className={CLASSE_CHAMP} />
        </Champ>

        <Champ libelle="Ville">
          <input name="ville" placeholder={origine === "international" ? "Paris" : villeEntreprise()} className={CLASSE_CHAMP} />
        </Champ>

        <Champ libelle={fiscal.identifiantFiscalLong} precision={`Identifiant fiscal (${fiscal.identifiantFiscal})`}>
          <input name="identifiantFiscal" placeholder={origine === "international" ? "" : "CI-2020-0000000 A"} className={CLASSE_CHAMP} />
        </Champ>

        {nature !== "particulier" && (
          <Champ libelle="Secteur">
            <input name="secteur" placeholder={role === "client" ? "Pharmacie" : "Alimentaire"} className={CLASSE_CHAMP} />
          </Champ>
        )}

        {role === "client" ? (
          <>
            <Champ libelle="Encours autorisé" precision="Zéro = paiement comptant, le cas par défaut.">
              <input name="plafondEncours" inputMode={clavierMontant()} defaultValue="0" className={`${CLASSE_CHAMP} chiffres`} />
            </Champ>
            <Champ libelle="Délai de règlement" precision="En jours.">
              <input name="delaiReglementJours" inputMode="numeric" defaultValue="0" className={`${CLASSE_CHAMP} chiffres`} />
            </Champ>
          </>
        ) : (
          <Champ libelle="Délai de livraison" precision="En jours. Sert au calcul du réapprovisionnement.">
            <input name="delaiLivraisonJours" inputMode="numeric" defaultValue="0" className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
        )}
      </div>

      <fieldset key={nature} className="rounded-xl border border-[var(--filet)] p-4">
        <legend className="px-1 text-sm font-medium">Informations — {LIBELLE_NATURE_TIERS[nature]}</legend>
        <p className="mb-3 text-xs text-[var(--encre-faible)]">Facultatives : elles se complètent plus tard depuis la fiche.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ChampsInformations nature={nature} />
        </div>
      </fieldset>

      {/* Les deux rôles sont indépendants : le grossiste qui livre la boutique
          lui rachète parfois ses invendus. Une seule fiche, deux comptes. */}
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Rôles</legend>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="estClient" defaultChecked={role === "client"} className="size-4 accent-marque-600" />
            Client — compte 411
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="estFournisseur" defaultChecked={role === "fournisseur"} className="size-4 accent-marque-600" />
            Fournisseur — compte 401
          </label>
        </div>
      </fieldset>
    </div>
  );
}

const EXEMPLE_NOM: Record<NatureTiers, string> = {
  banque: "Société Générale Côte d'Ivoire",
  entreprise: "Pharmacie du Plateau",
  entreprise_publique: "SODECI",
  particulier: "KOUASSI",
  ong: "Croix-Rouge de Côte d'Ivoire",
  mutuelle: "MUGEF-CI",
  association: "Association des riverains de Cocody",
  cooperative: "SCOOPS Agri-Daloa",
};
