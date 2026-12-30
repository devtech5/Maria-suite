import { FormulaireRepliable } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { creerProjet } from "@/modules/projets/actions";
import { repriseProjet } from "@/modules/projets/annees";
import type { ProjetVue } from "@/modules/projets/requetes";

/**
 * Nouveau projet, vierge ou préparé d'après un projet existant (`modele`) :
 * nom, client, responsable, budget et prix sont repris, tout reste modifiable.
 * Les dépenses, les photos et l'historique restent à l'ancien projet.
 */
export function FormulaireProjet({
  membres,
  clients,
  modele,
  aujourdhui,
}: {
  membres: { userId: string; nom: string }[];
  clients: { id: string; nom: string }[];
  modele: ProjetVue | null;
  aujourdhui: string;
}) {
  const reprise = modele ? repriseProjet(modele, aujourdhui) : null;
  const responsable = membres.some((m) => m.userId === modele?.responsableUserId) ? modele?.responsableUserId : null;
  const client = clients.some((c) => c.id === modele?.clientId) ? modele?.clientId : null;
  return (
    <FormulaireRepliable
      key={modele?.id ?? "vierge"}
      libelle="Nouveau projet"
      titre={modele ? `Nouveau projet d'après ${modele.code}` : "Nouveau projet"}
      presentation="ample"
      action={creerProjet}
      ouvertAuDepart={modele !== null}
      cheminFermeture={reprise ? `/projets?annee=${reprise.annee}` : undefined}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Champ libelle="Nom du projet">
          <input name="nom" required defaultValue={modele?.nom} placeholder="Ouverture boutique Yopougon" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Responsable" precision="Il suit le projet et en rend compte.">
          <select name="responsableUserId" defaultValue={responsable ?? ""} className={CLASSE_CHAMP}>
            <option value="">Non affecté</option>
            {membres.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Client (facultatif)">
          <select name="clientId" defaultValue={client ?? ""} className={CLASSE_CHAMP}>
            <option value="">Projet interne</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Budget TTC" precision="Vide : pas de plafond.">
          <input name="budget" inputMode={clavierMontant()} defaultValue={montantEnSaisie(modele?.budget)} placeholder="2 500 000" className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Prix de vente HT" precision="Ce que le client paiera. Vide : projet interne.">
          <input name="prixVente" inputMode={clavierMontant()} defaultValue={montantEnSaisie(modele?.prixVente)} placeholder="3 200 000" className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Début">
          <input name="debut" type="date" defaultValue={reprise?.debut} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Fin prévue">
          <input name="fin" type="date" className={CLASSE_CHAMP} />
        </Champ>
        <div className="sm:col-span-2 lg:col-span-3">
          <Champ libelle="Description">
            <textarea
              name="description"
              rows={2}
              defaultValue={modele ? [`Fait suite à ${modele.code}.`, modele.description].filter(Boolean).join("\n").slice(0, 1000) : undefined}
              className={`${CLASSE_CHAMP} h-auto py-2`}
            />
          </Champ>
        </div>
      </div>
    </FormulaireRepliable>
  );
}
