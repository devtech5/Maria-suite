"use client";

import { useState } from "react";

import { FormulaireRepliable } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { enregistrerCreneau } from "@/modules/planning/actions";

const USAGES = {
  service: { libelle: "Renfort dans un autre service", statut: "occupe", note: "Renfort" },
  supervision: { libelle: "Supervision sur le terrain", statut: "sur_terrain", note: "Supervision" },
  course: { libelle: "Course ou démarche", statut: "en_course", note: "Course" },
} as const;
type Usage = keyof typeof USAGES;

/** Envoyer une personne en renfort ou en supervision : un créneau à son planning, et elle est prévenue. */
export function Affecter({ userId, nom, jour, debut, services }: { userId: string; nom: string; jour: string; debut: string; services: string[] }) {
  const [usage, setUsage] = useState<Usage>("supervision");
  return (
    <FormulaireRepliable
      libelle="Affecter"
      titre={`Affecter ${nom}`}
      variante="discret"
      valider="Affecter"
      action={(d) => {
        const precision = String(d.get("precision") ?? "").trim();
        d.delete("precision");
        d.set("note", precision ? `${USAGES[usage].note} : ${precision}` : USAGES[usage].note);
        return enregistrerCreneau(d);
      }}
    >
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="statut" value={USAGES[usage].statut} />
      <div className="grid gap-3 text-left sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Champ libelle="Pour">
            <select value={usage} onChange={(e) => setUsage(e.target.value as Usage)} className={CLASSE_CHAMP}>
              {(Object.keys(USAGES) as Usage[]).map((u) => (
                <option key={u} value={u}>
                  {USAGES[u].libelle}
                </option>
              ))}
            </select>
          </Champ>
        </div>
        <Champ libelle="Jour">
          <input type="date" name="jourDebut" required defaultValue={jour} className={CLASSE_CHAMP} />
        </Champ>
        <div className="grid grid-cols-2 gap-2">
          <Champ libelle="De">
            <input type="time" name="heureDebut" required defaultValue={debut} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="À">
            <input type="time" name="heureFin" required defaultValue="17:00" className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <Champ libelle={usage === "service" ? "Service" : "Lieu"}>
          {usage === "service" ? (
            <select name="lieu" required className={CLASSE_CHAMP}>
              {services.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          ) : (
            <input name="lieu" required maxLength={160} placeholder="Chantier Cocody, banque…" className={CLASSE_CHAMP} />
          )}
        </Champ>
        <Champ libelle="Consigne">
          <input name="precision" maxLength={400} placeholder="Facultatif" className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <p className="mt-3 text-left text-xs text-[var(--encre-faible)]">Le créneau s&apos;inscrit au planning commun et {nom} reçoit une notification.</p>
    </FormulaireRepliable>
  );
}
