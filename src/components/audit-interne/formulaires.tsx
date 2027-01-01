"use client";

import { useRouter } from "next/navigation";

import { FormulaireRepliable } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { arreterAudit, creerCorrection, replanifierCorrection } from "@/modules/audit-interne/actions";

export type Membre = { userId: string; nom: string };
const LONG = "w-full rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-3.5 py-2.5 text-sm outline-none focus:border-marque-500";

function QuiEtQuand({ membres, responsable, echeance }: { membres: Membre[]; responsable?: string | null; echeance?: string | null }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Champ libelle="Confiée à">
        <select name="responsableUserId" required defaultValue={responsable ?? ""} className={CLASSE_CHAMP}>
          <option value="" disabled>
            Choisir
          </option>
          {membres.map((m) => (
            <option key={m.userId} value={m.userId} translate="no">
              {m.nom}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle="À faire avant le">
        <input name="echeance" type="date" required defaultValue={echeance ?? ""} className={CLASSE_CHAMP} />
      </Champ>
    </div>
  );
}

export function FormulaireCorrection({ sujet, texte, membres, echeance, discret }: { sujet?: string; texte?: string; membres: Membre[]; echeance: string; discret?: boolean }) {
  return (
    <FormulaireRepliable libelle="Confier une correction" titre="Confier une correction" action={creerCorrection} valider="Confier" variante={discret ? "discret" : "principal"}>
      {sujet && <input type="hidden" name="sujet" value={sujet} />}
      <Champ libelle="Ce qu'il faut corriger" precision="La personne lit ce texte, pas l'audit.">
        <textarea name="texte" required minLength={3} maxLength={1000} rows={4} defaultValue={texte} className={LONG} />
      </Champ>
      <QuiEtQuand membres={membres} echeance={echeance} />
    </FormulaireRepliable>
  );
}

export function FormulaireReplanifier({ id, membres, responsable, echeance }: { id: string; membres: Membre[]; responsable: string | null; echeance: string | null }) {
  return (
    <FormulaireRepliable libelle="Modifier" titre="Modifier la correction" action={(d) => replanifierCorrection(id, d)} variante="discret">
      <QuiEtQuand membres={membres} responsable={responsable} echeance={echeance} />
    </FormulaireRepliable>
  );
}

export function FormulaireArreter() {
  const routeur = useRouter();
  return (
    <FormulaireRepliable
      libelle="Arrêter l'audit"
      titre="Arrêter l'audit du jour"
      valider="Arrêter"
      action={async (d) => {
        const r = await arreterAudit(d);
        if (r.ok && r.id) routeur.push("/audit/historique");
        return r;
      }}
    >
      <p className="text-sm text-[var(--encre-douce)]">Les constats, les points à vérifier et les corrections sont figés à cette date. Le rapport s&apos;imprime sur papier à en-tête et se compare au suivant.</p>
      <Champ libelle="Conclusion (facultatif)">
        <textarea name="conclusion" maxLength={1000} rows={4} className={LONG} />
      </Champ>
    </FormulaireRepliable>
  );
}
