import { FormulaireRepliable } from "@/components/ui/operations";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { renommerDossier } from "@/modules/archives/actions";

/**
 * Renommer un dossier ou un sous-dossier : nom et description seuls. Qui le
 * voit et qui y dépose se changent dans « Visibilité et réglages ».
 */
export function RenommerDossier({
  dossier,
  variante = "principal",
}: {
  dossier: { id: string; nom: string; description: string | null };
  variante?: "principal" | "discret";
}) {
  return (
    <FormulaireRepliable libelle="Renommer" titre={`Renommer « ${dossier.nom} »`} action={renommerDossier.bind(null, dossier.id)} variante={variante}>
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Nom du dossier</span>
          <input name="nom" required minLength={2} maxLength={80} defaultValue={dossier.nom} className={CLASSE_CHAMP} autoFocus />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Description</span>
          <input name="description" maxLength={500} defaultValue={dossier.description ?? ""} placeholder="Ce qu'on y range" className={CLASSE_CHAMP} />
        </label>
        <p className="text-xs text-[var(--encre-faible)]">Les archives, les sous-dossiers et les accès restent tels quels.</p>
      </div>
    </FormulaireRepliable>
  );
}
